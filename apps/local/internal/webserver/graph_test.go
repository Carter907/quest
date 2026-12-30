package webserver

import (
	"io"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/Carter907/quest/packages/qst-core/journal"
	"github.com/Carter907/quest/packages/qst-core/practice"
)

// demoGraph makes a library with one graph, named "My demo", and returns the graph's folder.
func demoGraph(t *testing.T) (string, http.Handler) {
	t.Helper()
	root := t.TempDir()
	dir := filepath.Join(root, "library", "My demo")
	writeFiles(t, dir, map[string]string{
		"manifest.yaml":            "format: 4\ntitle: Demo\nsubjects: [Programming]\nlicense: MIT\nsources: [{title: Book, by: Ada}]\nscopes: [concept]\n",
		"basics/What is a loop.md": "---\nscope: concept\n---\n# Loops\n\n![A loop](images/loop.svg)\n",
		"basics/images/loop.svg":   "<svg/>",
		"items.yaml":               "items: [{id: q1, guide_id: What is a loop, type: essay, prompt: Why}]\n",
		"quizzes/first.yaml":       "title: First\nitems: [{id: a, type: essay, prompt: Why}]\n",
		"curriculums/one.yaml": "title: One\nunits:\n  - id: u1\n    title: Start\n    materials:\n" +
			"      - {title: Sheet, path: .materials/sheet.pdf}\n      - {title: Lost, path: .materials/lost.pdf}\n",
		".materials/sheet.pdf":   "%PDF",
		".materials/page.html":   "<script>alert(1)</script>",
		".materials/data.csv":    "private",
		".materials/media/a.gif": "GIF89a",
		".plans/style-guide.md":  "private",
	})
	writeFiles(t, root, map[string]string{"secret.svg": "private", "secret.pdf": "private"})
	return dir, testHandler(t, filepath.Dir(dir))
}

const demoURL = "/api/libraries/open/graphs/My%20demo"

// A graph opens for reading even with mistakes in it, so a link that could run code has to be left out.
func TestGraphLeavesOutUnsafeSourceLink(t *testing.T) {
	dir, h := demoGraph(t)
	writeFiles(t, dir, map[string]string{
		"manifest.yaml": "format: 3\ntitle: Demo\nsources: [{title: Book, url: \"javascript:alert(1)\"}]\nscopes: [concept]\n",
	})
	outline := get[map[string]any](t, h, demoURL)["graph"].(map[string]any)
	if got := outline["sources"]; !reflect.DeepEqual(got, []any{map[string]any{"title": "Book"}}) {
		t.Errorf("sources: %v", got)
	}
}

func TestGraph(t *testing.T) {
	_, h := demoGraph(t)

	type object = map[string]any
	g := get[object](t, h, demoURL)
	outline := g["graph"].(object)
	if outline["title"] != "Demo" || outline["license"].(object)["name"] != "MIT" {
		t.Errorf("graph: %v", outline)
	}
	if got := outline["subjects"]; !reflect.DeepEqual(got, []any{"Programming"}) {
		t.Errorf("subjects: %v", got)
	}
	if got := outline["sources"]; !reflect.DeepEqual(got, []any{object{"title": "Book", "by": "Ada"}}) {
		t.Errorf("sources: %v", got)
	}
	if got := outline["guides"].([]any)[0].(object); got["id"] != "What is a loop" || got["folder_path"] != "basics" {
		t.Errorf("guide outline: %v", got)
	}
	if got := g["item_counts_by_guide"]; !reflect.DeepEqual(got, object{"What is a loop": 1.0}) {
		t.Errorf("question counts: %v", got)
	}
	if len(g["standalone_quizzes"].([]any)) != 1 || len(g["curriculums"].([]any)) != 1 {
		t.Errorf("quizzes and curriculums: %v", g)
	}

	if got := get[object](t, h, demoURL+"/guides/What%20is%20a%20loop"); !strings.Contains(got["body"].(string), "# Loops") {
		t.Errorf("guide: %v", got)
	}
	if got := get[[]object](t, h, demoURL+"/questions"); len(got) != 1 || got[0]["id"] != "q1" {
		t.Errorf("questions: %v", got)
	}
	if got := get[object](t, h, demoURL+"/quizzes/first"); len(got["items"].([]any)) != 1 {
		t.Errorf("quiz: %v", got)
	}
	unit := get[object](t, h, demoURL+"/curriculums/one")["units"].([]any)[0].(object)
	materials := unit["materials"].([]any)
	if got := materials[0].(object)["data_path"]; got != ".materials/sheet.pdf" {
		t.Errorf("course file's data path: %v", got)
	}
	if got, has := materials[1].(object)["data_path"]; has {
		t.Errorf("missing course file has data path %v", got)
	}

	for _, target := range []string{
		"/api/libraries/open/graphs/other", "/api/libraries/open/graphs/..", "/api/libraries/open/graphs/..%2Fother", demoURL + "/guides/Gone",
		demoURL + "/quizzes/gone", demoURL + "/curriculums/gone", demoURL + "/nope", "/api/libraries/open/graphs/other/questions",
	} {
		// The router redirects a path with dots in it before it reaches a graph.
		if w := send(h, "GET", target); w.Code == http.StatusOK || strings.Contains(w.Body.String(), "Demo") {
			t.Errorf("%s: got %d %q", target, w.Code, w.Body)
		}
	}
}

func TestBrokenGraphSaysWhy(t *testing.T) {
	dir, h := demoGraph(t)
	writeFiles(t, dir, map[string]string{"items.yaml": "items: ["})
	if w := send(h, "GET", demoURL); w.Code != http.StatusNotFound || !strings.Contains(w.Body.String(), "items.yaml") {
		t.Errorf("got %d %q", w.Code, w.Body)
	}
}

func TestFiles(t *testing.T) {
	dir, h := demoGraph(t)
	for _, tt := range []struct{ target, contentType, policy string }{
		{"/images/basics/images/loop.svg", "image/svg+xml", filePolicy},
		{"/materials/.materials/sheet.pdf", "application/pdf", pdfPolicy},
		{"/materials/.materials/page.html", "text/html; charset=utf-8", htmlPolicy},
		{"/materials/.materials/media/a.gif", "image/gif", filePolicy},
	} {
		w := send(h, "GET", demoURL+tt.target)
		if w.Code != http.StatusOK || w.Body.Len() == 0 {
			t.Errorf("%s: got %d", tt.target, w.Code)
		}
		if got := w.Header(); got.Get("Content-Type") != tt.contentType || got.Get("Content-Security-Policy") != tt.policy ||
			got.Get("X-Content-Type-Options") != "nosniff" {
			t.Errorf("%s: headers %v", tt.target, got)
		}
		if w := send(h, "GET", demoURL+tt.target, func(r *http.Request) { r.Header.Del("Cookie") }); w.Code != http.StatusUnauthorized {
			t.Errorf("%s without the cookie: got %d", tt.target, w.Code)
		}
	}

	refused := []string{
		"/images/manifest.yaml", "/images/basics", "/images/gone.svg", "/images/",
		"/images/..%2F..%2Fsecret.svg", "/images/%2e%2e/%2e%2e/secret.svg", "/images/..%5C..%5Csecret.svg",
		"/images/" + strings.ReplaceAll(filepath.ToSlash(filepath.Join(dir, "../../secret.svg")), "/", "%2F"),
		"/materials/.materials/data.csv", "/materials/.plans/style-guide.md", "/materials/basics/images/loop.svg",
		"/materials/.materials/gone.pdf", "/materials/.materials/..%2F..%2F..%2Fsecret.pdf",
	}
	if err := os.Symlink(filepath.Join(dir, "../../secret.svg"), filepath.Join(dir, "linked.svg")); err == nil {
		if err := os.Symlink(filepath.Join(dir, "../../secret.pdf"), filepath.Join(dir, ".materials", "linked.pdf")); err != nil {
			t.Fatal(err)
		}
		refused = append(refused, "/images/linked.svg", "/materials/.materials/linked.pdf")
	}
	for _, target := range refused {
		if w := send(h, "GET", demoURL+target); w.Code == http.StatusOK || strings.Contains(w.Body.String(), "private") {
			t.Errorf("%s: got %d %q", target, w.Code, w.Body)
		}
	}
}

func body(text string) func(*http.Request) {
	return func(r *http.Request) { r.Body = io.NopCloser(strings.NewReader(text)) }
}

func TestProgress(t *testing.T) {
	dir, h := demoGraph(t)
	empty := progressDTO{Practice: map[string]practiceRecordDTO{}, Quizzes: map[string]quizRecordDTO{}, CurriculumChecks: map[string]bool{}}
	if got := get[progressDTO](t, h, demoURL+"/progress"); !reflect.DeepEqual(got, empty) {
		t.Errorf("before studying: %+v", got)
	}

	for _, tt := range []struct{ target, body string }{
		{"practice", `{"item_id":"q1","guide_id":"What is a loop","correct":true}`},
		{"practice", `{"item_id":"q1","guide_id":"What is a loop","correct":false}`},
		{"quizzes", `{"quiz_id":"first","item_id":"a","correct":true}`},
		{"curriculums", `{"check_key":"one::u1::guide::x","completed":true}`},
		{"curriculums", `{"check_key":"one::signoff::y","completed":true}`},
		{"curriculums", `{"check_key":"one::signoff::y","completed":false}`},
	} {
		if w := send(h, "POST", demoURL+"/progress/"+tt.target, body(tt.body)); w.Code != http.StatusOK {
			t.Fatalf("%s %s: got %d %q", tt.target, tt.body, w.Code, w.Body)
		}
	}

	got := get[progressDTO](t, h, demoURL+"/progress")
	q := got.Practice["q1"]
	if q.LastAttemptedAt == "" || got.Quizzes["first::a"].LastAttemptedAt == "" {
		t.Errorf("no times: %+v", got)
	}
	q.LastAttemptedAt = ""
	if want := (practiceRecordDTO{ItemID: "q1", GuideID: "What is a loop", Attempts: 2, CorrectCount: 1}); q != want {
		t.Errorf("practice: %+v, want %+v", q, want)
	}
	if a := got.Quizzes["first::a"]; a.QuizID != "first" || a.CorrectCount != 1 || !a.LastCorrect {
		t.Errorf("quiz: %+v", a)
	}
	if want := map[string]bool{"one::u1::guide::x": true}; !reflect.DeepEqual(got.CurriculumChecks, want) {
		t.Errorf("curriculum: %v, want %v", got.CurriculumChecks, want)
	}
	// The progress is in the graph, for other programs to read.
	if saved, err := practice.GetHistory(dir); err != nil || saved["q1"].Attempts != 2 || saved["q1"].Correct != 1 {
		t.Errorf("saved records: %+v, %v", saved, err)
	}
}

func TestProgressRefusals(t *testing.T) {
	dir, h := demoGraph(t)
	const good = `{"item_id":"q1","guide_id":"What is a loop","correct":true}`
	asIs := func(*http.Request) {}
	for name, tt := range map[string]struct {
		target, body string
		change       func(*http.Request)
		want         int
	}{
		"no origin":      {demoURL, good, func(r *http.Request) { r.Header.Del("Origin") }, http.StatusForbidden},
		"another site":   {demoURL, good, func(r *http.Request) { r.Header.Set("Origin", "https://evil.example") }, http.StatusForbidden},
		"no cookie":      {demoURL, good, func(r *http.Request) { r.Header.Del("Cookie") }, http.StatusUnauthorized},
		"another graph":  {"/api/libraries/open/graphs/other", good, asIs, http.StatusNotFound},
		"no question":    {demoURL, `{"guide_id":"What is a loop","correct":true}`, asIs, http.StatusBadRequest},
		"unknown field":  {demoURL, `{"item_id":"q1","guide_id":"x","right":true}`, asIs, http.StatusBadRequest},
		"not JSON":       {demoURL, `item_id=q1`, asIs, http.StatusBadRequest},
		"far too long":   {demoURL, `{"item_id":"` + strings.Repeat("x", maxProgressBytes) + `"}`, asIs, http.StatusBadRequest},
		"nothing at all": {demoURL, "", asIs, http.StatusBadRequest},
	} {
		if w := send(h, "POST", tt.target+"/progress/practice", body(tt.body), tt.change); w.Code != tt.want {
			t.Errorf("%s: got %d %q, want %d", name, w.Code, w.Body, tt.want)
		}
	}
	if _, err := os.Stat(filepath.Join(dir, ".practice_history.json")); !os.IsNotExist(err) {
		t.Errorf("a refused request saved progress: %v", err)
	}

	// A damaged file must be reported and left alone, not replaced.
	writeFiles(t, dir, map[string]string{".practice_history.json": "{oops"})
	if w := send(h, "POST", demoURL+"/progress/practice", body(good)); w.Code != http.StatusInternalServerError {
		t.Errorf("damaged file: got %d %q", w.Code, w.Body)
	}
	if data, err := os.ReadFile(filepath.Join(dir, ".practice_history.json")); err != nil || string(data) != "{oops" {
		t.Errorf("damaged file became %q, %v", data, err)
	}
}

// A graph in one of the library's folders has a slash in its name, which its address holds as %2F.
func TestGraphInFolder(t *testing.T) {
	root := t.TempDir()
	dir := filepath.Join(root, "My maps", "PostGIS")
	writeFiles(t, dir, map[string]string{
		"manifest.yaml":  "title: PostGIS\nscopes: [concept]\n",
		"Points.md":      "---\nscope: concept\n---\n# Points\n",
		"images/a b.svg": "<svg/>",
		"items.yaml":     "items: [{id: q1, guide_id: Points, type: essay, prompt: Why}]\n",
	})
	h := testHandler(t, root)
	if got := getGraphs(t, h); len(got) != 1 || got[0].Name != "My maps/PostGIS" || got[0].Title != "PostGIS" || got[0].Problem != "" {
		t.Fatalf("graphs: %+v", got)
	}

	const target = "/api/libraries/open/graphs/My%20maps%2FPostGIS"
	if got := get[map[string]any](t, h, target+"/guides/Points"); !strings.Contains(got["body"].(string), "# Points") {
		t.Errorf("guide: %v", got)
	}
	if w := send(h, "GET", target+"/images/images/a%20b.svg"); w.Code != http.StatusOK || w.Body.String() != "<svg/>" {
		t.Errorf("image: got %d %q", w.Code, w.Body)
	}
	if w := send(h, "POST", target+"/progress/practice", body(`{"item_id":"q1","guide_id":"Points","correct":true}`)); w.Code != http.StatusOK {
		t.Errorf("progress: got %d %q", w.Code, w.Body)
	}
	if saved, err := practice.GetHistory(dir); err != nil || saved["q1"].Attempts != 1 {
		t.Errorf("saved progress: %+v, %v", saved, err)
	}
	if note := sendEditFor[journal.Note](t, h, "POST", target+"/journal", journalEntry{GuideID: "Points", Text: "Why?"}); note.ID == "" {
		t.Errorf("note: %+v", note)
	}
	for _, page := range []string{"/graphs/My%20maps%2FPostGIS", "/studio/My%20maps%2FPostGIS/guide/Points"} {
		if w := send(h, "GET", page); w.Code != http.StatusOK || !strings.Contains(w.Body.String(), "Quest") {
			t.Errorf("%s: got %d %q", page, w.Code, w.Body)
		}
	}
}

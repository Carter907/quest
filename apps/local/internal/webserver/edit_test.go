package webserver

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"

	"github.com/Carter907/quest/packages/qst-core/curriculum"
	"github.com/Carter907/quest/packages/qst-core/graph"
	"github.com/Carter907/quest/packages/qst-core/quiz"
	"github.com/Carter907/quest/packages/qst-core/workspace"
)

const loopURL = demoURL + "/guides/What%20is%20a%20loop"

// sendEdit makes an edit to a guide that must be accepted, and returns its result.
func sendEdit(t *testing.T, h http.Handler, method string, target string, in any) graph.GraphMutationResultDTO {
	t.Helper()
	return sendEditFor[graph.GraphMutationResultDTO](t, h, method, target, in)
}

func sendEditFor[Out any](t *testing.T, h http.Handler, method string, target string, in any) Out {
	t.Helper()
	w := send(h, method, target, body(toJSON(t, in)))
	var out Out
	if err := json.Unmarshal(w.Body.Bytes(), &out); w.Code != http.StatusOK || err != nil {
		t.Fatalf("%s %s: got %d %q, %v", method, target, w.Code, w.Body, err)
	}
	return out
}

func toJSON(t *testing.T, in any) string {
	t.Helper()
	data, err := json.Marshal(in)
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func readFile(t *testing.T, path string) string {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func TestEditorData(t *testing.T) {
	_, h := demoGraph(t)
	if got := get[graph.GraphDTO](t, h, demoURL+"/manifest"); got.License != "MIT" || got.ManifestRevision == "" || len(got.Guides) != 1 {
		t.Errorf("manifest: %+v", got)
	}
	if got := get[graph.ValidationResultDTO](t, h, demoURL+"/problems"); got.ErrorCount != 1 || got.Issues[0].Code != "curriculum_invalid_material" {
		t.Errorf("problems: %+v, want only the lost material as an error", got)
	}
	if got := get[graph.GraphStatsDTO](t, h, demoURL+"/stats"); got.TotalGuides != 1 {
		t.Errorf("stats: %+v", got)
	}
	if got := get[[]string](t, h, demoURL+"/folders"); !reflect.DeepEqual(got, []string{"basics", "basics/images"}) {
		t.Errorf("folders: %v", got)
	}
	for _, list := range []string{"/quizzes", "/curriculums"} {
		if got := get[[]any](t, h, demoURL+list); len(got) != 1 {
			t.Errorf("%s: %v", list, got)
		}
	}
	if got := get[[]string](t, h, loopURL+"/learning-path"); !reflect.DeepEqual(got, []string{"What is a loop"}) {
		t.Errorf("learning path: %v", got)
	}
	if got := get[[]quiz.EditableItem](t, h, demoURL+"/questions?guide=What%20is%20a%20loop"); len(got) != 1 || got[0].Revision == "" {
		t.Errorf("the guide's questions: %+v", got)
	}
	if got := get[[]quiz.EditableItem](t, h, demoURL+"/questions?guide=Other"); len(got) != 0 {
		t.Errorf("another guide's questions: %+v", got)
	}
}

func TestEditGuides(t *testing.T) {
	dir, h := demoGraph(t)

	made := sendEdit(t, h, "POST", demoURL+"/guides", graph.CreateGuideRequest{
		ID: "Counting", FolderPath: "basics", Scope: "concept", Body: "# Counting\n", Prerequisites: []string{"What is a loop"},
	})
	if !made.Saved || made.Guide.Revision == "" || len(made.Graph.Guides) != 2 {
		t.Fatalf("create: %+v", made)
	}
	path := filepath.Join(dir, "basics", "Counting.md")

	edit := graph.SaveGuideRequest{Scope: "concept", Body: "# Counting up\n", BaseRevision: made.Guide.Revision}
	saved := sendEdit(t, h, "PUT", demoURL+"/guides/Counting", edit)
	if !saved.Saved || !strings.Contains(readFile(t, path), "# Counting up") {
		t.Errorf("save: %+v, file %q", saved, readFile(t, path))
	}

	// This edit started from the version that was just replaced.
	before := readFile(t, path)
	if w := send(h, "PUT", demoURL+"/guides/Counting", body(toJSON(t, edit))); w.Code != http.StatusConflict || w.Header().Get(editHeader) != "" {
		t.Errorf("outdated edit: got %d %q", w.Code, w.Body)
	}
	if got := readFile(t, path); got != before {
		t.Errorf("an outdated edit changed the file to %q", got)
	}

	// A refused name isn't an error, so that the page can show why.
	if got := sendEdit(t, h, "POST", demoURL+"/guides", graph.CreateGuideRequest{ID: "counting"}); got.Saved || got.Validation.ErrorCount != 1 {
		t.Errorf("a name that is taken: %+v", got)
	}
	// Systems can't even look up some names: Windows those with "?", and none of them a null character.
	for _, name := range []string{"What is a loop?", "null\x00character"} {
		for target, in := range map[string]any{
			"/guides":               graph.CreateGuideRequest{ID: name},
			"/guides/Counting/move": moveRequest{Folder: name},
		} {
			got := sendEdit(t, h, "POST", demoURL+target, in)
			if got.Saved || len(got.Validation.Issues) != 1 || !strings.Contains(got.Validation.Issues[0].Message, "invalid filename character") {
				t.Errorf("%s with %q: %+v", target, name, got)
			}
		}
	}

	if got := sendEdit(t, h, "POST", demoURL+"/guides/Counting/move", moveRequest{Folder: "more"}); !got.Saved || got.Guide.FolderPath != "more" {
		t.Errorf("move: %+v", got)
	}

	if got := get[workspace.ImpactPreviewDTO](t, h, loopURL+"/rename?to=Loops"); !got.CanProceed || got.QuizItemCount != 1 {
		t.Errorf("rename preview: %+v", got)
	}
	if got := sendEdit(t, h, "POST", loopURL+"/rename", renameRequest{To: "Loops"}); !got.Saved {
		t.Errorf("rename: %+v", got)
	}
	if got := readFile(t, filepath.Join(dir, "items.yaml")); !strings.Contains(got, "guide_id: Loops") {
		t.Errorf("questions after the rename: %s", got)
	}

	if got := get[workspace.ImpactPreviewDTO](t, h, demoURL+"/guides/Loops/delete?unlink=true"); !got.CanProceed || got.QuizItemCount != 1 {
		t.Errorf("delete preview: %+v", got)
	}
	options := workspace.DeleteGuideOptions{UnlinkReferences: true, ItemAction: "delete"}
	if got := sendEdit(t, h, "POST", demoURL+"/guides/Loops/delete", options); !got.Saved || len(got.Graph.Guides) != 1 {
		t.Errorf("delete: %+v", got)
	}
	if _, err := os.Stat(filepath.Join(dir, "basics", "Loops.md")); !os.IsNotExist(err) {
		t.Errorf("the deleted guide is still there: %v", err)
	}
}

func TestEditSettings(t *testing.T) {
	dir, h := demoGraph(t)
	path := filepath.Join(dir, "manifest.yaml")
	license := "CC-BY-4.0"
	edit := graph.ManifestInputDTO{
		Title: "New title", Description: "About loops", License: &license, Scopes: []string{"concept"},
		Subjects:     []string{"Programming", "Law"},
		Sources:      []graph.SourceDTO{{Title: "Notes", URL: "https://example.com"}},
		Tours:        []graph.TourDTO{{Name: "Start", Guides: []string{"What is a loop"}}},
		BaseRevision: get[graph.GraphDTO](t, h, demoURL+"/manifest").ManifestRevision,
	}
	saved := sendEdit(t, h, "PUT", demoURL+"/manifest", edit)
	got := get[graph.GraphDTO](t, h, demoURL+"/manifest")
	if !saved.Saved || got.Title != "New title" || got.License != license || !reflect.DeepEqual(got.Tours, edit.Tours) ||
		!reflect.DeepEqual(got.Subjects, edit.Subjects) || !reflect.DeepEqual(got.Sources, edit.Sources) {
		t.Errorf("save: %+v, then %+v", saved, got)
	}
	if saved.Graph.ManifestRevision != got.ManifestRevision {
		t.Errorf("revision: got %q, want %q", saved.Graph.ManifestRevision, got.ManifestRevision)
	}

	before := readFile(t, path)
	if w := send(h, "PUT", demoURL+"/manifest", body(toJSON(t, edit))); w.Code != http.StatusConflict {
		t.Errorf("outdated edit: got %d %q", w.Code, w.Body)
	}
	// A mistake isn't an error, so that the page can show it.
	edit.BaseRevision, edit.Scopes = got.ManifestRevision, []string{"other"}
	if got := sendEdit(t, h, "PUT", demoURL+"/manifest", edit); got.Saved || got.Validation.ErrorCount == 0 {
		t.Errorf("removing a scope that is used: %+v", got)
	}
	if got := readFile(t, path); got != before {
		t.Errorf("a refused edit changed the file to %q", got)
	}
}

func TestEditQuestions(t *testing.T) {
	dir, h := demoGraph(t)
	// Learner progress is stored under the ID, so it must survive as it is.
	question := quiz.QuizItemDTO{ID: "Q 50%/a", GuideID: "What is a loop", Segment: "ALL", Type: "essay", Prompt: "When?"}
	target := demoURL + "/questions/Q%2050%25%2Fa"
	saved := func() quiz.EditableItem {
		t.Helper()
		items := get[[]quiz.EditableItem](t, h, demoURL+"/questions")
		at := slices.IndexFunc(items, func(q quiz.EditableItem) bool { return q.ID == question.ID })
		if at < 0 {
			t.Fatalf("%q is missing from %+v", question.ID, items)
		}
		return items[at]
	}

	made := sendEditFor[savedQuestionDTO](t, h, "POST", demoURL+"/questions", question)
	if got := saved(); got.Prompt != "When?" || got.Revision != made.Revision {
		t.Errorf("create: got %+v, want revision %q", got, made.Revision)
	}
	question.Prompt = "When does it stop?"
	edit := saveQuestionRequest{Question: question, BaseRevision: made.Revision}
	changed := sendEditFor[savedQuestionDTO](t, h, "PUT", target, edit)
	if got := saved(); got.Prompt != question.Prompt || got.Revision != changed.Revision || changed.Revision == made.Revision {
		t.Errorf("save: got %+v, want revision %q", got, changed.Revision)
	}

	path := filepath.Join(dir, "items.yaml")
	before := readFile(t, path)
	outdated := deleteQuestionRequest{BaseRevision: made.Revision}
	for name, tt := range map[string]struct {
		method, target string
		in             any
		want           int
	}{
		"outdated save":   {"PUT", target, edit, http.StatusConflict},
		"outdated delete": {"POST", target + "/delete", outdated, http.StatusConflict},
		"taken ID":        {"POST", demoURL + "/questions", question, http.StatusInternalServerError},
		"no prompt":       {"POST", demoURL + "/questions", quiz.QuizItemDTO{ID: "new", GuideID: question.GuideID, Type: "essay"}, http.StatusInternalServerError},
	} {
		w := send(h, tt.method, tt.target, body(toJSON(t, tt.in)))
		if w.Code != tt.want || w.Header().Get(editHeader) != "" {
			t.Errorf("%s: got %d %q, want %d", name, w.Code, w.Body, tt.want)
		}
		if readFile(t, path) != before {
			t.Fatalf("%s: changed items.yaml", name)
		}
	}

	sendEditFor[struct{}](t, h, "POST", target+"/delete", deleteQuestionRequest{BaseRevision: changed.Revision})
	if got := get[[]quiz.EditableItem](t, h, demoURL+"/questions"); len(got) != 1 || got[0].ID != "q1" {
		t.Errorf("after the delete: %+v", got)
	}
}

func TestEditCurriculums(t *testing.T) {
	dir, h := demoGraph(t)
	type detail = curriculum.CurriculumDetailDTO
	target := demoURL + "/curriculums/one"
	tick := func(key string) {
		t.Helper()
		if w := send(h, "POST", demoURL+"/progress/curriculums", body(`{"check_key":"`+key+`","completed":true}`)); w.Code != http.StatusOK {
			t.Fatalf("tick: got %d %q", w.Code, w.Body)
		}
	}

	input, err := curriculum.GetInput(dir, "one")
	if err != nil {
		t.Fatal(err)
	}
	outdated := *input
	input.Title = "First steps"
	saved := sendEditFor[detail](t, h, "PUT", target, input)
	if saved.Title != "First steps" || saved.Revision == input.BaseRevision || saved.Units[0].Materials[0].DataPath != ".materials/sheet.pdf" {
		t.Errorf("save: %+v", saved)
	}
	path := filepath.Join(dir, "curriculums", "one.yaml")
	before := readFile(t, path)
	outdated.Title = "Outdated"
	if w := send(h, "PUT", target, body(toJSON(t, outdated))); w.Code != http.StatusConflict {
		t.Errorf("outdated edit: got %d %q", w.Code, w.Body)
	}
	if got := readFile(t, path); got != before {
		t.Errorf("an outdated edit changed the file to %q", got)
	}

	made := sendEditFor[detail](t, h, "POST", demoURL+"/curriculums", curriculum.CreateCurriculumRequest{
		FolderPath: "tracks", Curriculum: curriculum.CurriculumInputDTO{ID: "two", Title: "Two", Units: []curriculum.UnitInputDTO{{ID: "u1", Title: "Start"}}},
	})
	if made.ID != "two" || made.FolderPath != "tracks" || made.Revision == "" {
		t.Errorf("create: %+v", made)
	}
	if w := send(h, "POST", demoURL+"/curriculums", body(`{"curriculum":{"id":"Two","title":"Again","units":[{"id":"u1","title":"Start"}]}}`)); w.Code != http.StatusInternalServerError || !strings.Contains(w.Body.String(), "already exists") {
		t.Errorf("an ID that is taken: got %d %q", w.Code, w.Body)
	}

	tick("one::u1::done::item_1")
	tick("two::signoff::item_1")
	copied := sendEditFor[detail](t, h, "POST", target+"/duplicate", duplicateCurriculumRequest{To: "copy", Title: "Copy", Folder: "tracks"})
	if copied.ID != "copy" || copied.Title != "Copy" || copied.FolderPath != "tracks" || len(copied.Units) != 1 {
		t.Errorf("duplicate: %+v", copied)
	}
	if got := sendEditFor[detail](t, h, "POST", target+"/move", moveRequest{Folder: "tracks/more"}); got.FolderPath != "tracks/more" {
		t.Errorf("move: %+v", got)
	}
	if got := sendEditFor[curriculum.RenameCurriculumResultDTO](t, h, "POST", target+"/rename", renameRequest{To: "start"}); got.NewID != "start" || got.MigratedChecks != 1 {
		t.Errorf("rename: %+v", got)
	}
	target = demoURL + "/curriculums/start"
	if got := sendEditFor[clearedDTO](t, h, "POST", target+"/reset", struct{}{}); got.ClearedChecks != 1 {
		t.Errorf("reset: %+v", got)
	}
	if got := get[progressDTO](t, h, demoURL+"/progress").CurriculumChecks; !reflect.DeepEqual(got, map[string]bool{"two::signoff::item_1": true}) {
		t.Errorf("ticks after the reset: %v", got)
	}
	if got := sendEditFor[curriculum.DeleteCurriculumResultDTO](t, h, "POST", demoURL+"/curriculums/two/delete", struct{}{}); got.ClearedChecks != 1 {
		t.Errorf("delete: %+v", got)
	}
	var left []string
	for _, c := range get[[]curriculum.CurriculumSummaryDTO](t, h, demoURL+"/curriculums") {
		left = append(left, c.ID)
	}
	slices.Sort(left)
	if !reflect.DeepEqual(left, []string{"copy", "start"}) {
		t.Errorf("left after the delete: %v", left)
	}
}

func TestEditReportsVersions(t *testing.T) {
	dir, h := demoGraph(t)
	before := readVersion(dir).Files
	w := send(h, "POST", demoURL+"/guides", body(`{"id":"New","scope":"concept","body":"# New"}`))
	if want := before + " " + readVersion(dir).Files; w.Code != http.StatusOK || w.Header().Get(editHeader) != want {
		t.Errorf("got %d %q, want versions %q", w.Code, w.Header().Get(editHeader), want)
	}
}

// The page must report and refuse the same things as the MCP server and quest check.
func TestEditsUseEveryCheck(t *testing.T) {
	dir, h := demoGraph(t)
	revision := get[curriculum.CurriculumDetailDTO](t, h, demoURL+"/curriculums/one").Revision
	version := readVersion(dir)
	for name, tt := range map[string]struct{ method, target, body, want string }{
		"unknown guide": {"POST", "/questions", `{"id":"q2","guide_id":"Ghost","type":"essay","prompt":"Why"}`, `guide \"Ghost\" doesn't exist`},
		"scope":         {"POST", "/questions", `{"id":"q2","guide_id":"What is a loop","scope":"other","type":"essay","prompt":"Why"}`, "differs from its guide's scope"},
		"two answers": {"POST", "/questions", `{"id":"q2","guide_id":"What is a loop","type":"multiple_choice","prompt":"Why",` +
			`"choices":[{"text":"a","correct":true},{"text":"b","correct":true}]}`, "question"},
		"new course":        {"POST", "/curriculums", `{"curriculum":{"id":"new","title":"New"}}`, "needs at least one unit"},
		"course":            {"PUT", "/curriculums/one", `{"title":"One","base_revision":"` + revision + `"}`, "needs at least one unit"},
		"disguised as edit": {"POST", "/curriculums", `{"curriculum":{"id":"one","title":"One","base_revision":"` + revision + `","units":[{"id":"u1","title":"Start"}]}}`, "already exists"},
	} {
		w := send(h, tt.method, demoURL+tt.target, body(tt.body))
		if w.Code != http.StatusInternalServerError || !strings.Contains(w.Body.String(), tt.want) {
			t.Errorf("%s: got %d %q, want %q", name, w.Code, w.Body, tt.want)
		}
	}
	if readVersion(dir) != version {
		t.Error("a refused edit changed the files")
	}

	// Every accepted guide edit replaces the problems that the page shows, so it must return all of them.
	writeFiles(t, dir, map[string]string{"quizzes/empty.yaml": "title: Empty\nitems: []\n"})
	settings := get[graph.GraphDTO](t, h, demoURL+"/manifest").ManifestRevision
	loop := get[graph.GuideDetailDTO](t, h, loopURL).Revision
	for _, tt := range []struct{ method, target, body string }{
		{"PUT", demoURL + "/manifest", `{"title":"Demo","scopes":["concept"],"base_revision":"` + settings + `"}`},
		{"PUT", loopURL, `{"scope":"concept","body":"# Loops","base_revision":"` + loop + `"}`},
		{"POST", demoURL + "/guides", `{"id":"New","scope":"concept","body":"# New"}`},
		{"POST", demoURL + "/guides/New/move", `{"folder":"more"}`},
		{"POST", demoURL + "/guides/New/rename", `{"to":"Newer"}`},
		{"POST", demoURL + "/guides/Newer/delete", `{}`},
	} {
		got := sendEditFor[graph.GraphMutationResultDTO](t, h, tt.method, tt.target, json.RawMessage(tt.body))
		want := get[graph.ValidationResultDTO](t, h, demoURL+"/problems")
		if !got.Saved || want.ErrorCount != 2 || !reflect.DeepEqual(got.Validation, want) {
			t.Errorf("%s %s: got %+v, want %+v", tt.method, tt.target, got.Validation, want)
		}
	}
}

func TestEditRefusals(t *testing.T) {
	dir, h := demoGraph(t)
	asIs := func(*http.Request) {}
	const guide = `{"id":"New","scope":"concept","body":"# New"}`
	const question = `{"id":"q2","guide_id":"What is a loop","type":"essay","prompt":"Why"}`
	for name, tt := range map[string]struct {
		method, target, body string
		change               func(*http.Request)
		want                 int
	}{
		"no origin":       {"POST", demoURL + "/guides", guide, func(r *http.Request) { r.Header.Del("Origin") }, http.StatusForbidden},
		"another site":    {"POST", demoURL + "/guides", guide, func(r *http.Request) { r.Header.Set("Origin", "https://evil.example") }, http.StatusForbidden},
		"no cookie":       {"POST", demoURL + "/guides", guide, func(r *http.Request) { r.Header.Del("Cookie") }, http.StatusUnauthorized},
		"another graph":   {"POST", "/api/libraries/open/graphs/other/guides", guide, asIs, http.StatusNotFound},
		"unknown field":   {"POST", demoURL + "/guides", `{"id":"New","text":"x"}`, asIs, http.StatusBadRequest},
		"outside":         {"POST", demoURL + "/guides", `{"id":"New","folder_path":"../..","scope":"concept"}`, asIs, http.StatusInternalServerError},
		"outside by name": {"POST", demoURL + "/guides", `{"id":"../../New","scope":"concept"}`, asIs, http.StatusInternalServerError},
		"move outside":    {"POST", loopURL + "/move", `{"folder":"../.."}`, asIs, http.StatusInternalServerError},
		"no revision":     {"PUT", loopURL, `{"scope":"concept","body":"# Replaced"}`, asIs, http.StatusBadRequest},
		"question site":   {"POST", demoURL + "/questions", question, func(r *http.Request) { r.Header.Set("Origin", "https://evil.example") }, http.StatusForbidden},
		"question cookie": {"POST", demoURL + "/questions/q1/delete", `{"base_revision":"x"}`, func(r *http.Request) { r.Header.Del("Cookie") }, http.StatusUnauthorized},
		"question ID":     {"POST", demoURL + "/questions", `{"guide_id":"What is a loop","type":"essay","prompt":"Why"}`, asIs, http.StatusBadRequest},
		"question guide":  {"POST", demoURL + "/questions", `{"id":"q2","type":"essay","prompt":"Why"}`, asIs, http.StatusBadRequest},
		"blind save":      {"PUT", demoURL + "/questions/q1", `{"question":` + question + `}`, asIs, http.StatusBadRequest},
		"blind delete":    {"POST", demoURL + "/questions/q1/delete", `{}`, asIs, http.StatusBadRequest},
		"settings site":   {"PUT", demoURL + "/manifest", `{}`, func(r *http.Request) { r.Header.Set("Origin", "https://evil.example") }, http.StatusForbidden},
		"settings cookie": {"PUT", demoURL + "/manifest", `{}`, func(r *http.Request) { r.Header.Del("Cookie") }, http.StatusUnauthorized},
		"blind settings":  {"PUT", demoURL + "/manifest", `{"title":"Replaced","scopes":["concept"]}`, asIs, http.StatusBadRequest},
		"course site":     {"POST", demoURL + "/curriculums/one/delete", `{}`, func(r *http.Request) { r.Header.Set("Origin", "https://evil.example") }, http.StatusForbidden},
		"course cookie":   {"POST", demoURL + "/curriculums/one/delete", `{}`, func(r *http.Request) { r.Header.Del("Cookie") }, http.StatusUnauthorized},
		"course unseen":   {"PUT", demoURL + "/curriculums/one", `{"title":"Replaced"}`, asIs, http.StatusBadRequest},
		"course outside":  {"POST", demoURL + "/curriculums", `{"folder_path":"../..","curriculum":{"id":"new","title":"New","units":[{"id":"u1","title":"Start"}]}}`, asIs, http.StatusInternalServerError},
		"course moved":    {"POST", demoURL + "/curriculums/one/move", `{"folder":"../../.."}`, asIs, http.StatusInternalServerError},
		"course copied":   {"POST", demoURL + "/curriculums/one/duplicate", `{"to":"../../new"}`, asIs, http.StatusInternalServerError},
		"missing course":  {"POST", demoURL + "/curriculums/gone/delete", `{}`, asIs, http.StatusInternalServerError},
		"missing guide":   {"PUT", demoURL + "/guides/Gone", `{"body":"x","base_revision":"x"}`, asIs, http.StatusInternalServerError},
	} {
		version := readVersion(filepath.Join(dir, "../.."))
		if w := send(h, tt.method, tt.target, body(tt.body), tt.change); w.Code != tt.want {
			t.Errorf("%s: got %d %q, want %d", name, w.Code, w.Body, tt.want)
		}
		if readVersion(filepath.Join(dir, "../..")) != version {
			t.Errorf("%s: a refused edit changed the files", name)
		}
	}
}

// A linked file can lead to another graph in the library, which an edit to this one must leave alone.
func TestEditsStayInTheGraph(t *testing.T) {
	dir, h := demoGraph(t)
	other := filepath.Join(filepath.Dir(dir), "other")
	writeFiles(t, other, map[string]string{"manifest.yaml": "title: Other\nscopes: [concept]\n", "Shared.md": "---\nscope: concept\n---\n# Shared\n"})
	if err := os.Symlink(filepath.Join(other, "Shared.md"), filepath.Join(dir, "Shared.md")); err != nil {
		t.Skip("can't make links here")
	}
	if err := os.Symlink(other, filepath.Join(dir, "elsewhere")); err != nil {
		t.Fatal(err)
	}
	questions := get[[]quiz.EditableItem](t, h, demoURL+"/questions")
	if err := os.Rename(filepath.Join(dir, "items.yaml"), filepath.Join(other, "items.yaml")); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Join(other, "items.yaml"), filepath.Join(dir, "items.yaml")); err != nil {
		t.Fatal(err)
	}
	writeFiles(t, other, map[string]string{"curriculums/shared.yaml": "title: Shared\n"})
	if err := os.Symlink(filepath.Join(other, "curriculums", "shared.yaml"), filepath.Join(dir, "curriculums", "shared.yaml")); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Join(other, "curriculums"), filepath.Join(dir, "curriculums", "elsewhere")); err != nil {
		t.Fatal(err)
	}
	course := get[curriculum.CurriculumDetailDTO](t, h, demoURL+"/curriculums/shared").Revision
	if err := os.Rename(filepath.Join(dir, "manifest.yaml"), filepath.Join(other, "demo.yaml")); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Join(other, "demo.yaml"), filepath.Join(dir, "manifest.yaml")); err != nil {
		t.Fatal(err)
	}
	settings := get[graph.GraphDTO](t, h, demoURL+"/manifest").ManifestRevision
	otherVersion := readVersion(other)
	revision := get[graph.GuideDetailDTO](t, h, demoURL+"/guides/Shared").Revision
	for _, tt := range []struct{ method, target, body string }{
		{"PUT", demoURL + "/guides/Shared", `{"scope":"concept","body":"# Mine","base_revision":"` + revision + `"}`},
		{"POST", demoURL + "/guides", `{"id":"New","folder_path":"elsewhere","scope":"concept"}`},
		{"POST", loopURL + "/move", `{"folder":"elsewhere"}`},
		{"POST", demoURL + "/questions", `{"id":"q2","guide_id":"What is a loop","type":"essay","prompt":"Why"}`},
		{"PUT", demoURL + "/manifest", `{"title":"Mine","scopes":["concept"],"base_revision":"` + settings + `"}`},
		{"PUT", demoURL + "/curriculums/shared", `{"title":"Mine","units":[{"id":"u1","title":"Start"}],"base_revision":"` + course + `"}`},
		{"POST", demoURL + "/curriculums/shared/rename", `{"to":"mine"}`},
		{"POST", demoURL + "/curriculums/shared/delete", `{}`},
		{"POST", demoURL + "/curriculums", `{"folder_path":"elsewhere","curriculum":{"id":"new","title":"New","units":[{"id":"u1","title":"Start"}]}}`},
		{"POST", demoURL + "/curriculums/one/move", `{"folder":"elsewhere"}`},
		{"POST", demoURL + "/curriculums/one/duplicate", `{"to":"new","folder":"elsewhere"}`},
		{"POST", demoURL + "/questions/q1/delete", `{"base_revision":"` + questions[0].Revision + `"}`},
	} {
		if w := send(h, tt.method, tt.target, body(tt.body)); w.Code == http.StatusOK || !strings.Contains(w.Body.String(), "outside the graph") {
			t.Errorf("%s %s: got %d %q", tt.method, tt.target, w.Code, w.Body)
		}
	}
	if readVersion(other) != otherVersion {
		t.Error("the other graph changed")
	}
}

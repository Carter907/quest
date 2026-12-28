package webserver

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/Carter907/quest/packages/qst-core/graph"
	"github.com/Carter907/quest/packages/qst-core/quiz"
	"github.com/Carter907/quest/packages/qst-core/workspace"
)

const loopURL = demoURL + "/guides/What%20is%20a%20loop"

// sendEdit makes an edit that must be accepted, and returns its result.
func sendEdit(t *testing.T, h http.Handler, method string, target string, in any) graph.GraphMutationResultDTO {
	t.Helper()
	data, err := json.Marshal(in)
	if err != nil {
		t.Fatal(err)
	}
	w := send(h, method, target, body(string(data)))
	var out graph.GraphMutationResultDTO
	if err := json.Unmarshal(w.Body.Bytes(), &out); w.Code != http.StatusOK || err != nil {
		t.Fatalf("%s %s: got %d %q, %v", method, target, w.Code, w.Body, err)
	}
	return out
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
	if got := get[graph.ValidationResultDTO](t, h, demoURL+"/problems"); !got.Valid {
		t.Errorf("problems: %+v", got)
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
	data, err := json.Marshal(edit)
	if err != nil {
		t.Fatal(err)
	}
	before := readFile(t, path)
	if w := send(h, "PUT", demoURL+"/guides/Counting", body(string(data))); w.Code != http.StatusConflict || w.Header().Get(editHeader) != "" {
		t.Errorf("outdated edit: got %d %q", w.Code, w.Body)
	}
	if got := readFile(t, path); got != before {
		t.Errorf("an outdated edit changed the file to %q", got)
	}

	// A refused name isn't an error, so that the page can show why.
	if got := sendEdit(t, h, "POST", demoURL+"/guides", graph.CreateGuideRequest{ID: "counting"}); got.Saved || got.Validation.ErrorCount != 1 {
		t.Errorf("a name that is taken: %+v", got)
	}

	if got := sendEdit(t, h, "POST", demoURL+"/guides/Counting/move", moveGuideRequest{Folder: "more"}); !got.Saved || got.Guide.FolderPath != "more" {
		t.Errorf("move: %+v", got)
	}

	if got := get[workspace.ImpactPreviewDTO](t, h, loopURL+"/rename?to=Loops"); !got.CanProceed || got.QuizItemCount != 1 {
		t.Errorf("rename preview: %+v", got)
	}
	if got := sendEdit(t, h, "POST", loopURL+"/rename", renameGuideRequest{To: "Loops"}); !got.Saved {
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

func TestEditReportsVersions(t *testing.T) {
	dir, h := demoGraph(t)
	before := readVersion(dir).Files
	w := send(h, "POST", demoURL+"/guides", body(`{"id":"New","scope":"concept","body":"# New"}`))
	if want := before + " " + readVersion(dir).Files; w.Code != http.StatusOK || w.Header().Get(editHeader) != want {
		t.Errorf("got %d %q, want versions %q", w.Code, w.Header().Get(editHeader), want)
	}
}

func TestEditRefusals(t *testing.T) {
	dir, h := demoGraph(t)
	asIs := func(*http.Request) {}
	const guide = `{"id":"New","scope":"concept","body":"# New"}`
	for name, tt := range map[string]struct {
		method, target, body string
		change               func(*http.Request)
		want                 int
	}{
		"no origin":       {"POST", demoURL + "/guides", guide, func(r *http.Request) { r.Header.Del("Origin") }, http.StatusForbidden},
		"another site":    {"POST", demoURL + "/guides", guide, func(r *http.Request) { r.Header.Set("Origin", "https://evil.example") }, http.StatusForbidden},
		"no cookie":       {"POST", demoURL + "/guides", guide, func(r *http.Request) { r.Header.Del("Cookie") }, http.StatusUnauthorized},
		"another graph":   {"POST", "/api/graphs/other/guides", guide, asIs, http.StatusNotFound},
		"unknown field":   {"POST", demoURL + "/guides", `{"id":"New","text":"x"}`, asIs, http.StatusBadRequest},
		"outside":         {"POST", demoURL + "/guides", `{"id":"New","folder_path":"../..","scope":"concept"}`, asIs, http.StatusInternalServerError},
		"outside by name": {"POST", demoURL + "/guides", `{"id":"../../New","scope":"concept"}`, asIs, http.StatusInternalServerError},
		"move outside":    {"POST", loopURL + "/move", `{"folder":"../.."}`, asIs, http.StatusInternalServerError},
		"no revision":     {"PUT", loopURL, `{"scope":"concept","body":"# Replaced"}`, asIs, http.StatusBadRequest},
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
	before := readFile(t, filepath.Join(other, "Shared.md"))
	revision := get[graph.GuideDetailDTO](t, h, demoURL+"/guides/Shared").Revision
	for _, tt := range []struct{ method, target, body string }{
		{"PUT", demoURL + "/guides/Shared", `{"scope":"concept","body":"# Mine","base_revision":"` + revision + `"}`},
		{"POST", demoURL + "/guides", `{"id":"New","folder_path":"elsewhere","scope":"concept"}`},
		{"POST", loopURL + "/move", `{"folder":"elsewhere"}`},
	} {
		if w := send(h, tt.method, tt.target, body(tt.body)); w.Code == http.StatusOK || !strings.Contains(w.Body.String(), "outside the graph") {
			t.Errorf("%s %s: got %d %q", tt.method, tt.target, w.Code, w.Body)
		}
	}
	entries, err := os.ReadDir(other)
	if err != nil || len(entries) != 2 || readFile(t, filepath.Join(other, "Shared.md")) != before {
		t.Errorf("the other graph changed: %v, %v", entries, err)
	}
}

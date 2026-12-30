package webserver

import (
	"net/http"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/Carter907/quest/apps/local/internal/library"
)

func TestLastUsed(t *testing.T) {
	root := t.TempDir()
	const future, past = "2999-01-01T00:00:00Z", "2020-01-01T00:00:00Z"
	history := func(at string) string { return `{"records": {"a": {"last_practiced_at": "` + at + `"}}}` }
	writeFiles(t, root, map[string]string{
		"damaged/manifest.yaml":               "title: Damaged\nscopes: [concept]\n",
		"damaged/.practice_history.json":      "{",
		"Maps/PostGIS/manifest.yaml":          "title: PostGIS\nscopes: [concept]\n",
		"Maps/PostGIS/.practice_history.json": history(past),
		"later/manifest.yaml":                 "title: Later\nscopes: [concept]\n",
		"later/.practice_history.json":        history(future),
		"unused/manifest.yaml":                "title: Unused\nscopes: [concept]\n",
	})
	h := testHandler(t, root)
	graphs := func() map[string]graphSummaryDTO {
		t.Helper()
		byName := map[string]graphSummaryDTO{}
		for _, g := range getGraphs(t, h) {
			byName[g.Name] = g
		}
		return byName
	}

	before := graphs()
	for name, want := range map[string]string{"damaged": "", "Maps/PostGIS": past, "later": future, "unused": ""} {
		if got := before[name]; got.LastUsed != want || got.Problem != "" {
			t.Errorf("%s: got %+v, want last used %q", name, got, want)
		}
	}
	if before["Maps/PostGIS"].Folder != "Maps" || before["unused"].Folder != "" {
		t.Errorf("folders: %+v", before)
	}

	start := time.Now().Add(-2 * time.Second)
	for _, name := range []string{"damaged", "Maps%2FPostGIS", "later"} {
		if w := send(h, "POST", "/api/libraries/open/graphs/"+name+"/opened"); w.Code != http.StatusOK {
			t.Fatalf("%s: got %d %q", name, w.Code, w.Body)
		}
	}
	after := graphs()
	for _, name := range []string{"damaged", "Maps/PostGIS"} {
		if at, err := time.Parse(time.RFC3339, after[name].LastUsed); err != nil || at.Before(start) || at.After(time.Now()) {
			t.Errorf("%s: last used %q, %v", name, after[name].LastUsed, err)
		}
	}
	if after["later"].LastUsed != future || after["unused"].LastUsed != "" {
		t.Errorf("got %+v", after)
	}

	if w := send(h, "POST", "/api/libraries/open/graphs/missing/opened"); w.Code != http.StatusNotFound {
		t.Errorf("missing graph: got %d %q", w.Code, w.Body)
	}
	// Opening a graph must leave its folder alone, because it may be shared.
	if entries, err := os.ReadDir(filepath.Join(root, "unused")); err != nil || len(entries) != 1 {
		t.Errorf("graph holds %v, %v", entries, err)
	}
	if entries, err := os.ReadDir(filepath.Join(root, "Maps", "PostGIS")); err != nil || len(entries) != 2 {
		t.Errorf("graph holds %v, %v", entries, err)
	}
}

func TestReadsWithoutSavingOpened(t *testing.T) {
	root := t.TempDir()
	writeFiles(t, root, map[string]string{"file": "x", "lib/demo/manifest.yaml": "title: Demo\nscopes: [concept]\n"})
	opened := library.NewOpened(filepath.Join(root, "file", "opened.json")) // a file can't hold another
	lib := filepath.Join(root, "lib")
	h := newHandler(openTestLibrary(t, lib), testRecent(t), opened, t.TempDir(), testApp, testViewer, 4180, testToken)
	graphs := "/api/libraries/" + libraryID(lib) + "/graphs"
	if w := send(h, "POST", graphs+"/demo/opened"); w.Code != http.StatusInternalServerError {
		t.Errorf("saving: got %d %q", w.Code, w.Body)
	}
	if w := send(h, "GET", graphs+"/demo"); w.Code != http.StatusOK {
		t.Errorf("graph: got %d %q", w.Code, w.Body)
	}
	if got := get[[]graphSummaryDTO](t, h, graphs); len(got) != 1 || got[0].LastUsed != "" || got[0].Problem != "" {
		t.Errorf("graphs: %+v", got)
	}
}

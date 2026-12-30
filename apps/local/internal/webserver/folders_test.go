package webserver

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/Carter907/quest/apps/local/internal/library"
	"github.com/Carter907/quest/packages/qst-core/graph"
)

func folderURL(path string) string {
	return "/api/folders?path=" + url.QueryEscape(path)
}

func TestFolders(t *testing.T) {
	root := t.TempDir()
	writeFiles(t, root, map[string]string{
		"lib/demo/manifest.yaml":  "title: Demo\nscopes: [concept]\n",
		"lib/demo/basics/One.md":  "# One",
		"lib/Zoo/a/manifest.yaml": "title: Not counted\nscopes: [concept]\n",
		"lib/apples/notes.txt":    "x",
		"lib/.hidden/notes.txt":   "x",
		"lib/private.txt":         "x",
		"elsewhere/notes.txt":     "x",
	})
	lib := filepath.Join(root, "lib")
	h := testHandler(t, lib)
	in := func(names ...string) string { return filepath.Join(append([]string{lib}, names...)...) }

	want := folderDTO{Path: lib, Parent: root, GraphCount: 1, Folders: []subfolderDTO{
		{Name: "apples", Path: in("apples")},
		{Name: "demo", Path: in("demo"), IsGraph: true},
		{Name: "Zoo", Path: in("Zoo")},
	}}
	for _, target := range []string{"/api/folders", folderURL(lib), folderURL(in("demo", ".."))} {
		if got := get[folderDTO](t, h, target); !reflect.DeepEqual(got, want) {
			t.Errorf("%s: got %+v, want %+v", target, got, want)
		}
	}
	if got := get[folderDTO](t, h, folderURL(in("demo"))); !got.IsGraph || len(got.Folders) != 1 {
		t.Errorf("graph: %+v", got)
	}
	// Other folders on the computer can be opened too, including hidden ones that the user names.
	for _, path := range []string{root, in(".hidden")} {
		if got := get[folderDTO](t, h, folderURL(path)); got.Path != path {
			t.Errorf("%s: %+v", path, got)
		}
	}
	top := filepath.VolumeName(root) + string(filepath.Separator)
	if got := get[folderDTO](t, h, folderURL(top)); got.Parent != "" || len(got.Folders) == 0 {
		t.Errorf("top folder: %+v", got)
	}

	for path, message := range map[string]string{
		"lib": "full path", "../lib": "full path", in("gone"): "no folder at", in("private.txt"): "not a folder",
	} {
		if w := send(h, "GET", folderURL(path)); w.Code != http.StatusBadRequest || !strings.Contains(w.Body.String(), message) {
			t.Errorf("%s: got %d %q", path, w.Code, w.Body)
		}
	}
	locked := in("locked")
	if err := os.Mkdir(locked, 0); err != nil {
		t.Fatal(err)
	}
	if _, err := os.ReadDir(locked); err != nil { // the superuser and Windows can still read it
		if w := send(h, "GET", folderURL(locked)); w.Code != http.StatusBadRequest || !strings.Contains(w.Body.String(), "permission") {
			t.Errorf("locked folder: got %d %q", w.Code, w.Body)
		}
	}
	if err := os.Remove(locked); err != nil {
		t.Fatal(err)
	}
	signedOut := func(r *http.Request) { r.Header.Del("Cookie") }
	if w := send(h, "GET", "/api/folders", signedOut); w.Code != http.StatusUnauthorized || strings.Contains(w.Body.String(), "lib") {
		t.Errorf("without the cookie: got %d %q", w.Code, w.Body)
	}

	if os.Symlink(filepath.Join(root, "elsewhere"), in("linked")) != nil || os.Symlink(in("private.txt"), in("linked file")) != nil {
		t.Skip("this computer can't make links")
	}
	if got := get[folderDTO](t, h, folderURL(lib)); len(got.Folders) != 4 || got.Folders[2].Name != "linked" {
		t.Errorf("with links: %+v", got)
	}
}

func TestSwitchLibrary(t *testing.T) {
	root := t.TempDir()
	const guide = "---\nscope: concept\n---\n# One\n"
	writeFiles(t, root, map[string]string{
		"first/demo/manifest.yaml":  "title: First\nscopes: [concept]\n",
		"first/demo/One.md":         guide,
		"second/demo/manifest.yaml": "title: Second\nscopes: [concept]\n",
		"second/demo/One.md":        guide,
	})
	first, second := filepath.Join(root, "first"), filepath.Join(root, "second")
	h := newHandler(openTestLibrary(t, first), testRecent(t), testOpened(t), t.TempDir(), testApp, testViewer, 4180, testToken)
	graphsURL := func(library string) string { return "/api/libraries/" + libraryID(library) + "/graphs" }
	switchTo := func(path string) *httptest.ResponseRecorder {
		return send(h, "POST", "/api/library", body(toJSON(t, switchLibraryRequest{Path: path})))
	}

	for path, message := range map[string]string{
		"": "full path", "second": "full path", filepath.Join(root, "gone"): "no folder at", filepath.Join(first, "demo", "One.md"): "not a folder",
	} {
		if w := switchTo(path); w.Code != http.StatusBadRequest || !strings.Contains(w.Body.String(), message) {
			t.Errorf("%q: got %d %q", path, w.Code, w.Body)
		}
	}
	if got := get[[]graphSummaryDTO](t, h, graphsURL(first)); got[0].Title != "First" {
		t.Errorf("a refused switch changed the library: %+v", got)
	}

	var opened libraryDTO
	if w := switchTo(second); w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &opened) != nil || opened.Path != second {
		t.Fatalf("got %d %q", w.Code, w.Body)
	}
	if got := get[libraryDTO](t, h, "/api/library"); got != opened {
		t.Errorf("library: %+v, want %+v", got, opened)
	}
	if got := get[[]graphSummaryDTO](t, h, graphsURL(second)); got[0].Title != "Second" {
		t.Errorf("graphs: %+v", got)
	}

	// A page that is still open from the first library mustn't read or change the graph with the same name in the second.
	before := readFile(t, filepath.Join(second, "demo", "One.md"))
	edit := graph.SaveGuideRequest{Scope: "concept", Body: "# Mine\n", BaseRevision: get[graph.GuideDetailDTO](t, h, graphsURL(second)+"/demo/guides/One").Revision}
	for _, w := range []*httptest.ResponseRecorder{
		send(h, "GET", graphsURL(first)+"/demo"),
		send(h, "PUT", graphsURL(first)+"/demo/guides/One", body(toJSON(t, edit))),
		send(h, "POST", graphsURL(first), body(`{"folder":"new","settings":{}}`)),
	} {
		if w.Code != http.StatusGone || !strings.Contains(w.Body.String(), "no longer open") {
			t.Errorf("page from the first library: got %d %q", w.Code, w.Body)
		}
	}
	if readFile(t, filepath.Join(second, "demo", "One.md")) != before {
		t.Error("a page from the first library changed the second")
	}

	// It works again once its own library is back.
	if w := switchTo(first); w.Code != http.StatusOK {
		t.Fatalf("got %d %q", w.Code, w.Body)
	}
	if got := get[[]graphSummaryDTO](t, h, graphsURL(first)); got[0].Title != "First" {
		t.Errorf("graphs: %+v", got)
	}
}

func TestRecentFolders(t *testing.T) {
	root := t.TempDir()
	writeFiles(t, root, map[string]string{"first/notes.txt": "x", "graph/manifest.yaml": "title: Graph\n"})
	first, single := filepath.Join(root, "first"), filepath.Join(root, "graph")
	h := testHandler(t, first)
	check := func(want ...subfolderDTO) {
		t.Helper()
		got := get[[]subfolderDTO](t, h, "/api/folders/recent")
		if got == nil || len(got) != len(want) || len(want) > 0 && !reflect.DeepEqual(got, want) {
			t.Errorf("got %+v, want %+v", got, want)
		}
	}
	open := func(path string, status int) {
		t.Helper()
		if w := send(h, "POST", "/api/library", body(toJSON(t, switchLibraryRequest{Path: path}))); w.Code != status {
			t.Fatalf("%s: got %d %q", path, w.Code, w.Body)
		}
	}

	check()
	open(single, http.StatusOK)
	open(filepath.Join(root, "gone"), http.StatusBadRequest)
	check(subfolderDTO{Name: "first", Path: first})
	open(first, http.StatusOK)
	check(subfolderDTO{Name: "graph", Path: single, IsGraph: true})
	if w := send(h, "GET", "/api/folders/recent", func(r *http.Request) { r.Header.Del("Cookie") }); w.Code != http.StatusUnauthorized {
		t.Errorf("without the cookie: got %d %q", w.Code, w.Body)
	}
}

func TestOpensWithoutSavingRecentFolders(t *testing.T) {
	root := t.TempDir()
	writeFiles(t, root, map[string]string{"file": "x", "next/notes.txt": "x"})
	recent := library.NewRecent(filepath.Join(root, "file", "recent.json")) // a file can't hold another
	h := newHandler(openTestLibrary(t, root), recent, testOpened(t), t.TempDir(), testApp, testViewer, 4180, testToken)
	next := filepath.Join(root, "next")
	if w := send(h, "POST", "/api/library", body(toJSON(t, switchLibraryRequest{Path: next}))); w.Code != http.StatusOK {
		t.Errorf("got %d %q", w.Code, w.Body)
	}
}

func TestSwitchStopsWatching(t *testing.T) {
	dir, _ := demoGraph(t)
	h := testHandler(t, filepath.Dir(dir))
	watching := httptest.NewRecorder()
	done := make(chan struct{})
	go func() {
		defer close(done)
		r := httptest.NewRequest("GET", demoURL+"/changes", nil)
		r.Host = testHost
		r.AddCookie(&http.Cookie{Name: "quest_4180", Value: testToken})
		h.ServeHTTP(watching, r)
	}()
	open := func(path string) {
		t.Helper()
		if w := send(h, "POST", "/api/library", body(toJSON(t, switchLibraryRequest{Path: path}))); w.Code != http.StatusOK {
			t.Fatalf("got %d %q", w.Code, w.Body)
		}
	}
	// Opening the same library again changes nothing.
	open(filepath.Dir(dir))
	select {
	case <-done:
		t.Fatal("stopped watching a library that is still open")
	case <-time.After(100 * time.Millisecond):
	}
	open(t.TempDir())
	select {
	case <-done:
	case <-time.After(10 * time.Second):
		t.Fatal("still watching the first library")
	}
	if watching.Code != http.StatusOK {
		t.Errorf("got %d %q", watching.Code, watching.Body)
	}
}

func TestCreateGraph(t *testing.T) {
	root := t.TempDir()
	h := testHandler(t, root)
	const target = "/api/libraries/open/graphs"
	create := func(folder string, title string) createGraphRequest {
		return createGraphRequest{Folder: folder, Settings: graph.DefaultManifestInput(title, "")}
	}

	res := sendEdit(t, h, "POST", target, create("knots", "Knots"))
	if !res.Saved || res.DirPath != filepath.Join(root, "knots") {
		t.Fatalf("got %+v", res)
	}
	if got := getGraphs(t, h); len(got) != 1 || got[0].Name != "knots" || got[0].Title != "Knots" || got[0].Problem != "" {
		t.Errorf("graphs: %+v", got)
	}
	for _, folder := range []string{"", "..", "../outside", "a/b"} {
		if res := sendEdit(t, h, "POST", target, create(folder, "Outside")); res.Saved || len(res.Validation.Issues) == 0 {
			t.Errorf("folder %q: %+v", folder, res)
		}
	}
	if res := sendEdit(t, h, "POST", target, create("untitled", "")); res.Saved {
		t.Errorf("no title: %+v", res)
	}
	if w := send(h, "POST", target, body(toJSON(t, create("Knots", "Again")))); w.Code != http.StatusBadRequest || !strings.Contains(w.Body.String(), "already exists") {
		t.Errorf("used name: got %d %q", w.Code, w.Body)
	}
	single := testHandler(t, filepath.Join(root, "knots"))
	if w := send(single, "POST", target, body(toJSON(t, create("inner", "Inner")))); w.Code != http.StatusBadRequest || !strings.Contains(w.Body.String(), "single graph") {
		t.Errorf("inside a graph: got %d %q", w.Code, w.Body)
	}
	entries, err := os.ReadDir(root)
	if err != nil || len(entries) != 1 {
		t.Errorf("a refused graph left something behind: %v, %v", entries, err)
	}
}

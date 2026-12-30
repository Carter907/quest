package webserver

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"runtime"
	"strings"
	"testing"

	"github.com/Carter907/quest/packages/qst-core/notes"
)

const (
	stylesURL   = "/api/libraries/open/styles"
	learnersURL = "/api/learners"
)

func TestNotes(t *testing.T) {
	root := t.TempDir()
	lib, learners := filepath.Join(root, "lib"), filepath.Join(root, "config", "quest", "learners")
	writeFiles(t, lib, map[string]string{"demo/manifest.yaml": "title: Demo\nscopes: [concept]\n"})
	h := newHandler(openTestLibrary(t, lib), testRecent(t), testOpened(t), learners, testApp, testViewer, 4180, testToken)

	for target, dir := range map[string]string{
		"/api/libraries/" + libraryID(lib) + "/styles": filepath.Join(lib, ".quest", "styles"),
		learnersURL: learners,
	} {
		if got := get[[]notes.Summary](t, h, target); got == nil || len(got) != 0 {
			t.Errorf("%s: %+v", target, got)
		}
		if _, err := os.Stat(dir); !os.IsNotExist(err) {
			t.Errorf("%s: listing made the folder: %v", target, err)
		}

		const name = "50% C++ & more"
		note := target + "/50%25%20C++%20&%20more"
		made := sendEditFor[notes.Note](t, h, "POST", target, createNoteRequest{Name: name, Description: "First", Text: "# One\n"})
		if made.Name != name || made.Revision == "" {
			t.Fatalf("created %+v", made)
		}
		if got := get[notes.Note](t, h, note); got != made || got.Text != "# One" {
			t.Errorf("read %+v, want %+v", got, made)
		}
		saved := sendEditFor[notes.Note](t, h, "PUT", note, saveNoteRequest{Description: "Second", Text: "Two", BaseRevision: made.Revision})
		if got := get[[]notes.Summary](t, h, target); !reflect.DeepEqual(got, []notes.Summary{{Name: name, Description: "Second"}}) {
			t.Errorf("list: %+v", got)
		}

		path := filepath.Join(dir, name+".md")
		before := readFile(t, path)
		for label, tt := range map[string]struct {
			method, target string
			in             any
			want           int
			message        string
		}{
			"outdated":             {"PUT", note, saveNoteRequest{Description: "x", Text: "x", BaseRevision: made.Revision}, http.StatusConflict, "changed"},
			"no revision":          {"PUT", note, saveNoteRequest{Description: "x", Text: "x"}, http.StatusBadRequest, "base_revision"},
			"no text":              {"PUT", note, saveNoteRequest{Description: "x", BaseRevision: saved.Revision}, http.StatusBadRequest, "text cannot be empty"},
			"missing":              {"PUT", target + "/gone", saveNoteRequest{Description: "x", Text: "x", BaseRevision: saved.Revision}, http.StatusNotFound, "not found"},
			"taken name":           {"POST", target, createNoteRequest{Name: strings.ToUpper(name), Description: "x", Text: "x"}, http.StatusBadRequest, "Choose another"},
			"path as a name":       {"POST", target, createNoteRequest{Name: "../x", Description: "x", Text: "x"}, http.StatusBadRequest, "invalid"},
			"outdated delete":      {"POST", note + "/delete", deleteNoteRequest{BaseRevision: made.Revision}, http.StatusConflict, "changed"},
			"unread delete":        {"POST", note + "/delete", deleteNoteRequest{}, http.StatusConflict, "changed"},
			"delete of a path":     {"POST", target + "/..%2Fx/delete", deleteNoteRequest{BaseRevision: saved.Revision}, http.StatusNotFound, "not found"},
			"delete of a gone one": {"POST", target + "/gone/delete", deleteNoteRequest{BaseRevision: saved.Revision}, http.StatusNotFound, "not found"},
		} {
			w := send(h, tt.method, tt.target, body(toJSON(t, tt.in)))
			if w.Code != tt.want || !strings.Contains(w.Body.String(), tt.message) {
				t.Errorf("%s %s: got %d %q, want %d %q", target, label, w.Code, w.Body, tt.want, tt.message)
			}
			if readFile(t, path) != before {
				t.Fatalf("%s %s: changed the file", target, label)
			}
		}

		sendEditFor[struct{}](t, h, "POST", note+"/delete", deleteNoteRequest{BaseRevision: saved.Revision})
		if w := send(h, "GET", note); w.Code != http.StatusNotFound {
			t.Errorf("%s: still there: %d %q", target, w.Code, w.Body)
		}
	}

	if info, err := os.Stat(learners); err != nil || runtime.GOOS != "windows" && info.Mode().Perm() != 0o700 {
		t.Errorf("others can open the learners: %v, %v", info, err)
	}
}

func TestLearnersArePrivate(t *testing.T) {
	h := testHandler(t, t.TempDir())
	sendEditFor[notes.Note](t, h, "POST", learnersURL, createNoteRequest{Name: "Sam", Description: "secret", Text: "secret"})
	for _, target := range []string{learnersURL, learnersURL + "/Sam"} {
		for label, change := range map[string]func(*http.Request){
			"no cookie":      func(r *http.Request) { r.Header.Del("Cookie") },
			"another origin": func(r *http.Request) { r.Header.Set("Origin", "https://evil.example") },
			"another host":   func(r *http.Request) { r.Host = "evil.example" },
		} {
			if w := send(h, "GET", target, change); w.Code == http.StatusOK || strings.Contains(w.Body.String(), "secret") {
				t.Errorf("%s with %s: got %d %q", target, label, w.Code, w.Body)
			}
		}
	}
	for _, page := range []string{"/learners", "/learners/Sam", "/styles", "/styles/Socratic"} {
		if w := send(h, "GET", page); w.Code != http.StatusOK || w.Body.String() != "<title>Quest</title>" {
			t.Errorf("%s: got %d %q", page, w.Code, w.Body)
		}
	}
}

func TestStyleUses(t *testing.T) {
	root := t.TempDir()
	plan := func(style string) string { return "---\ndescription: d\nstyle: " + style + "\n---\nText\n" }
	const manifest = "title: Demo\nscopes: [concept]\n"
	writeFiles(t, root, map[string]string{
		"uses/manifest.yaml":           manifest,
		"uses/.plans/a.md":             plan("Calm"),
		"uses/.plans/b.md":             plan("Socratic"),
		"uses/.plans/broken.md":        "---\nno end\n",
		"other/manifest.yaml":          manifest,
		"other/.plans/a.md":            plan("Calm"),
		"none/manifest.yaml":           manifest,
		"broken/manifest.yaml":         manifest,
		"broken/.plans/broken.md":      "---\nno end\n",
		"broken/.plans/style-guide.md": "Use Socratic.",
	})
	h := testHandler(t, root)
	want := styleUsesDTO{Graphs: []string{"uses"}, Unread: []string{"broken"}}
	if got := get[styleUsesDTO](t, h, stylesURL+"/Socratic/uses"); !reflect.DeepEqual(got, want) {
		t.Errorf("got %+v, want %+v", got, want)
	}
}

func TestStylesLinkedOutside(t *testing.T) {
	root, outside := t.TempDir(), t.TempDir()
	writeFiles(t, outside, map[string]string{"secret.md": "secret"})
	if err := os.Symlink(outside, filepath.Join(root, ".quest")); err != nil {
		t.Skip("links aren't available")
	}
	h := testHandler(t, root)
	for _, w := range []*httptest.ResponseRecorder{
		send(h, "GET", stylesURL),
		send(h, "GET", stylesURL+"/secret"),
		send(h, "POST", stylesURL, body(`{"name":"x","description":"x","text":"x"}`)),
	} {
		if w.Code != http.StatusInternalServerError {
			t.Errorf("got %d %q", w.Code, w.Body)
		}
	}
	if entries, err := os.ReadDir(outside); err != nil || len(entries) != 1 {
		t.Errorf("wrote outside the library: %v, %v", entries, err)
	}
}

package media

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

const svg = `<svg xmlns="http://www.w3.org/2000/svg"/>`

func writeFile(t *testing.T, path string, data string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(data), 0o644); err != nil {
		t.Fatal(err)
	}
}

// newTestServer returns a workspace directory and a handler serving it. The
// workspace has a sibling "secret.svg" that must never be reachable.
func newTestServer(t *testing.T) (string, *Server, http.Handler) {
	t.Helper()
	parent := t.TempDir()
	ws := filepath.Join(parent, "ws")
	writeFile(t, filepath.Join(parent, "secret.svg"), "secret")
	writeFile(t, filepath.Join(ws, "limits", "images", "hole.svg"), svg)

	s := &Server{}
	s.SetRoot(ws)
	next := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusTeapot)
	})
	return ws, s, s.Middleware(next)
}

func request(h http.Handler, method string, target string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(method, target, nil))
	return rec
}

func TestServesWorkspaceImages(t *testing.T) {
	ws, _, h := newTestServer(t)
	writeFile(t, filepath.Join(ws, "My Figures", "50% done.PNG"), "png")

	rec := request(h, http.MethodGet, "/workspace-media/limits/images/hole.svg")
	if rec.Code != http.StatusOK || rec.Body.String() != svg {
		t.Fatalf("got %d %q", rec.Code, rec.Body.String())
	}
	if got := rec.Header().Get("Content-Type"); got != "image/svg+xml" {
		t.Errorf("Content-Type = %q", got)
	}
	if got := rec.Header().Get("X-Content-Type-Options"); got != "nosniff" {
		t.Errorf("X-Content-Type-Options = %q", got)
	}
	if got := rec.Header().Get("Content-Security-Policy"); got != contentSecurityPolicy {
		t.Errorf("Content-Security-Policy = %q", got)
	}

	rec = request(h, http.MethodGet, "/workspace-media/My%20Figures/50%25%20done.PNG")
	if rec.Code != http.StatusOK || rec.Header().Get("Content-Type") != "image/png" {
		t.Errorf("escaped name: got %d %q", rec.Code, rec.Header().Get("Content-Type"))
	}
}

func TestRefusesUnsafeRequests(t *testing.T) {
	ws, _, h := newTestServer(t)
	writeFile(t, filepath.Join(ws, "manifest.yaml"), "title: x")
	writeFile(t, filepath.Join(ws, "scan.bmp"), "bmp")
	if err := os.Mkdir(filepath.Join(ws, "dir.svg"), 0o755); err != nil {
		t.Fatal(err)
	}
	abs := filepath.ToSlash(filepath.Join(filepath.Dir(ws), "secret.svg"))

	for name, target := range map[string]string{
		"parent":            "/workspace-media/../secret.svg",
		"nested parent":     "/workspace-media/limits/../../secret.svg",
		"encoded dots":      "/workspace-media/%2e%2e/secret.svg",
		"encoded slash":     "/workspace-media/..%2fsecret.svg",
		"encoded backslash": "/workspace-media/..%5csecret.svg",
		"absolute":          "/workspace-media/" + abs,
		"non-image":         "/workspace-media/manifest.yaml",
		"unpublishable":     "/workspace-media/scan.bmp",
		"directory":         "/workspace-media/dir.svg",
		"missing":           "/workspace-media/nope.svg",
		"empty":             "/workspace-media/",
	} {
		if rec := request(h, http.MethodGet, target); rec.Code != http.StatusNotFound {
			t.Errorf("%s: got %d, want 404", name, rec.Code)
		}
	}

	if rec := request(h, http.MethodPost, "/workspace-media/limits/images/hole.svg"); rec.Code != http.StatusMethodNotAllowed {
		t.Errorf("POST: got %d, want 405", rec.Code)
	}
}

func TestSymlinksMustStayInWorkspace(t *testing.T) {
	ws, _, h := newTestServer(t)
	links := map[string]string{
		"inside.svg":  filepath.Join("limits", "images", "hole.svg"),
		"outside.svg": filepath.Join("..", "secret.svg"),
		"outdir":      "..",
	}
	for link, target := range links {
		if err := os.Symlink(target, filepath.Join(ws, link)); err != nil {
			t.Skipf("symlinks unavailable: %v", err)
		}
	}

	for target, want := range map[string]int{
		"/workspace-media/inside.svg":        http.StatusOK,
		"/workspace-media/outside.svg":       http.StatusNotFound,
		"/workspace-media/outdir/secret.svg": http.StatusNotFound,
	} {
		if rec := request(h, http.MethodGet, target); rec.Code != want {
			t.Errorf("%s: got %d, want %d", target, rec.Code, want)
		}
	}
}

func TestServesOnlyTheOpenWorkspace(t *testing.T) {
	_, s, h := newTestServer(t)
	const target = "/workspace-media/limits/images/hole.svg"

	s.SetRoot(t.TempDir())
	if rec := request(h, http.MethodGet, target); rec.Code != http.StatusNotFound {
		t.Errorf("after switching workspace: got %d, want 404", rec.Code)
	}
	s.SetRoot("")
	if rec := request(h, http.MethodGet, target); rec.Code != http.StatusNotFound {
		t.Errorf("with no workspace: got %d, want 404", rec.Code)
	}
}

func TestPassesOtherRequestsThrough(t *testing.T) {
	_, _, h := newTestServer(t)
	for _, target := range []string{"/", "/index.html", "/assets/app.js", "/workspace-media"} {
		if rec := request(h, http.MethodGet, target); rec.Code != http.StatusTeapot {
			t.Errorf("%s: got %d, want pass-through", target, rec.Code)
		}
	}
}

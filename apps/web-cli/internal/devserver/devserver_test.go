package devserver

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/Carter907/quest/apps/web-cli/internal/bundle"
)

func createDevWorkspace(t *testing.T) string {
	t.Helper()
	root := t.TempDir()
	mustWrite(t, filepath.Join(root, "qst.yaml"), "title: Dev Preview Graph\nscopes:\n  - definition\n")
	mustWrite(t, filepath.Join(root, "guides", "intro.md"), "---\nscope: definition\n---\n# Intro\nHello v1\n")
	return root
}

func mustWrite(t *testing.T, p string, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(p), 0755); err != nil {
		t.Fatalf("mkdir %s: %v", p, err)
	}
	if err := os.WriteFile(p, []byte(content), 0644); err != nil {
		t.Fatalf("write %s: %v", p, err)
	}
}

func TestDevServerRoutingAndLiveReload(t *testing.T) {
	ws := createDevWorkspace(t)
	srv, err := New(Options{WorkspaceDir: ws})
	if err != nil {
		t.Fatalf("New devserver failed: %v", err)
	}
	h := srv.Handler()

	// 1. /robots.txt
	req := httptest.NewRequest(http.MethodGet, "/robots.txt", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "Disallow: /") {
		t.Fatalf("unexpected /robots.txt response: code=%d body=%q", rec.Code, rec.Body.String())
	}

	// 2. Fallback HTML inspector when no viewerDir is present
	req = httptest.NewRequest(http.MethodGet, "/", nil)
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "Dev Preview Graph") {
		t.Fatalf("unexpected fallback root response: code=%d", rec.Code)
	}

	// 3. /data/manifest.json
	req = httptest.NewRequest(http.MethodGet, "/data/manifest.json", nil)
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for manifest.json, got %d", rec.Code)
	}
	var m1 bundle.Manifest
	if err := json.Unmarshal(rec.Body.Bytes(), &m1); err != nil {
		t.Fatalf("unmarshal manifest: %v", err)
	}

	// 4. Missing data file returns 404 (no SPA fallback)
	req = httptest.NewRequest(http.MethodGet, "/data/guides/missing.json", nil)
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for missing data file, got %d", rec.Code)
	}

	// 5. Path traversal returns 404
	req = httptest.NewRequest(http.MethodGet, "/data/../../qst.yaml", nil)
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for path traversal, got %d", rec.Code)
	}

	// 6. Edit guide on disk and fetch /data/manifest.json -> live rebuild updates release hash
	mustWrite(t, filepath.Join(ws, "guides", "intro.md"), "---\nscope: definition\n---\n# Intro\nHello v2 updated\n")
	req = httptest.NewRequest(http.MethodGet, "/data/manifest.json", nil)
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 after edit, got %d", rec.Code)
	}
	var m2 bundle.Manifest
	if err := json.Unmarshal(rec.Body.Bytes(), &m2); err != nil {
		t.Fatalf("unmarshal updated manifest: %v", err)
	}
	if m2.ReleaseHash == m1.ReleaseHash {
		t.Fatalf("expected release hash to change after live edit")
	}
}

func TestDevServerWithViewerDir(t *testing.T) {
	ws := createDevWorkspace(t)
	viewerDir := t.TempDir()
	mustWrite(t, filepath.Join(viewerDir, "index.html"), "<html>SPA_SHELL</html>")
	mustWrite(t, filepath.Join(viewerDir, "assets", "app.js"), "window.__APP = true;")

	srv, err := New(Options{WorkspaceDir: ws, ViewerDir: viewerDir})
	if err != nil {
		t.Fatalf("New devserver failed: %v", err)
	}
	h := srv.Handler()

	// SPA deep link falls back to index.html
	req := httptest.NewRequest(http.MethodGet, "/guide/intro?lines=1-2", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "SPA_SHELL") {
		t.Fatalf("expected SPA index.html fallback, got code=%d body=%q", rec.Code, rec.Body.String())
	}

	// Static asset served directly
	req = httptest.NewRequest(http.MethodGet, "/assets/app.js", nil)
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "window.__APP") {
		t.Fatalf("expected asset response, got code=%d", rec.Code)
	}

	// Missing static asset under /assets/ returns 404
	req = httptest.NewRequest(http.MethodGet, "/assets/missing.js", nil)
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for missing /assets/ file, got %d", rec.Code)
	}
}

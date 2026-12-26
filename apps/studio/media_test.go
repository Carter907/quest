package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestLoadGraphServesWorkspaceImages(t *testing.T) {
	t.Setenv("XDG_CONFIG_HOME", t.TempDir())
	dir := t.TempDir()
	for name, data := range map[string]string{
		"manifest.yaml": "title: Figures\nscopes: [definition]\nadherences: [strict]\n",
		"figure.svg":    "<svg/>",
	} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(data), 0o644); err != nil {
			t.Fatal(err)
		}
	}

	app := NewApp()
	handler := app.media.Middleware(http.NotFoundHandler())
	status := func() int {
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/workspace-media/figure.svg", nil))
		return rec.Code
	}

	if got := status(); got != http.StatusNotFound {
		t.Fatalf("before LoadGraph: got %d, want 404", got)
	}
	if _, err := app.LoadGraph(dir); err != nil {
		t.Fatal(err)
	}
	if got := status(); got != http.StatusOK {
		t.Fatalf("after LoadGraph: got %d, want 200", got)
	}
}

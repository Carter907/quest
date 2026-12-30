package webserver

import (
	"archive/zip"
	"bytes"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

// sharedGraph makes a library with one graph that has no errors, named "My demo", and returns the graph's folder.
func sharedGraph(t *testing.T) (string, http.Handler) {
	t.Helper()
	root := t.TempDir()
	dir := filepath.Join(root, "My demo")
	writeFiles(t, dir, map[string]string{
		"manifest.yaml": "format: 2\ntitle: Demo\nscopes: [concept]\n",
		"Loops.md":      "---\nscope: concept\n---\n# Loops\n\nA loop repeats.\n",
		"curriculums/one.yaml": "title: One\nunits:\n  - id: u1\n    title: Start\n    materials:\n" +
			"      - {title: Sheet, path: .materials/sheet.pdf}\n      - {title: Page, path: .materials/page.html}\n",
		".materials/sheet.pdf": "sheet",
		".materials/page.html": "page",
		".materials/other.pdf": "not in a curriculum",
		".notes.json":          "{}",
	})
	return dir, testHandler(t, root)
}

func downloadSite(h http.Handler, body string) (int, http.Header, []byte) {
	w := send(h, "POST", demoURL+"/share", func(r *http.Request) { r.Body = io.NopCloser(strings.NewReader(body)) })
	return w.Code, w.Header(), w.Body.Bytes()
}

func TestShare(t *testing.T) {
	dir, h := sharedGraph(t)
	got := get[shareDTO](t, h, demoURL+"/share")
	if got.FileName != "My demo-site.zip" || len(got.Errors) != 0 {
		t.Errorf("got %+v", got)
	}
	if want := []shareMaterialDTO{{Path: ".materials/sheet.pdf", Title: "Sheet", Size: 5}}; !reflect.DeepEqual(got.Materials, want) {
		t.Errorf("course files: %+v", got.Materials)
	}
	// Websites can't hold web pages, so the author has to know that this one is missing.
	if len(got.Warnings) != 1 || !strings.Contains(got.Warnings[0], "page.html") {
		t.Errorf("warnings: %q", got.Warnings)
	}

	writeFiles(t, dir, map[string]string{"items.yaml": "items: [{id: q1, guide_id: Missing, type: essay, prompt: Why}]\n"})
	got = get[shareDTO](t, h, demoURL+"/share")
	if len(got.Errors) == 0 || len(got.Materials) != 0 {
		t.Errorf("a broken graph: %+v", got)
	}
	if code, _, body := downloadSite(h, `{}`); code != http.StatusConflict {
		t.Errorf("downloaded a broken graph: %d %q", code, body)
	}
}

func TestDownloadSite(t *testing.T) {
	dir, h := sharedGraph(t)
	for name, tt := range map[string]struct {
		body              string
		material, noindex bool
	}{
		"nothing ticked":    {`{}`, false, true},
		"everything ticked": {`{"materials":[".materials/sheet.pdf"],"allow_search":true}`, true, false},
	} {
		t.Run(name, func(t *testing.T) {
			code, header, body := downloadSite(h, tt.body)
			if code != http.StatusOK || header.Get("Content-Type") != "application/zip" ||
				header.Get("Content-Disposition") != `attachment; filename="My demo-site.zip"` {
				t.Fatalf("got %d %v", code, header)
			}
			archive, err := zip.NewReader(bytes.NewReader(body), int64(len(body)))
			if err != nil {
				t.Fatal(err)
			}
			index, err := fs.ReadFile(archive, "index.html")
			if err != nil || bytes.Contains(index, []byte("noindex")) != tt.noindex {
				t.Errorf("page: %q, %v", index, err)
			}
			if _, err := fs.Stat(archive, "data/materials/sheet.pdf"); (err == nil) != tt.material {
				t.Errorf("course file: %v", err)
			}
			for _, f := range archive.File {
				if strings.Contains(f.Name, "notes") || strings.Contains(f.Name, "other.pdf") || strings.Contains(f.Name, "page.html") {
					t.Errorf("%s is in the ZIP", f.Name)
				}
			}
		})
	}

	// Only course files that a curriculum lists can be asked for.
	for _, path := range []string{".materials/other.pdf", ".notes.json", "../secret.pdf"} {
		if code, _, body := downloadSite(h, `{"materials":["`+path+`"]}`); code != http.StatusConflict {
			t.Errorf("%s: got %d %q", path, code, body)
		}
	}
	if err := os.Remove(filepath.Join(dir, ".materials", "sheet.pdf")); err != nil {
		t.Fatal(err)
	}
	if code, _, _ := downloadSite(h, `{"materials":[".materials/sheet.pdf"]}`); code != http.StatusConflict {
		t.Errorf("a course file that is gone: got %d", code)
	}
}

func TestDownloadSiteNeedsPage(t *testing.T) {
	_, h := sharedGraph(t)
	if w := send(h, "POST", demoURL+"/share", func(r *http.Request) { r.Header.Del("Cookie") }); w.Code != http.StatusUnauthorized {
		t.Errorf("without the cookie: got %d", w.Code)
	}
	if w := send(h, "POST", demoURL+"/share", func(r *http.Request) { r.Header.Set("Origin", "https://evil.example") }); w.Code != http.StatusForbidden {
		t.Errorf("from another site: got %d", w.Code)
	}
}

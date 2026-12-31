package bundle

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"reflect"
	"sort"
	"strings"
	"testing"
	"testing/fstest"
)

const viewerIndex = `<head>
  <meta name="robots" content="noindex, nofollow" />
  <script src="./assets/app.js"></script>
</head>`

func exportViewer() fstest.MapFS {
	return fstest.MapFS{
		"index.html":    {Data: []byte(viewerIndex)},
		"assets/app.js": {Data: []byte("viewer")},
		".keep":         {},
	}
}

func unzip(t *testing.T, data []byte) map[string]string {
	t.Helper()
	archive, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		t.Fatal(err)
	}
	files := make(map[string]string)
	for _, f := range archive.File {
		r, err := f.Open()
		if err != nil {
			t.Fatal(err)
		}
		content, err := io.ReadAll(r)
		if err != nil {
			t.Fatal(err)
		}
		if _, exists := files[f.Name]; exists {
			t.Errorf("%s is in the ZIP twice", f.Name)
		}
		files[f.Name] = string(content)
	}
	return files
}

func TestWriteZip(t *testing.T) {
	compiled, err := Compile(createSampleWorkspace(t), CompileOptions{})
	if err != nil {
		t.Fatal(err)
	}
	var first, second bytes.Buffer
	for _, out := range []*bytes.Buffer{&first, &second} {
		if err := compiled.WriteZip(out, SiteOptions{Viewer: exportViewer()}); err != nil {
			t.Fatal(err)
		}
	}
	if !bytes.Equal(first.Bytes(), second.Bytes()) {
		t.Error("the same graph gave two different ZIPs")
	}

	files := unzip(t, first.Bytes())
	want := []string{".nojekyll", "assets/app.js", "index.html"}
	for name, f := range compiled.Files {
		want = append(want, "data/"+name)
		if files["data/"+name] != string(f.Data) {
			t.Errorf("data/%s has the wrong content", name)
		}
	}
	got := make([]string, 0, len(files))
	for name := range files {
		got = append(got, name)
	}
	sort.Strings(got)
	sort.Strings(want)
	if !reflect.DeepEqual(got, want) {
		t.Errorf("files = %v, want %v", got, want)
	}

	// The folder that qst-web writes has the same files.
	viewerDir, siteDir := t.TempDir(), filepath.Join(t.TempDir(), "site")
	if err := os.CopyFS(viewerDir, exportViewer()); err != nil {
		t.Fatal(err)
	}
	if err := compiled.WriteToDir(siteDir, WriteOptions{Standalone: true, ViewerDir: viewerDir}); err != nil {
		t.Fatal(err)
	}
	for name, content := range files {
		data, err := os.ReadFile(filepath.Join(siteDir, filepath.FromSlash(name)))
		if err != nil || string(data) != content {
			t.Errorf("%s differs between the folder and the ZIP: %v", name, err)
		}
	}
}

func TestSearchEngines(t *testing.T) {
	compiled, err := Compile(createSampleWorkspace(t), CompileOptions{})
	if err != nil {
		t.Fatal(err)
	}
	for _, allow := range []bool{false, true} {
		var out bytes.Buffer
		if err := compiled.WriteZip(&out, SiteOptions{Viewer: exportViewer(), AllowSearch: allow}); err != nil {
			t.Fatal(err)
		}
		index := unzip(t, out.Bytes())["index.html"]
		if hidden := strings.Contains(index, "noindex"); hidden == allow {
			t.Errorf("AllowSearch %v: hidden = %v", allow, hidden)
		}
		if !strings.Contains(index, `src="./assets/app.js"`) {
			t.Errorf("AllowSearch %v damaged the page: %s", allow, index)
		}
	}

	page, err := os.ReadFile(filepath.Join("..", "..", "apps", "web-viewer", "index.html"))
	if err != nil {
		t.Fatal(err)
	}
	if !noIndexRe.Match(page) {
		t.Error("apps/web-viewer/index.html no longer has the robots tag that exports rely on")
	}
}

func TestExportRefusesOtherViewers(t *testing.T) {
	compiled, err := Compile(createSampleWorkspace(t), CompileOptions{})
	if err != nil {
		t.Fatal(err)
	}
	for problem, index := range map[string]string{
		"top of a domain": strings.Replace(viewerIndex, "./assets", "/assets", 1),
		"robots tag":      "<head></head>",
	} {
		viewer := fstest.MapFS{"index.html": {Data: []byte(index)}}
		err := compiled.WriteZip(io.Discard, SiteOptions{Viewer: viewer})
		if err == nil || !strings.Contains(err.Error(), problem) {
			t.Errorf("error = %v, want one about the %s", err, problem)
		}
	}
	if err := compiled.WriteZip(io.Discard, SiteOptions{Viewer: fstest.MapFS{}}); err == nil {
		t.Error("accepted a viewer without a page")
	}

	// A wrong viewer must not cost the user the folder that is already there.
	siteDir := t.TempDir()
	writeFile(t, filepath.Join(siteDir, "keep.txt"), "mine")
	if err := compiled.WriteToDir(siteDir, WriteOptions{Standalone: true, ViewerDir: t.TempDir(), Clean: true}); err == nil {
		t.Error("accepted a folder without a viewer")
	}
	if _, err := os.Stat(filepath.Join(siteDir, "keep.txt")); err != nil {
		t.Errorf("a refused export deleted files: %v", err)
	}
}

func TestIncludeMaterial(t *testing.T) {
	ws := t.TempDir()
	writeFile(t, filepath.Join(ws, "manifest.yaml"), "title: T\nscopes: [concept]\n")
	writeFile(t, filepath.Join(ws, "guides", "A.md"), "---\nscope: concept\n---\n# A\n\n![Figure](../.materials/figure.png)\n")
	writeFile(t, filepath.Join(ws, ".materials", "book.pdf"), "a whole book")
	writeFile(t, filepath.Join(ws, ".materials", ".week 1", "sheet.pdf"), "sheet")
	writeFile(t, filepath.Join(ws, ".materials", "figure.png"), "figure")
	writeFile(t, filepath.Join(ws, "curriculums", "plan.yaml"), `id: plan
title: Plan
units:
  - id: u1
    title: One
    materials:
      - {title: Book, path: .materials/book.pdf}
      - {title: Sheet, path: .materials/.week 1/sheet.pdf}
      - {title: Lost, path: .materials/lost.pdf}
  - id: u2
    title: Two
    materials:
      - {title: Book again, path: ./.materials/book.pdf}
`)
	listed := []Material{
		{Path: ".materials/book.pdf", Title: "Book", Size: 12},
		{Path: ".materials/.week 1/sheet.pdf", Title: "Sheet", Size: 5},
	}

	for name, test := range map[string]struct {
		include func(string) bool
		want    []string
	}{
		"all by default": {nil, []string{"materials/_.week 1/sheet.pdf", "materials/book.pdf"}},
		"none":           {func(string) bool { return false }, nil},
		"one":            {func(path string) bool { return path == ".materials/.week 1/sheet.pdf" }, []string{"materials/_.week 1/sheet.pdf"}},
	} {
		t.Run(name, func(t *testing.T) {
			compiled, err := Compile(ws, CompileOptions{IncludeMaterial: test.include})
			if err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(compiled.Materials, listed) {
				t.Errorf("materials = %+v, want %+v", compiled.Materials, listed)
			}
			var got []string
			for _, f := range compiled.SortedFiles() {
				if strings.Contains("/"+f.Path, "/.") {
					t.Errorf("some hosts won't serve %s", f.Path)
				}
				if strings.HasPrefix(f.Path, "materials/") {
					got = append(got, f.Path)
				} else if strings.Contains(string(f.Data), "a whole book") {
					t.Errorf("%s holds a file that belongs in materials/", f.Path)
				}
			}
			if !reflect.DeepEqual(got, test.want) {
				t.Errorf("included %v, want %v", got, test.want)
			}
			if _, ok := compiled.Files["media/_.materials/figure.png"]; !ok {
				t.Error("an image in a guide was left out")
			}

			var plan bundleCurriculumDetail
			if err := json.Unmarshal(compiled.Files["curriculums/plan.json"].Data, &plan); err != nil {
				t.Fatal(err)
			}
			for _, unit := range plan.Units {
				for _, m := range unit.Materials {
					if _, included := compiled.Files[m.DataPath]; m.Exists != included {
						t.Errorf("%s: exists = %v, but included = %v", m.Title, m.Exists, included)
					}
				}
			}
		})
	}
}

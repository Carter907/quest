package main

import (
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
)

func testViewer() fstest.MapFS {
	return fstest.MapFS{
		"index.html":    {Data: []byte(`<meta name="robots" content="noindex, nofollow" /><script src="./assets/app.js"></script>`)},
		"assets/app.js": {Data: []byte("viewer")},
	}
}

func writeFiles(t *testing.T, dir string, files map[string]string) {
	t.Helper()
	for name, content := range files {
		file := filepath.Join(dir, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(file, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
}

func demoGraph(t *testing.T) string {
	t.Helper()
	dir := filepath.Join(t.TempDir(), "demo")
	writeFiles(t, dir, map[string]string{
		"manifest.yaml":       "title: Demo\nscopes: [concept]\n",
		"Loops.md":            "---\nscope: concept\n---\n# Loops\n\n![Figure](lost.png)\n",
		"items.yaml":          "items: [{id: q1, guide_id: Loops, type: essay, prompt: Why}]\n",
		".materials/book.pdf": "a whole book",
		".materials/week.pdf": "one week",
		"curriculums/plan.yaml": `id: plan
title: Plan
units:
  - id: u1
    title: One
    materials:
      - {title: Book, path: .materials/book.pdf}
      - {title: Week, path: .materials/week.pdf}
`,
	})
	return dir
}

func exists(t *testing.T, parts ...string) bool {
	t.Helper()
	_, err := os.Stat(filepath.Join(parts...))
	if err != nil && !os.IsNotExist(err) {
		t.Fatal(err)
	}
	return err == nil
}

func TestBuild(t *testing.T) {
	dir := demoGraph(t)
	site := filepath.Join(dir, "public") // the engine ignores this folder in a graph
	for _, tt := range []struct {
		opts       buildOptions
		has, lacks string // course files
	}{
		{buildOptions{out: site}, "", "book.pdf week.pdf"},
		{buildOptions{out: site, include: []string{".materials/week.pdf"}, allowSearch: true}, "week.pdf", "book.pdf"},
		{buildOptions{out: site}, "", "book.pdf week.pdf"},
	} {
		var printed strings.Builder
		if err := build(&printed, dir, testViewer(), tt.opts); err != nil {
			t.Fatal(err)
		}
		for _, name := range strings.Fields(tt.has) {
			if !exists(t, site, "data", "materials", name) || strings.Contains(printed.String(), ".materials/"+name+" (") {
				t.Errorf("%+v left out %s: %s", tt.opts, name, &printed)
			}
		}
		for _, name := range strings.Fields(tt.lacks) {
			if exists(t, site, "data", "materials", name) || !strings.Contains(printed.String(), "  .materials/"+name+" (") {
				t.Errorf("%+v included %s, or didn't say that it's left out: %s", tt.opts, name, &printed)
			}
		}
		index, err := os.ReadFile(filepath.Join(site, "index.html"))
		if err != nil || strings.Contains(string(index), "noindex") == tt.opts.allowSearch {
			t.Errorf("%+v made the page %q, %v", tt.opts, index, err)
		}
		// One warning comes from checking the graph and the other from making the website.
		for _, want := range []string{"warning: items.yaml: question \"q1\"", "warning: guide \"Loops\": image \"lost.png\" doesn't exist", "Built the website in " + site} {
			if !strings.Contains(printed.String(), want) {
				t.Errorf("printed no %q: %s", want, &printed)
			}
		}
	}
}

func TestBuildRefuses(t *testing.T) {
	broken := "items: [{id: q1, guide_id: Gone, type: essay, prompt: Why}]\n"
	for name, tt := range map[string]struct {
		change map[string]string
		viewer fs.FS
		out    string // in the folder that holds the graph's folder
		opts   buildOptions
		want   string
	}{
		"errors":              {change: map[string]string{"items.yaml": broken}, out: "site", want: "the graph has errors"},
		"unknown course file": {out: "site", opts: buildOptions{include: []string{".materials/gone.pdf"}}, want: "no curriculum lists"},
		"no viewer":           {viewer: fstest.MapFS{".keep": {}}, out: "site", want: "built without its web viewer"},
		"graph's folder":      {out: "demo", want: "holds the graph"},
		"folder above it":     {out: ".", want: "holds the graph"},
	} {
		t.Run(name, func(t *testing.T) {
			dir := demoGraph(t)
			writeFiles(t, dir, tt.change)
			if tt.viewer == nil {
				tt.viewer = testViewer()
			}
			parent := filepath.Dir(dir)
			tt.opts.out = filepath.Join(parent, tt.out)
			var printed strings.Builder
			err := build(&printed, dir, tt.viewer, tt.opts)
			if err == nil || !strings.Contains(err.Error(), tt.want) {
				t.Errorf("error = %v, want %q", err, tt.want)
			}
			if exists(t, parent, "site") || exists(t, parent, "index.html") || exists(t, dir, "index.html") {
				t.Error("wrote part of the website")
			}
			if name == "errors" && !strings.Contains(printed.String(), "error: items.yaml: question \"q1\": guide \"Gone\" doesn't exist\n") {
				t.Errorf("didn't print the error: %s", &printed)
			}
		})
	}
}

// TestBuildCommand checks the flags, on either side of the folder, and the default folders.
func TestBuildCommand(t *testing.T) {
	dir := demoGraph(t)
	for _, tt := range []struct {
		args []string
		site string
	}{
		{nil, "public"},
		{[]string{"--out", "one", ".", "--include", "./.materials/book.pdf", "--allow-search", "--include", ".materials/week.pdf"}, "one"},
	} {
		cmd := questCommand(t, append([]string{"build"}, tt.args...)...)
		cmd.Dir = dir
		out, err := cmd.CombinedOutput()
		if strings.Contains(string(out), "built without its web viewer") {
			t.Skip("needs the web viewer")
		}
		if err != nil || !exists(t, dir, tt.site, "index.html") {
			t.Fatalf("quest build %v: %v, %s", tt.args, err, out)
		}
		included := exists(t, dir, tt.site, "data", "materials", "book.pdf") && exists(t, dir, tt.site, "data", "materials", "week.pdf")
		if included != (len(tt.args) > 0) {
			t.Errorf("quest build %v: course files included = %v", tt.args, included)
		}
	}
}

// testLibrary makes a library with the graphs calculus and demo, which lists two course files.
func testLibrary(t *testing.T) string {
	t.Helper()
	library := filepath.Dir(demoGraph(t))
	writeFiles(t, library, map[string]string{
		"README.md":              "# Graphs",
		"calculus/manifest.yaml": "title: Calculus\nscopes: [concept]\n",
		"calculus/Limits.md":     "---\nscope: concept\n---\n# Limits\n",
	})
	return library
}

func libraryViewer() fstest.MapFS {
	viewer := testViewer()
	viewer["index.html"].Data = append([]byte("<html>"), viewer["index.html"].Data...)
	return viewer
}

func TestBuildLibrary(t *testing.T) {
	library := testLibrary(t)
	site := filepath.Join(t.TempDir(), "site")
	for _, allowSearch := range []bool{false, true} {
		var printed strings.Builder
		if err := buildLibrary(&printed, library, libraryViewer(), buildOptions{out: site, allowSearch: allowSearch}); err != nil {
			t.Fatal(err)
		}
		for _, name := range []string{"graphs.json", "_viewer/assets/app.js", "calculus/index.html", "demo/data/manifest.json"} {
			if !exists(t, site, filepath.FromSlash(name)) {
				t.Errorf("%s is missing", name)
			}
		}
		if exists(t, site, "index.html") || exists(t, site, "demo", "data", "materials") {
			t.Error("made a home page or included course files")
		}
		index, err := os.ReadFile(filepath.Join(site, "demo", "index.html"))
		if err != nil || strings.Contains(string(index), "noindex") == allowSearch {
			t.Errorf("allowSearch = %v made the page %q, %v", allowSearch, index, err)
		}
		for _, want := range []string{"warning: demo: guide \"Loops\": image \"lost.png\" doesn't exist\n", "0 errors, ", "Built the website in " + site, "  calculus/\n  demo/\n"} {
			if !strings.Contains(printed.String(), want) {
				t.Errorf("printed no %q: %s", want, &printed)
			}
		}
	}

	// A graph with errors leaves the website as it was.
	writeFiles(t, library, map[string]string{
		"calculus/Limits.md": "---\nscope: concept\n---\n# Changed\n",
		"demo/items.yaml":    "items: [{id: q1, guide_id: Gone, type: essay, prompt: Why}]\n",
	})
	guide := filepath.Join(site, "calculus", "data", "guides", "limits.json")
	before, err := os.ReadFile(guide)
	if err != nil {
		t.Fatal(err)
	}
	err = buildLibrary(io.Discard, library, libraryViewer(), buildOptions{out: site})
	if err == nil || !strings.Contains(err.Error(), "demo: items.yaml: question \"q1\"") {
		t.Errorf("error = %v, want one that names the graph", err)
	}
	if after, err := os.ReadFile(guide); err != nil || string(after) != string(before) {
		t.Errorf("changed the website: %s, %v", after, err)
	}
}

func TestBuildEmptyLibrary(t *testing.T) {
	site := filepath.Join(t.TempDir(), "site")
	var printed strings.Builder
	if err := buildLibrary(&printed, t.TempDir(), libraryViewer(), buildOptions{out: site}); err != nil {
		t.Fatal(err)
	}
	if !exists(t, site, "graphs.json") || !strings.Contains(printed.String(), "the library has no graphs") {
		t.Errorf("made no list, or didn't say that it's empty: %s", &printed)
	}
}

// TestBuildLibraryCommand checks the flags, on either side of the folder, and the default folders.
func TestBuildLibraryCommand(t *testing.T) {
	library := testLibrary(t)
	parent := t.TempDir()
	for _, tt := range []struct {
		dir  string // where it runs
		args []string
		site string // in parent
		want string // the error, if it fails
	}{
		{dir: parent, args: []string{"--library", library, "--out", "one"}, site: "one"},
		{dir: parent, args: []string{library, "--library"}, site: "public"},
		{dir: library, args: []string{"--library", "--out", filepath.Join(parent, "two")}, site: "two"},
		{dir: library, args: []string{"--library"}, want: "public is in the library"},
		{dir: parent, args: []string{"--library", library, "--include", ".materials/book.pdf"}, want: "--include doesn't work with --library"},
		{dir: parent, args: []string{"--library", library, "other"}, want: "quest build --library needs one library folder"},
		{dir: parent, args: []string{"--library", filepath.Join(library, "demo")}, want: "is a graph, not a folder of graphs"},
	} {
		cmd := questCommand(t, append([]string{"build"}, tt.args...)...)
		cmd.Dir = tt.dir
		out, err := cmd.CombinedOutput()
		if strings.Contains(string(out), "built without its web viewer") {
			t.Skip("needs the web viewer")
		}
		if tt.want != "" {
			if err == nil || !strings.Contains(string(out), tt.want) {
				t.Errorf("quest build %v: %v, %s, want %q", tt.args, err, out, tt.want)
			}
		} else if err != nil || !exists(t, parent, tt.site, "graphs.json") {
			t.Errorf("quest build %v: %v, %s", tt.args, err, out)
		}
	}
	if exists(t, library, "public") {
		t.Error("made a website in the library")
	}
}

func TestFormatSize(t *testing.T) {
	for size, want := range map[int64]string{0: "0 B", 999: "999 B", 1000: "1.0 kB", 9949: "9.9 kB", 9950: "10 kB", 999_600: "1.0 MB", 5_000_000_000_000: "5000 GB"} {
		if got := formatSize(size); got != want {
			t.Errorf("formatSize(%d) = %q, want %q", size, got, want)
		}
	}
}

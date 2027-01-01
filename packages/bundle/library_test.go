package bundle

import (
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"
	"testing/fstest"
)

const smallGuide = "---\nscope: definition\n---\n# Guide\n"

func libraryViewer() fstest.MapFS {
	viewer := exportViewer()
	viewer["index.html"] = &fstest.MapFile{Data: []byte("<!DOCTYPE html>\n<html lang=\"en\">\n" + viewerIndex + "\n</html>")}
	viewer["assets/mathlive/fonts/math.woff2"] = &fstest.MapFile{Data: []byte("font")}
	return viewer
}

func writeGraph(t *testing.T, dir, title string) {
	t.Helper()
	writeFile(t, filepath.Join(dir, "manifest.yaml"), "title: "+title+"\nscopes: [definition]\n")
	writeFile(t, filepath.Join(dir, "Guide.md"), smallGuide)
}

// createLibrary makes a library with the graphs calculus and linear-algebra, and things that aren't graphs.
func createLibrary(t *testing.T) string {
	t.Helper()
	root := filepath.Join(t.TempDir(), "graphs")
	writeGraph(t, filepath.Join(root, "linear-algebra"), "Linear Algebra")

	calculus := filepath.Join(root, "calculus")
	writeFile(t, filepath.Join(calculus, "manifest.yaml"), `format: 4
title: Calculus <I>
description: Limits first
subjects: [Mathematics]
authors: [Ada Park, Ben Ruiz]
license: CC-BY-4.0
scopes: [definition]
`)
	writeFile(t, filepath.Join(calculus, "Limits.md"), "---\nscope: definition\n---\n# Limits\n\n![Figure](figure.png)\n")
	writeFile(t, filepath.Join(calculus, "Series.md"), smallGuide)
	writeFile(t, filepath.Join(calculus, "figure.png"), "figure")
	writeFile(t, filepath.Join(calculus, "items.yaml"), `items:
  - {id: q1, guide_id: Limits, type: essay, prompt: Why, solution: Because}
  - {id: q2, guide_id: Limits, type: essay, prompt: How, solution: So}
  - {id: q3, guide_id: Series, type: essay, prompt: When, solution: Now}
`)
	writeFile(t, filepath.Join(calculus, ".materials", "book.pdf"), "a whole book")
	writeFile(t, filepath.Join(calculus, "curriculums", "plan.yaml"), `id: plan
title: Plan
units:
  - id: u1
    title: One
    materials:
      - {title: Book, path: .materials/book.pdf}
      - {title: Lost, path: .materials/lost.pdf}
`)

	writeFile(t, filepath.Join(root, "README.md"), "# Graphs")
	writeFile(t, filepath.Join(root, ".github", "checks.yml"), "checks")
	writeFile(t, filepath.Join(root, "node_modules", "pkg", "index.js"), "package")
	return root
}

func buildLibrary(library, site string, opts SiteOptions) error {
	compiled, err := CompileLibrary(library)
	if err != nil {
		return err
	}
	return compiled.UpdateFolder(site, opts)
}

func TestLibrarySite(t *testing.T) {
	library := createLibrary(t)
	site := filepath.Join(t.TempDir(), "new", "site")
	compiled, err := CompileLibrary(library)
	if err != nil {
		t.Fatal(err)
	}
	if err := compiled.UpdateFolder(site, SiteOptions{Viewer: libraryViewer()}); err != nil {
		t.Fatal(err)
	}

	got := filesIn(t, site)
	want := []string{
		".nojekyll",
		siteRecordName,
		"graphs.json",
		"_viewer/assets/app.js",
		"_viewer/assets/mathlive/fonts/math.woff2",
		"calculus/index.html",
		"calculus/data/manifest.json",
		"calculus/data/items.json",
		"calculus/data/guides/limits.json",
		"calculus/data/guides/series.json",
		"calculus/data/curriculums/plan.json",
		"calculus/data/media/figure.png",
		"linear-algebra/index.html",
		"linear-algebra/data/manifest.json",
		"linear-algebra/data/items.json",
		"linear-algebra/data/guides/guide.json",
	}
	for _, name := range want {
		if _, ok := got[name]; !ok {
			t.Errorf("%s is missing", name)
		}
	}
	for name := range got {
		if !strings.HasSuffix(name, "/") && !slices.Contains(want, name) {
			t.Errorf("made %s", name)
		}
		if name != siteRecordName && !strings.HasSuffix(name, "/") && !strings.Contains(got[siteRecordName], `"`+name+`"`) {
			t.Errorf("the record doesn't list %s", name)
		}
	}

	page := `<!DOCTYPE html>
<html data-plain-html lang="en">
<head>
  <meta name="robots" content="noindex, nofollow" />
  <script src="../_viewer/assets/app.js"></script>
</head>
</html>`
	for _, name := range []string{"calculus", "linear-algebra"} {
		if got[name+"/index.html"] != page {
			t.Errorf("the page of %s = %s", name, got[name+"/index.html"])
		}
	}

	if list := `{
  "schema_version": 1,
  "graphs": [
    {
      "folder": "calculus",
      "title": "Calculus \u003cI\u003e",
      "description": "Limits first",
      "subjects": [
        "Mathematics"
      ],
      "authors": [
        "Ada Park",
        "Ben Ruiz"
      ],
      "license": {
        "name": "CC BY 4.0",
        "url": "https://creativecommons.org/licenses/by/4.0/"
      },
      "guide_count": 2,
      "question_count": 3
    },
    {
      "folder": "linear-algebra",
      "title": "Linear Algebra",
      "description": "",
      "subjects": [],
      "authors": [],
      "guide_count": 1,
      "question_count": 0
    }
  ]
}
`; got["graphs.json"] != list {
		t.Errorf("graphs.json = %s", got["graphs.json"])
	}

	// A missing course file is only a warning, and appears once.
	warnings := strings.Join(compiled.Graphs[0].Warnings, "\n")
	if strings.Count(warnings, "lost.pdf") != 1 || strings.Contains(warnings, "book.pdf") {
		t.Errorf("warnings = %s", warnings)
	}
	if strings.Contains(got["calculus/data/curriculums/plan.json"], `"exists": true`) {
		t.Error("the curriculum links to a course file that was left out")
	}

	if err := compiled.UpdateFolder(site, SiteOptions{Viewer: libraryViewer(), AllowSearch: true}); err != nil {
		t.Fatal(err)
	}
	for name, data := range filesIn(t, site) {
		if strings.Contains(data, "noindex") {
			t.Errorf("%s still hides from search engines", name)
		}
	}
}

func TestEmptyLibrary(t *testing.T) {
	site := t.TempDir()
	if err := buildLibrary(t.TempDir(), site, SiteOptions{Viewer: libraryViewer()}); err != nil {
		t.Fatal(err)
	}
	if list := filesIn(t, site)["graphs.json"]; !strings.Contains(list, `"graphs": []`) {
		t.Errorf("graphs.json = %s", list)
	}
}

// TestLibraryKeepsSiteOnErrors checks that one broken graph, or a wrong viewer, leaves the whole site as it was.
func TestLibraryKeepsSiteOnErrors(t *testing.T) {
	library := createLibrary(t)
	site := t.TempDir()
	opts := SiteOptions{Viewer: libraryViewer()}
	if err := buildLibrary(library, site, opts); err != nil {
		t.Fatal(err)
	}
	before := filesIn(t, site)

	// The other graph changes too, but that mustn't reach the site either.
	writeFile(t, filepath.Join(library, "calculus", "Limits.md"), smallGuide)
	items := filepath.Join(library, "linear-algebra", "items.yaml")
	writeFile(t, items, "items: [{id: q1, guide_id: Gone, type: essay, prompt: Why}]\n")
	err := buildLibrary(library, site, opts)
	if err == nil || !strings.Contains(err.Error(), `linear-algebra: items.yaml: question "q1": guide "Gone" doesn't exist`) {
		t.Errorf("error = %v, want one that names the graph", err)
	}
	if after := filesIn(t, site); !reflect.DeepEqual(after, before) {
		t.Errorf("a broken graph changed the site: %v", after)
	}

	if err := os.Remove(items); err != nil {
		t.Fatal(err)
	}
	// exportViewer's page has no <html> tag, so it can't ask for HTML to be shown as text.
	for name, viewer := range map[string]fstest.MapFS{"no page": {}, "no html tag": exportViewer()} {
		if err := buildLibrary(library, site, SiteOptions{Viewer: viewer}); err == nil {
			t.Errorf("accepted a viewer with %s", name)
		}
	}
	if after := filesIn(t, site); !reflect.DeepEqual(after, before) {
		t.Errorf("a wrong viewer changed the site: %v", after)
	}

	page, err := os.ReadFile(filepath.Join("..", "..", "apps", "web-viewer", "index.html"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(page), "<html") {
		t.Error("apps/web-viewer/index.html no longer has the <html> tag that library sites rely on")
	}
}

func TestLibraryRemovesGraph(t *testing.T) {
	library := createLibrary(t)
	writeGraph(t, filepath.Join(library, "topology"), "Topology")
	site := t.TempDir()
	opts := SiteOptions{Viewer: libraryViewer()}
	if err := buildLibrary(library, site, opts); err != nil {
		t.Fatal(err)
	}
	mine := map[string]string{"CNAME": "example.org", "calculus/mine.txt": "mine", "_viewer/mine.txt": "mine"}
	for name, content := range mine {
		writeFile(t, filepath.Join(site, filepath.FromSlash(name)), content)
	}
	before := filesIn(t, site)

	for _, name := range []string{"calculus", "topology"} {
		if err := os.RemoveAll(filepath.Join(library, name)); err != nil {
			t.Fatal(err)
		}
	}
	if err := buildLibrary(library, site, opts); err != nil {
		t.Fatal(err)
	}
	after := filesIn(t, site)
	for name, content := range mine {
		if after[name] != content {
			t.Errorf("%s = %q, want %q", name, after[name], content)
		}
	}
	for name := range after {
		if strings.HasPrefix(name, "topology/") || strings.HasPrefix(name, "calculus/") && name != "calculus/" && name != "calculus/mine.txt" {
			t.Errorf("%s is still there", name)
		}
	}
	for name := range before {
		if _, ok := after[name]; !ok && !strings.HasPrefix(name, "topology/") && !strings.HasPrefix(name, "calculus/") {
			t.Errorf("removed %s", name)
		}
	}
	for _, file := range []string{"graphs.json", siteRecordName} {
		if strings.Contains(after[file], "calculus") || strings.Contains(after[file], "topology") || strings.Contains(after[file], "mine.txt") {
			t.Errorf("%s = %s", file, after[file])
		}
	}

	// A file that quest didn't make is never replaced.
	writeGraph(t, filepath.Join(library, "sets"), "Sets")
	writeFile(t, filepath.Join(site, "sets", "index.html"), "mine")
	before = filesIn(t, site)
	if err := buildLibrary(library, site, opts); err == nil || !strings.Contains(err.Error(), "is in the way") {
		t.Errorf("error = %v", err)
	}
	if after := filesIn(t, site); !reflect.DeepEqual(after, before) {
		t.Errorf("a refused update changed the site: %v", after)
	}
}

func TestLibraryFolderNames(t *testing.T) {
	library := t.TempDir()
	for _, name := range []string{"a", "calculus-2", "3d-printing", "linear-algebra"} {
		writeGraph(t, filepath.Join(library, name), "Fine")
	}
	if _, err := CompileLibrary(library); err != nil {
		t.Fatal(err)
	}

	for _, name := range []string{"Calculus", "linear algebra", "linear_algebra", "linear--algebra", "-algebra", "algebra-", "_viewer", "graphs.json", "géométrie"} {
		library := t.TempDir()
		writeGraph(t, filepath.Join(library, name), "Refused")
		if _, err := CompileLibrary(library); err == nil || !strings.Contains(err.Error(), name+": can't be an address") {
			t.Errorf("%s: error = %v", name, err)
		}
	}
}

func TestLibraryRefusesOtherFolders(t *testing.T) {
	library := createLibrary(t)
	writeFile(t, filepath.Join(library, "drafts", "notes.txt"), "mine")
	writeGraph(t, filepath.Join(library, "maps", "postgis"), "One folder down")
	_, err := CompileLibrary(library)
	for _, name := range []string{"drafts", "maps"} {
		if err == nil || !strings.Contains(err.Error(), name+": isn't a graph") {
			t.Errorf("error = %v, want one about %s", err, name)
		}
	}

	if _, err := CompileLibrary(filepath.Join(library, "calculus")); err == nil || !strings.Contains(err.Error(), "is a graph, not a folder of graphs") {
		t.Errorf("error = %v", err)
	}
	if _, err := CompileLibrary(filepath.Join(library, "missing")); err == nil {
		t.Error("opened a library that doesn't exist")
	}
}

func TestLibraryLinks(t *testing.T) {
	outside := t.TempDir()
	writeGraph(t, filepath.Join(outside, "graph"), "Outside")
	writeFile(t, filepath.Join(outside, "secret.yaml"), "items: hunter2\n")
	writeFile(t, filepath.Join(outside, "secret.png"), "hunter2")

	for link, target := range map[string]string{
		"linked":                            "graph",
		"linear-algebra/Secret.md":          "secret.yaml",
		"linear-algebra/items.yaml":         "secret.yaml",
		"linear-algebra/quest.yaml":         "secret.yaml",
		"linear-algebra/quizzes/deep/q.yml": "secret.yaml",
		"linear-algebra/images/figure.png":  "secret.png",
		"linear-algebra/images":             "graph",
	} {
		t.Run(link, func(t *testing.T) {
			library := createLibrary(t)
			symlink(t, filepath.Join(outside, target), filepath.Join(library, filepath.FromSlash(link)))
			_, err := CompileLibrary(library)
			if err == nil || !strings.Contains(err.Error(), "leads outside the library") {
				t.Fatalf("error = %v", err)
			}
			folder, file, _ := strings.Cut(link, "/")
			if !strings.Contains(err.Error(), folder+": "+file) || strings.Contains(err.Error(), "hunter2") {
				t.Errorf("error = %v, want one that names the link and shows nothing from it", err)
			}
		})
	}

	// A folder can't disappear from the site because its link broke.
	library := createLibrary(t)
	symlink(t, filepath.Join(outside, "gone"), filepath.Join(library, "broken"))
	if _, err := CompileLibrary(library); err == nil || !strings.Contains(err.Error(), "broken: ") {
		t.Errorf("error = %v", err)
	}

	// Links that stay in the graph work, also when the library itself is opened through a link.
	library = createLibrary(t)
	symlink(t, "Limits.md", filepath.Join(library, "calculus", "Alias.md"))
	opened := filepath.Join(t.TempDir(), "opened")
	symlink(t, library, opened)
	compiled, err := CompileLibrary(opened)
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := compiled.Graphs[0].Bundle.Files["guides/alias.json"]; !ok {
		t.Error("left out a guide that links to another")
	}
}

func TestLibraryRefusesOutputFolder(t *testing.T) {
	library := createLibrary(t)
	link := filepath.Join(t.TempDir(), "link")
	symlink(t, library, link)
	compiled, err := CompileLibrary(library)
	if err != nil {
		t.Fatal(err)
	}
	before := filesIn(t, library)
	for out, want := range map[string]string{
		library:                               "is in the library",
		filepath.Join(library, "public"):      "is in the library",
		filepath.Join(library, "new", "site"): "is in the library",
		filepath.Join(library, ".site"):       "is in the library",
		filepath.Join(library, "calculus"):    "is in the library",
		filepath.Join(link, "public"):         "is in the library",
		filepath.Dir(library):                 "holds the library",
	} {
		err := compiled.UpdateFolder(out, SiteOptions{Viewer: libraryViewer()})
		if err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%s: error = %v, want %q", out, err, want)
		}
	}

	// The default folder of quest build, when it runs in the library.
	t.Chdir(library)
	if err := compiled.UpdateFolder("public", SiteOptions{Viewer: libraryViewer()}); err == nil {
		t.Error("built in the library")
	}
	if after := filesIn(t, library); !reflect.DeepEqual(after, before) {
		t.Errorf("a refused build changed the library: %v", after)
	}

	// A folder beside the library is fine, even if its name starts the same way.
	if err := compiled.UpdateFolder(library+"-site", SiteOptions{Viewer: libraryViewer()}); err != nil {
		t.Error(err)
	}
}

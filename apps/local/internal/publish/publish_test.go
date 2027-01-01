package publish

import (
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/Carter907/qst/engine/workspace"
)

const (
	png     = "\x89PNG\r\n\x1a\n rest of the picture"
	svgOpen = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">`
)

// goodGraph returns the files of a graph that has nothing to report.
func goodGraph() map[string]string {
	guide := func(more, body string) string {
		return "---\nscope: concept\n" + more + "---\n# Guide\n\n" + body + "\n"
	}
	return map[string]string{
		"manifest.yaml": "format: 2\ntitle: Demo\nscopes: [concept]\nauthors: [Ada]\nlicense: CC-BY-4.0\n",
		"items.yaml":    "items: [{id: q1, guide_id: a, type: essay, prompt: Why, solution: Because}]\n",
		"a.md":          guide("", "![A plot](images/plot.png) ![A shape](images/shape.svg)"),
		"b.md":          guide("prerequisites: [a]\n", "See [a website](https://example.com)."),
		"c.md":          guide("prerequisites: [a]\n", "Write `![alt](https://example.com/a.png)` or `<img>`."),
		"d.md":          guide("prerequisites: [a]\n", "```\n![alt](https://example.com/a.png)\n<img src=x>\n```"),
		"more/e.md":     guide("prerequisites: [a]\n", "Text"),
		"curriculums/plan.yaml": "id: plan\ntitle: Plan\nunits:\n- id: one\n  title: One\n  guides: [a]\n" +
			"  readings: [{id: paper, title: Paper, url: https://example.com/paper}, {id: book, title: Book}]\n  materials: []\n",
		"images/plot.png": png,
		"images/shape.svg": `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">` +
			svgOpen + `<style>.a { fill: url(#fade) }</style><linearGradient id="fade"/><path class="a" d="M0 0"/>` +
			`<use xlink:href="#fade"/><image href="data:image/png;base64,AAAA"/><text>on script</text></svg>`,
	}
}

// writeGraph saves files in a folder whose name can be an address, and returns it.
func writeGraph(t *testing.T, files map[string]string) string {
	t.Helper()
	dir := filepath.Join(t.TempDir(), "demo-graph")
	for name, content := range files {
		path := filepath.Join(dir, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

// problems runs the check and returns its issues, like "error: message".
func problems(t *testing.T, dir string) []string {
	t.Helper()
	res, err := Check(dir)
	if err != nil {
		t.Fatal(err)
	}
	var lines []string
	failed := 0
	for _, issue := range res.Issues {
		lines = append(lines, issue.Severity+": "+issue.Message)
		if issue.Severity == "error" {
			failed++
		}
	}
	if res.ErrorCount != failed || res.Valid != (failed == 0) {
		t.Errorf("counted %d errors, valid %v, in %q", res.ErrorCount, res.Valid, lines)
	}
	return lines
}

// expect checks that there is one issue for each of want, and that it starts the same way.
func expect(t *testing.T, got []string, want ...string) {
	t.Helper()
	left := slices.Clone(got)
	for _, prefix := range want {
		i := slices.IndexFunc(left, func(line string) bool { return strings.HasPrefix(line, prefix) })
		if i < 0 {
			t.Errorf("no issue starts with %q", prefix)
			continue
		}
		left = slices.Delete(left, i, i+1)
	}
	if len(left) > 0 {
		t.Errorf("unexpected issues: %q", left)
	}
	if t.Failed() {
		t.Logf("got %q", got)
	}
}

func TestGoodGraph(t *testing.T) {
	dir := writeGraph(t, goodGraph())
	expect(t, problems(t, dir))

	t.Chdir(dir)
	expect(t, problems(t, "."))
}

// TestRules breaks a good graph in one way at a time.
func TestRules(t *testing.T) {
	// guide puts text in a guide, and keeps what makes the rest of the graph good.
	guide := func(text string) func(map[string]string) {
		return func(files map[string]string) { files["b.md"] += "\n" + text + "\n" }
	}
	set := func(name, content string) func(map[string]string) {
		return func(files map[string]string) { files[name] = content }
	}
	replace := func(name, old, new string) func(map[string]string) {
		return func(files map[string]string) {
			if !strings.Contains(files[name], old) {
				t.Fatalf("%s doesn't have %q", name, old)
			}
			files[name] = strings.Replace(files[name], old, new, 1)
		}
	}
	image := func(name, content string) func(map[string]string) {
		return func(files map[string]string) {
			files["images/"+name] = content
			guide("![Picture](images/" + name + ")")(files)
		}
	}
	svg := func(content string) func(map[string]string) { return image("new.svg", svgOpen+content+"</svg>") }
	remote := func(where string) string {
		return "error: " + where + `: image "https://example.com/a.png" comes from another website`
	}
	const unsafe = "error: images/new.svg has "

	for _, tt := range []struct {
		name   string
		change func(files map[string]string)
		want   []string
	}{
		// Errors
		{"no authors", replace("manifest.yaml", "authors: [Ada]\n", ""), []string{"error: the manifest has no authors"}},
		{"no license", replace("manifest.yaml", "license: CC-BY-4.0\n", ""), []string{"error: the manifest has no license"}},
		{"another license", replace("manifest.yaml", "CC-BY-4.0", "MIT"), []string{`error: the license "MIT" isn't one`}},

		{"file at the limit", image("new.png", png+strings.Repeat("x", maxFileSize-len(png))), nil},
		{"file over the limit", image("new.png", png+strings.Repeat("x", maxFileSize-len(png)+1)),
			[]string{"error: images/new.png is over 5 MB"}},
		{"graph over the limit", func(files map[string]string) {
			for i := range 11 {
				image(string(rune('a'+i))+".png", png+strings.Repeat("x", 4_600_000))(files)
			}
		}, []string{"error: the graph's files are over 50 MB in total"}},
		{"other files don't count", set("raw.bin", strings.Repeat("x", maxGraphSize+1)),
			[]string{"warning: raw.bin isn't part of the graph"}},

		{"PNG with HTML in it", image("new.png", "<html><script>alert(1)</script></html>"),
			[]string{"error: images/new.png isn't a real PNG image"}},
		{"JPEG that is a PNG", image("new.jpg", png), []string{"error: images/new.jpg isn't a real JPG image"}},
		{"GIF that is a PNG", image("new.gif", png), []string{"error: images/new.gif isn't a real GIF image"}},
		{"WebP that is another RIFF file", image("new.webp", "RIFF\x04\x00\x00\x00WAVE"),
			[]string{"error: images/new.webp isn't a real WEBP image"}},
		{"AVIF that is a video", image("new.avif", "\x00\x00\x00\x14ftypisom\x00\x00\x00\x00mp42"),
			[]string{"error: images/new.avif isn't a real AVIF image"}},
		{"empty image", image("new.png", ""), []string{"error: images/new.png isn't a real PNG image"}},
		{"SVG that is HTML", image("new.svg", "<html><body/></html>"), []string{"error: images/new.svg isn't a real SVG image"}},
		{"SVG that is a PNG", image("new.svg", png), []string{"error: images/new.svg isn't a real SVG image"}},
		{"SVG that isn't finished", image("new.svg", svgOpen), []string{"error: images/new.svg isn't a real SVG image"}},

		{"SVG with a script", svg("<script>alert(1)</script>"), []string{unsafe + "a script"}},
		{"SVG with an event handler", svg(`<g onclick="alert(1)"/>`), []string{unsafe + "an event handler, onclick"}},
		{"SVG with foreignObject", svg("<foreignObject/>"), []string{unsafe + "a foreignObject"}},
		{"SVG with an outside link", svg(`<a href="https://example.com"/>`), []string{unsafe + `an outside link, "https://example.com"`}},

		{"remote image", guide("![alt](https://example.com/a.png)"), []string{remote(`guide "b"`)}},
		{"remote reference image", guide("![alt][pic]\n\n[pic]: https://example.com/a.png"), []string{remote(`guide "b"`)}},
		{"remote HTML image", guide(`<img src="https://example.com/a.png">`),
			[]string{remote(`guide "b"`), `warning: guide "b": an HTML image`}},
		{"remote image in a question", replace("items.yaml", "Because", `"![alt](https://example.com/a.png)"`), []string{remote(`question "q1"`)}},
		{"remote image in a quiz", set("quizzes/quiz.yaml",
			"id: quiz\ntitle: Quiz\nitems: [{id: z1, guide_id: a, type: essay, prompt: '![alt](https://example.com/a.png)', solution: Yes}]\n"),
			[]string{remote(`quiz "quiz"`)}},
		{"remote image in a curriculum", replace("curriculums/plan.yaml", "title: Plan\n",
			"title: Plan\ndescription: '![alt](https://example.com/a.png)'\n"), []string{remote(`curriculum "plan"`)}},

		{"curriculum reading link", replace("curriculums/plan.yaml", "https://example.com/paper", "javascript:alert(1)"),
			[]string{`error: curriculum "plan": the link of "Paper" must be a full http or https address`}},
		{"curriculum resource link", replace("curriculums/plan.yaml", "units:",
			"resources: {primary_spine: [{title: Site, url: 'ftp://example.com'}]}\nunits:"),
			[]string{`error: curriculum "plan": the link of "Site" must be a full http or https address`}},

		// Warnings
		{"missing course file", replace("curriculums/plan.yaml", "materials: []", "materials: [{title: Book, path: .materials/book.pdf}]"),
			[]string{`warning: curriculums/plan.yaml: unit "one": material ".materials/book.pdf" doesn't exist`}},
		{"course file", func(files map[string]string) {
			replace("curriculums/plan.yaml", "materials: []", "materials: [{title: Book, path: .materials/book.pdf}]")(files)
			files[".materials/book.pdf"] = "%PDF"
		}, []string{"warning: .materials/ isn't part of the graph"}},
		{"other files", func(files map[string]string) {
			for _, name := range []string{".env", "images/old.png", "drafts/one.txt", "drafts/two/three.txt", ".cache/x", ".git/config"} {
				files[name] = "x"
			}
		}, []string{
			"warning: .env isn't part of the graph",
			"warning: images/old.png isn't part of the graph",
			"warning: drafts/ isn't part of the graph, but would be public in the repository (2 files)",
			"warning: .cache/ isn't part of the graph, but would be public in the repository (1 file)",
		}},
		{"four guides", func(files map[string]string) { delete(files, "more/e.md") },
			[]string{"warning: the graph has fewer than 5 guides"}},
		{"no questions", func(files map[string]string) { delete(files, "items.yaml") },
			[]string{"warning: the graph has no questions"}},
		{"questions only in a quiz", func(files map[string]string) {
			delete(files, "items.yaml")
			files["quizzes/quiz.yaml"] = "id: quiz\ntitle: Quiz\nitems: [{id: z1, guide_id: a, type: essay, prompt: Why, solution: Yes}]\n"
		}, nil},
		{"no links between guides", func(files map[string]string) {
			for name := range files {
				files[name] = strings.Replace(files[name], "prerequisites: [a]\n", "", 1)
			}
			files["manifest.yaml"] += "tours: [{id: all, name: All, guides: [a, b, c, d, e]}]\n"
		}, []string{"warning: the guides have no links between them"}},
		{"HTML image", guide(`<IMG src="images/plot.png">`), []string{`warning: guide "b": an HTML image would show as text`}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			files := goodGraph()
			tt.change(files)
			expect(t, problems(t, writeGraph(t, files)), tt.want...)
		})
	}
}

func TestFolderName(t *testing.T) {
	dir := writeGraph(t, goodGraph())
	renamed := filepath.Join(filepath.Dir(dir), "My Graph")
	if err := os.Rename(dir, renamed); err != nil {
		t.Fatal(err)
	}
	expect(t, problems(t, renamed), `warning: the folder name "My Graph" can't be an address`)
}

func TestLinks(t *testing.T) {
	isLink := func(name string) string { return "error: " + name + " is a link" }
	for _, tt := range []struct {
		link    string // replaced with a link to a copy of it
		outside bool   // where the copy is
		want    string
	}{
		{"manifest.yaml", false, isLink("manifest.yaml")},
		{"a.md", false, isLink("a.md")},
		{"items.yaml", false, isLink("items.yaml")},
		{"curriculums/plan.yaml", false, isLink("curriculums/plan.yaml")},
		{"curriculums", false, isLink("curriculums")},
		{"more", false, isLink("more")},
		{"images/plot.png", false, isLink("images/plot.png")},
		{"images/plot.png", true, isLink("images/plot.png")},
		{"images", false, isLink("images")},
		{"images", true, isLink("images")},
		{"notes.txt", true, "warning: notes.txt isn't part of the graph"},
		{"assets", true, "warning: assets isn't part of the graph"},
		{".", true, "error: the graph's folder is a link"},
	} {
		t.Run(fmt.Sprint(tt.link, tt.outside), func(t *testing.T) {
			files := goodGraph()
			files["more/e.md"], files["f.md"] = files["b.md"], files["b.md"] // five guides are left without the folder
			files["notes.txt"], files["assets/raw.txt"] = "x", "x"
			for _, other := range []string{"notes.txt", "assets/raw.txt"} {
				if !strings.HasPrefix(other, tt.link) {
					delete(files, other)
				}
			}
			dir := writeGraph(t, files)
			target := filepath.Join(t.TempDir(), filepath.Base(tt.link))
			if tt.link == "." {
				target = dir + "-copy"
			} else if !tt.outside {
				// The check skips Git's folder, so a copy there isn't reported.
				target = filepath.Join(dir, ".git", filepath.Base(tt.link))
				if err := os.Mkdir(filepath.Dir(target), 0o755); err != nil {
					t.Fatal(err)
				}
			}
			path := filepath.Join(dir, filepath.FromSlash(tt.link))
			if err := os.Rename(path, target); err != nil {
				t.Fatal(err)
			}
			if err := os.Symlink(target, path); err != nil {
				t.Skip("can't make links here:", err)
			}
			expect(t, problems(t, dir), tt.want)
		})
	}
}

// TestOrdinaryProblems checks that the ordinary checks still run, and that a graph that can't load still gets a report.
func TestOrdinaryProblems(t *testing.T) {
	files := goodGraph()
	files["items.yaml"] = strings.Replace(files["items.yaml"], "guide_id: a", "guide_id: gone", 1)
	files["manifest.yaml"] = strings.Replace(files["manifest.yaml"], "authors: [Ada]\n", "", 1)
	expect(t, problems(t, writeGraph(t, files)), "error: the manifest has no authors", `error: items.yaml: question "q1"`)

	files["a.md"] = "---\nscope: [\n---\n"
	got := problems(t, writeGraph(t, files))
	if !slices.ContainsFunc(got, func(line string) bool {
		return strings.HasPrefix(line, "error: the checks for publishing couldn't finish")
	}) {
		t.Errorf("doesn't say that the checks couldn't finish: %q", got)
	}
}

// TestOrdinaryCheck checks that a missing course file is a warning only for publishing.
func TestOrdinaryCheck(t *testing.T) {
	files := goodGraph()
	files["curriculums/plan.yaml"] = strings.Replace(files["curriculums/plan.yaml"], "materials: []", "materials: [{title: Book, path: .materials/book.pdf}]", 1)
	res, err := workspace.Check(writeGraph(t, files))
	if err != nil || res.ErrorCount != 1 {
		t.Errorf("got %+v, %v, want one error", res, err)
	}
}

// Package publish checks a graph against the rules of the public archive, which docs/PUBLIC_ARCHIVE.md lists.
package publish

import (
	"encoding/json"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/Carter907/qst/engine/curriculum"
	"github.com/Carter907/qst/engine/graph"
	"github.com/Carter907/qst/engine/quiz"
	"github.com/Carter907/qst/engine/quizzes"
	"github.com/Carter907/qst/engine/workspace"

	"github.com/Carter907/quest/packages/bundle"
)

// fewestGuides is how many guides a graph needs so that it isn't called thin.
const fewestGuides = 5

// checker collects what the archive's rules find in one graph.
type checker struct {
	root   string // the graph's folder
	issues []graph.ValidationIssueDTO
}

func (c *checker) add(severity, code, format string, args ...any) {
	issue := graph.ValidationIssueDTO{Severity: severity, Code: "publish_" + code, Message: fmt.Sprintf(format, args...)}
	if !slices.Contains(c.issues, issue) {
		c.issues = append(c.issues, issue)
	}
}

func (c *checker) fail(code, format string, args ...any) { c.add("error", code, format, args...) }
func (c *checker) warn(code, format string, args ...any) { c.add("warning", code, format, args...) }

// Check runs the ordinary checks, then the archive's. It only reads.
func Check(dir string) (*graph.ValidationResultDTO, error) {
	root, err := filepath.Abs(dir)
	if err != nil {
		return nil, err
	}
	res, err := workspace.Check(root)
	if err != nil {
		return nil, err
	}
	for i := range res.Issues {
		// The archive never has course files, so a missing one is no problem there.
		if res.Issues[i].Code == "curriculum_missing_material" {
			res.Issues[i].Severity = "warning"
		}
	}

	c := &checker{root: root}
	if err := c.checkFolder(dir); err != nil {
		return nil, err
	}
	if err := c.checkCredits(); err != nil {
		return nil, err
	}
	if err := c.checkContent(); err != nil {
		c.fail("unfinished", "the checks for publishing couldn't finish: %v", err)
	}
	checked := graph.AddIssues(*res, c.issues)
	return &checked, nil
}

// checkFolder checks the graph's own folder. It looks at dir as it was given, because a path that leads through a link
// to get to the graph, such as the current folder's, doesn't matter.
func (c *checker) checkFolder(dir string) error {
	if name := filepath.Base(c.root); !bundle.IsGraphAddress(name) {
		c.warn("address", "the folder name %q can't be an address: use lowercase letters, numbers and single hyphens, such as linear-algebra", name)
	}
	info, err := os.Lstat(filepath.Clean(dir))
	if err != nil {
		return err
	}
	if !info.IsDir() {
		c.fail("link", "the graph's folder is a link: replace it with a copy of the folder")
	}
	return nil
}

func (c *checker) checkCredits() error {
	manifest, err := graph.LoadManifest(c.root)
	if err != nil {
		return err
	}
	if !slices.ContainsFunc(manifest.Authors, func(name string) bool { return strings.TrimSpace(name) != "" }) {
		c.fail("authors", "the manifest has no authors")
	}
	const choose = "choose CC0-1.0, or CC-BY-4.0 or one of its -SA, -ND and -NC versions, such as CC-BY-NC-SA-4.0"
	if license := graph.ResolveLicense(manifest.License); license.Name == "" {
		c.fail("license", "the manifest has no license: %s", choose)
	} else if license.URL == "" {
		c.fail("license", "the license %q isn't one that the archive accepts: %s", license.Name, choose)
	}
	return nil
}

// checkContent checks everything that needs the whole graph to load.
func (c *checker) checkContent() error {
	ws, err := graph.LoadFullStrict(c.root)
	if err != nil {
		return err
	}
	questions, err := quiz.GetItems(c.root, "")
	if err != nil {
		return err
	}
	quizList, err := quizzes.LoadAll(c.root)
	if err != nil {
		return err
	}
	curriculumList, err := curriculum.LoadAll(c.root, ws.Graph, quizList, nil)
	if err != nil {
		return err
	}

	var sources []string // the files that the graph is loaded from
	if name, ok := graph.ManifestName(c.root); ok {
		sources = append(sources, filepath.Join(c.root, name))
	}
	if _, err := os.Lstat(filepath.Join(c.root, "items.yaml")); err == nil {
		sources = append(sources, filepath.Join(c.root, "items.yaml"))
	}
	questionCount := len(questions)
	for id, guide := range ws.Guides {
		sources = append(sources, guide.Path)
		c.checkText(fmt.Sprintf("guide %q", id), guide.Body, false)
	}
	for _, question := range questions {
		if err := c.checkTexts(fmt.Sprintf("question %q", question.ID), question); err != nil {
			return err
		}
	}
	for _, q := range quizList {
		sources = append(sources, q.FilePath)
		questionCount += len(q.Items)
		if err := c.checkTexts(fmt.Sprintf("quiz %q", q.ID), q); err != nil {
			return err
		}
	}
	for _, plan := range curriculumList {
		sources = append(sources, plan.FilePath)
		where := fmt.Sprintf("curriculum %q", plan.ID)
		if err := c.checkTexts(where, plan); err != nil {
			return err
		}
		c.checkLinks(where, plan)
	}
	c.checkSize(ws, questionCount)

	part := make(map[string]bool) // the files that are part of the graph, by their slash-separated paths in it
	for _, path := range sources {
		rel, err := filepath.Rel(c.root, path)
		if err != nil {
			return err
		}
		part[filepath.ToSlash(rel)] = true
	}
	compiled, err := bundle.Compile(c.root, bundle.CompileOptions{NoMaterials: true})
	if err != nil {
		return err
	}
	used := maps.Clone(part) // also has images that are left out of websites, such as links that lead out of the graph
	for _, path := range slices.Sorted(maps.Keys(compiled.Images)) {
		used[path] = true
		if copied := compiled.Images[path]; copied != "" {
			part[path] = true
			c.checkImage(path, compiled.Files[copied].Data)
		}
	}

	files, err := c.listFiles()
	if err != nil {
		return err
	}
	linked := c.findLinks(files, used)
	for _, file := range slices.Sorted(maps.Keys(linked)) {
		c.fail("link", "%s is a link: replace it with a copy", file)
	}
	files = slices.DeleteFunc(files, func(file string) bool { return part[file] || linked[file] })
	c.checkOtherFiles(files, part)
	return c.checkFileSizes(part)
}

// checkSize warns about a graph with little in it.
func (c *checker) checkSize(ws *graph.LoadedWorkspace, questionCount int) {
	if count := len(ws.Guides); count < fewestGuides {
		c.warn("few_guides", "the graph has fewer than %d guides", fewestGuides)
	}
	if questionCount == 0 {
		c.warn("no_questions", "the graph has no questions")
	}
	stats := graph.ComputeStats(ws.Graph, ws.Guides)
	if len(ws.Guides) > 1 && stats.TotalPrereqEdges+stats.TotalSubGuideEdges == 0 {
		c.warn("no_links", "the guides have no links between them: add prerequisites or sub_guides")
	}
}

// checkLinks checks a curriculum's links to websites. They may be left out.
func (c *checker) checkLinks(where string, plan curriculum.CurriculumDetailDTO) {
	check := func(title, url string) {
		if strings.TrimSpace(url) == "" {
			return
		}
		// The engine keeps only links that are safe to show, by the same rule as for the manifest's sources.
		if shown := graph.ShownSources([]graph.SourceDTO{{Title: "link", URL: url}}); shown[0].URL == "" {
			c.fail("curriculum_link", "%s: the link of %q must be a full http or https address, not %q", where, title, url)
		}
	}
	for _, resource := range plan.Resources.PrimarySpine {
		check(resource.Title, resource.URL)
	}
	for _, unit := range plan.Units {
		for _, reading := range unit.Readings {
			check(reading.Title, reading.URL)
		}
	}
}

// checkTexts checks every text in a question, quiz or curriculum, because most of them are shown as Markdown.
func (c *checker) checkTexts(where string, source any) error {
	data, err := json.Marshal(source)
	if err != nil {
		return err
	}
	var value any
	if err := json.Unmarshal(data, &value); err != nil {
		return err
	}
	var walk func(any)
	walk = func(value any) {
		switch value := value.(type) {
		case string:
			c.checkText(where, value, true)
		case []any:
			for _, item := range value {
				walk(item)
			}
		case map[string]any:
			for _, item := range value {
				walk(item)
			}
		}
	}
	walk(value)
	return nil
}

func (c *checker) checkText(where, text string, inline bool) {
	remote, hasHTML := findImages(text, inline)
	for _, address := range remote {
		c.fail("remote_image", "%s: image %q comes from another website: save a copy in the graph's folder", where, address)
	}
	if hasHTML {
		c.warn("html_image", "%s: an HTML image would show as text: use ![description](file) instead", where)
	}
}

// listFiles lists every file and link in the graph's folder by its slash-separated path. It leaves out Git's own files.
func (c *checker) listFiles() ([]string, error) {
	var files []string
	err := graph.WalkDir(c.root, func(path string, info os.FileInfo, err error) error {
		if err != nil {
			return err
		}
		if info.Name() == ".git" && path != c.root {
			if info.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if info.IsDir() {
			return nil
		}
		rel, err := filepath.Rel(c.root, path)
		if err != nil {
			return err
		}
		files = append(files, filepath.ToSlash(rel))
		return nil
	})
	return files, err
}

// isLink reports whether a path in the graph is a link. Windows has kinds that Go doesn't call symlinks.
func (c *checker) isLink(rel string) bool {
	info, err := os.Lstat(filepath.Join(c.root, filepath.FromSlash(rel)))
	return err == nil && !info.IsDir() && !info.Mode().IsRegular()
}

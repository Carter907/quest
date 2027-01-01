package publish

import (
	"maps"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"

	"github.com/Carter907/qst/engine/graph"
)

// The size limits count a megabyte as a million bytes, like the sizes that quest shows.
const (
	maxFileSize  = 5_000_000
	maxGraphSize = 50_000_000
)

// findLinks returns the links among the files that the graph uses and the folders that hold them.
func (c *checker) findLinks(files []string, used map[string]bool) map[string]bool {
	linked := make(map[string]bool)
	for file := range used {
		// Any folder on the way to the file can be the link.
		for end := range len(file) + 1 {
			if (end == len(file) || file[end] == '/') && c.isLink(file[:end]) {
				linked[file[:end]] = true
				break
			}
		}
	}
	// The engine doesn't look for guides, quizzes or curriculums in linked folders, so none of their files are in used.
	for _, file := range files {
		if !c.isLink(file) || !holdsSources(file) {
			continue
		}
		if info, err := os.Stat(filepath.Join(c.root, filepath.FromSlash(file))); err == nil && info.IsDir() {
			linked[file] = true
		}
	}
	return linked
}

// holdsSources reports whether a folder is a place for guides, quizzes or curriculums.
func holdsSources(folder string) bool {
	top, _, _ := strings.Cut(folder, "/")
	return top == "quizzes" || top == "curriculums" || graph.IsGuidePath(folder+"/guide.md")
}

func (c *checker) checkFileSizes(part map[string]bool) error {
	total := int64(0)
	for _, file := range slices.Sorted(maps.Keys(part)) {
		info, err := os.Stat(filepath.Join(c.root, filepath.FromSlash(file)))
		if err != nil {
			return err
		}
		total += info.Size()
		if info.Size() > maxFileSize {
			c.fail("file_size", "%s is over %d MB, the limit for one file", file, maxFileSize/1_000_000)
		}
	}
	if total > maxGraphSize {
		c.fail("graph_size", "the graph's files are over %d MB in total, the limit for one graph", maxGraphSize/1_000_000)
	}
	return nil
}

// checkOtherFiles warns about files that aren't part of the graph. It names a folder once if nothing in it is part.
func (c *checker) checkOtherFiles(files []string, part map[string]bool) {
	folders := make(map[string]bool) // the folders that hold part of the graph
	for file := range part {
		for dir := path.Dir(file); dir != "."; dir = path.Dir(dir) {
			folders[dir] = true
		}
	}
	counts := make(map[string]int) // files in each folder that holds no part of the graph
	for _, file := range files {
		other := ""
		for dir := path.Dir(file); dir != "." && !folders[dir]; dir = path.Dir(dir) {
			other = dir
		}
		if other != "" {
			counts[other]++
			continue
		}
		c.warn("other_file", "%s isn't part of the graph, but would be public in the repository", file)
	}
	for folder, count := range counts {
		noun := "files"
		if count == 1 {
			noun = "file"
		}
		c.warn("other_file", "%s/ isn't part of the graph, but would be public in the repository (%d %s)", folder, count, noun)
	}
}

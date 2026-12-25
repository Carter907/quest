package bundle

import (
	"errors"
	"fmt"
	"io/fs"
	"path/filepath"
	"strings"

	"github.com/Carter907/quest/packages/qst-core/curriculum"
	"github.com/Carter907/quest/packages/qst-core/graph"
	"github.com/Carter907/quest/packages/qst-core/quizzes"
)

// sourcePaths lists the workspace files whose content goes into the bundle, apart from
// media and curriculum materials, which are checked where they are collected.
func sourcePaths(
	absRoot string,
	ws *graph.LoadedWorkspace,
	quizList []quizzes.StandaloneQuizDetailDTO,
	curriculumList []curriculum.CurriculumDetailDTO,
) []string {
	paths := []string{
		filepath.Join(absRoot, ws.Graph.ManifestFile),
		filepath.Join(absRoot, "items.yaml"),
	}
	for _, g := range ws.Graph.Guides {
		paths = append(paths, ws.Guides[g.ID].Path)
	}
	for _, q := range quizList {
		paths = append(paths, q.FilePath)
	}
	for _, c := range curriculumList {
		paths = append(paths, c.FilePath)
	}
	return paths
}

// rejectOutsideSources returns an error naming every path that resolves outside absRoot.
// Studio and the qst CLI follow such links, but a published bundle would expose the linked file.
func rejectOutsideSources(absRoot string, paths []string) error {
	rootReal, err := filepath.EvalSymlinks(absRoot)
	if err != nil {
		return fmt.Errorf("resolve workspace dir: %w", err)
	}

	var outside []string
	for _, path := range paths {
		targetReal, err := filepath.EvalSymlinks(path)
		if errors.Is(err, fs.ErrNotExist) {
			continue // items.yaml is optional
		}
		if err != nil {
			return fmt.Errorf("resolve workspace file: %w", err)
		}
		if curriculum.IsWithinDir(rootReal, targetReal) {
			continue
		}
		name := path
		if rel, err := filepath.Rel(absRoot, path); err == nil {
			name = filepath.ToSlash(rel)
		}
		outside = append(outside, fmt.Sprintf("  %s -> %s", name, targetReal))
	}
	if len(outside) == 0 {
		return nil
	}
	return fmt.Errorf(
		"refusing to bundle files that link outside the workspace (replace each link with a copy):\n%s",
		strings.Join(outside, "\n"),
	)
}

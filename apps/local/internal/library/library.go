// Package library finds the graphs and teaching styles in a library folder.
package library

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/Carter907/quest/packages/qst-core/curriculum"
	"github.com/Carter907/quest/packages/qst-core/graph"
)

// Library is a folder that holds graphs, or a single graph.
type Library struct {
	root string
}

// Open checks that path is a folder.
func Open(path string) (*Library, error) {
	root, err := filepath.Abs(path)
	if err != nil {
		return nil, err
	}
	info, err := os.Stat(root)
	if err != nil {
		return nil, fmt.Errorf("can't open the library: %w", err)
	}
	if !info.IsDir() {
		return nil, fmt.Errorf("can't open the library: %s is not a folder", root)
	}
	return &Library{root: root}, nil
}

// StylesDir is the folder of shared teaching styles, which may not exist. It returns an error if the folder is a link to
// somewhere outside the library.
func (l *Library) StylesDir() (string, error) {
	return innerFolder(l.root, "library", ".quest", "styles")
}

// PlansDir is a graph's folder of plans, which may not exist. It returns an error if the folder is a link to somewhere
// outside the graph.
func (l *Library) PlansDir(graphName string) (string, error) {
	dir, err := l.GraphDir(graphName)
	if err != nil {
		return "", err
	}
	return innerFolder(dir, "graph", ".plans")
}

// innerFolder joins folder names to root, checking that they don't lead outside it.
func innerFolder(root string, rootKind string, names ...string) (string, error) {
	dir := filepath.Join(append([]string{root}, names...)...)
	if err := CheckInside(root, dir); err != nil {
		return "", fmt.Errorf("%w the %s", err, rootKind)
	}
	return dir, nil
}

// CheckInside returns an error if path, which may not exist yet, is a link to somewhere outside root or is reached
// through one. A graph from someone else could hold such links.
func CheckInside(root string, path string) error {
	realRoot, err := filepath.EvalSymlinks(root)
	if err != nil {
		return err
	}
	// Whatever doesn't exist yet can't be a link, so check the nearest folder that does.
	for current := path; ; current = filepath.Dir(current) {
		if _, err := os.Lstat(current); os.IsNotExist(err) && filepath.Dir(current) != current {
			continue
		}
		realPath, err := filepath.EvalSymlinks(current)
		if err != nil {
			return err
		}
		if !curriculum.IsWithinDir(realRoot, realPath) {
			return fmt.Errorf("%s leads outside", filepath.Base(current))
		}
		return nil
	}
}

// CreateGraph makes a new graph in the library.
func (l *Library) CreateGraph(name string, settings graph.ManifestInputDTO) (*graph.GraphMutationResultDTO, error) {
	if graph.IsGraph(l.root) {
		return nil, errors.New("the library is a single graph, so it can't hold another")
	}
	entries, err := os.ReadDir(l.root)
	if err != nil {
		return nil, err
	}
	for _, entry := range entries {
		// Names that differ only in case are the same folder on Windows and macOS.
		if strings.EqualFold(entry.Name(), strings.TrimSpace(name)) {
			return nil, fmt.Errorf("%q already exists in the library", entry.Name())
		}
	}
	return graph.CreateWorkspace(l.root, name, settings)
}

// GraphNames returns the folder name of every graph directly inside the library, or only the library's own if it is a
// graph itself. Linked folders are left out, because they can lead outside the library.
func (l *Library) GraphNames() ([]string, error) {
	if graph.IsGraph(l.root) {
		return []string{filepath.Base(l.root)}, nil
	}
	entries, err := os.ReadDir(l.root)
	if err != nil {
		return nil, err
	}
	names := []string{}
	for _, e := range entries {
		if e.IsDir() && !strings.HasPrefix(e.Name(), ".") && graph.IsGraph(filepath.Join(l.root, e.Name())) {
			names = append(names, e.Name())
		}
	}
	return names, nil
}

// GraphDir returns the folder of a graph named by GraphNames.
func (l *Library) GraphDir(name string) (string, error) {
	names, err := l.GraphNames()
	if err != nil {
		return "", err
	}
	// Only accepting listed names also keeps paths such as ../other out.
	for _, n := range names {
		if n != name {
			continue
		}
		if graph.IsGraph(l.root) {
			return l.root, nil
		}
		return filepath.Join(l.root, name), nil
	}
	return "", fmt.Errorf("graph %q not found in the library", name)
}

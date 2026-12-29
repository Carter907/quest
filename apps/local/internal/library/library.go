// Package library finds the graphs and teaching styles in a library folder.
package library

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"syscall"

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

// Name is the library's folder name.
func (l *Library) Name() string {
	return filepath.Base(l.root)
}

// Root is the library's folder.
func (l *Library) Root() string {
	return l.root
}

// IsGraph reports whether the library is a single graph.
func (l *Library) IsGraph() bool {
	return graph.IsGraph(l.root)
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
		if _, err := os.Lstat(current); cannotExist(err) && filepath.Dir(current) != current {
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

// cannotExist reports whether an error from looking up a path means that nothing is there, either because it's missing or
// because this system can't use its name. Saving checks names too, and says what is wrong with them.
func cannotExist(err error) bool {
	const invalidName = syscall.Errno(123) // Windows' ERROR_INVALID_NAME, for characters such as "?"
	return os.IsNotExist(err) || errors.Is(err, syscall.EINVAL) || runtime.GOOS == "windows" && errors.Is(err, invalidName)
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

// GraphNames returns the name of every graph in the library, or only the library's own if it is a graph itself. A graph
// can be directly inside the library, or in one of its folders, which gives it a name such as "Maps/PostGIS" on every
// system. Linked folders are left out, because they can lead outside the library.
func (l *Library) GraphNames() ([]string, error) {
	if graph.IsGraph(l.root) {
		return []string{filepath.Base(l.root)}, nil
	}
	folders, err := subfolders(l.root)
	if err != nil {
		return nil, err
	}
	names := []string{}
	for _, folder := range folders {
		if graph.IsGraph(filepath.Join(l.root, folder)) {
			names = append(names, folder)
			continue
		}
		inner, err := subfolders(filepath.Join(l.root, folder))
		if err != nil {
			continue // one folder that can't be read mustn't hide the other graphs
		}
		for _, name := range inner {
			if graph.IsGraph(filepath.Join(l.root, folder, name)) {
				names = append(names, folder+"/"+name)
			}
		}
	}
	return names, nil
}

// subfolders returns the names of the folders in dir that could be graphs or hold some.
func subfolders(dir string) ([]string, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	names := []string{}
	for _, e := range entries {
		if e.IsDir() && !strings.HasPrefix(e.Name(), ".") && e.Name() != "node_modules" {
			names = append(names, e.Name())
		}
	}
	return names, nil
}

// checkLinks returns an error if loading the graph in dir would follow a link to a file outside the library. Even the
// graph's outline, or an error about the file, could show what is in it. Linked folders aren't followed, and hidden ones
// hold private materials that no tool reads.
func (l *Library) checkLinks(dir string) error {
	realDir, err := filepath.EvalSymlinks(dir)
	if err != nil {
		return err
	}
	return filepath.WalkDir(realDir, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.IsDir() {
			if path != realDir && entry.Name() != ".plans" && (strings.HasPrefix(entry.Name(), ".") || entry.Name() == "node_modules") {
				return filepath.SkipDir
			}
			return nil
		}
		if entry.Type().IsRegular() || !slices.Contains([]string{".md", ".yaml", ".yml", ".json"}, strings.ToLower(filepath.Ext(path))) {
			return nil
		}
		if _, err := os.Stat(path); os.IsNotExist(err) {
			return nil // a broken link has nothing to show
		}
		if err := CheckInside(l.root, path); err != nil {
			name, relErr := filepath.Rel(realDir, path)
			if relErr != nil {
				return relErr
			}
			return fmt.Errorf("%s is a link, and %w the library. The user can replace it with a copy of the file", filepath.ToSlash(name), err)
		}
		return nil
	})
}

// GraphDir returns the folder of a graph named by GraphNames. It refuses a graph that would show files from outside the
// library, so every tool must find its graph here.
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
		dir := l.root
		if !graph.IsGraph(l.root) {
			dir = filepath.Join(l.root, filepath.FromSlash(name))
		}
		if err := l.checkLinks(dir); err != nil {
			return "", fmt.Errorf("graph %q can't be opened: %w", name, err)
		}
		return dir, nil
	}
	return "", fmt.Errorf("graph %q not found in the library", name)
}

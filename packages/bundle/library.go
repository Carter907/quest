package bundle

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/Carter907/qst/engine/curriculum"
	"github.com/Carter907/qst/engine/graph"
	"github.com/Carter907/qst/engine/workspace"
)

// LibrarySchemaVersion is the version of graphs.json. The sites that read it are updated separately, so only add fields.
const LibrarySchemaVersion = 1

// Matches the folder names that can be addresses. None can clash with _viewer or graphs.json.
var graphAddressRe = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)

// IsGraphAddress reports whether a graph's folder can have this name in a library, where it is also the graph's address.
func IsGraphAddress(name string) bool {
	return graphAddressRe.MatchString(name)
}

// CompiledLibrary holds every graph of a library, ready to become one website.
type CompiledLibrary struct {
	Graphs []LibraryGraph // sorted by name
	root   string
}

// LibraryGraph is one graph in a library.
type LibraryGraph struct {
	Name     string // its folder, which is also its address in the website
	Bundle   *CompiledBundle
	Warnings []string // from checking and compiling it
}

// libraryList is the content of graphs.json.
type libraryList struct {
	SchemaVersion int                `json:"schema_version"`
	Graphs        []libraryListGraph `json:"graphs"`
}

type libraryListGraph struct {
	Folder        string           `json:"folder"`
	Title         string           `json:"title"`
	Description   string           `json:"description"`
	Subjects      []string         `json:"subjects"`
	Authors       []string         `json:"authors"`
	License       *ManifestLicense `json:"license,omitempty"`
	GuideCount    int              `json:"guide_count"`
	QuestionCount int              `json:"question_count"`
}

// CompileLibrary checks and compiles the graphs directly inside a folder. Every folder there must be a graph, apart from
// hidden ones and node_modules. It fails if any graph has errors, and names them all. Course files are always left out.
func CompileLibrary(dir string) (*CompiledLibrary, error) {
	root, err := filepath.Abs(dir)
	if err != nil {
		return nil, err
	}
	entries, err := os.ReadDir(root)
	if err != nil {
		return nil, fmt.Errorf("can't open the library: %w", err)
	}
	if graph.IsGraph(root) {
		return nil, fmt.Errorf("%s is a graph, not a folder of graphs", dir)
	}

	library := &CompiledLibrary{root: root}
	var problems []string
	for _, entry := range entries {
		name := entry.Name()
		if strings.HasPrefix(name, ".") || name == "node_modules" {
			continue
		}
		info, err := os.Stat(filepath.Join(root, name)) // follows links, so that a linked folder isn't left out silently
		if err != nil {
			problems = append(problems, fmt.Sprintf("%s: %v", name, err))
			continue
		}
		if !info.IsDir() {
			continue
		}
		compiled, graphProblems := compileLibraryGraph(root, name)
		for _, problem := range graphProblems {
			problems = append(problems, name+": "+problem)
		}
		library.Graphs = append(library.Graphs, compiled)
	}
	if len(problems) > 0 {
		return nil, fmt.Errorf("the library has errors:\n  %s", strings.Join(problems, "\n  "))
	}
	return library, nil
}

// compileLibraryGraph returns the graph in a library's folder, or what is wrong with it.
func compileLibraryGraph(root, name string) (LibraryGraph, []string) {
	dir := filepath.Join(root, name)
	if !graph.IsGraph(dir) {
		return LibraryGraph{}, []string{"isn't a graph, because it has no manifest.yaml"}
	}
	if !IsGraphAddress(name) {
		return LibraryGraph{}, []string{"can't be an address: use lowercase letters, numbers and single hyphens, such as linear-algebra"}
	}
	// Check links before reading any file, because even an error about a file could show what is in it.
	if err := checkLibraryLinks(root, dir); err != nil {
		return LibraryGraph{}, []string{err.Error()}
	}

	res, err := workspace.Check(dir)
	if err != nil {
		return LibraryGraph{}, []string{err.Error()}
	}
	var problems, warnings []string
	for _, issue := range res.Issues {
		if issue.Severity == "error" && issue.Code != "curriculum_missing_material" {
			problems = append(problems, issue.Message)
		} else {
			warnings = append(warnings, issue.Message)
		}
	}
	if len(problems) > 0 {
		return LibraryGraph{}, problems
	}

	compiled, err := Compile(dir, CompileOptions{NoMaterials: true})
	if err != nil {
		return LibraryGraph{}, []string{err.Error()}
	}
	return LibraryGraph{Name: name, Bundle: compiled, Warnings: append(warnings, compiled.Warnings...)}, nil
}

// checkLibraryLinks returns an error if a graph's folder is or holds a link to somewhere outside the library. Hidden
// files and folders aren't checked, because only images are read from them, and never through such a link.
func checkLibraryLinks(root, dir string) error {
	realRoot, err := filepath.EvalSymlinks(root)
	if err != nil {
		return err
	}
	realDir, err := filepath.EvalSymlinks(dir)
	if err != nil {
		return err
	}
	if !curriculum.IsWithinDir(realRoot, realDir) {
		return errors.New("is a link that leads outside the library: replace it with a copy of the folder")
	}
	return filepath.WalkDir(realDir, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if path != realDir && strings.HasPrefix(entry.Name(), ".") {
			if entry.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if entry.IsDir() || entry.Type().IsRegular() {
			return nil
		}
		target, err := filepath.EvalSymlinks(path)
		if errors.Is(err, fs.ErrNotExist) {
			return nil // a broken link has nothing to show
		} else if err != nil {
			return err
		}
		if curriculum.IsWithinDir(realRoot, target) {
			return nil
		}
		rel, err := filepath.Rel(realDir, path)
		if err != nil {
			return err
		}
		return fmt.Errorf("%s is a link that leads outside the library: replace it with a copy", filepath.ToSlash(rel))
	})
}

// UpdateFolder writes every graph to a folder as one website, where each has its own address and they share a viewer. It
// treats files from earlier updates, and files it didn't make, as CompiledBundle.UpdateFolder does.
func (l *CompiledLibrary) UpdateFolder(dir string, opts SiteOptions) error {
	dir = filepath.Clean(dir)
	if inside, err := holdsPath(l.root, dir); err != nil {
		return err
	} else if inside {
		return fmt.Errorf("%s is in the library, so the next build would take it for a graph: choose another folder", dir)
	}
	if above, err := holdsPath(dir, l.root); err != nil {
		return err
	} else if above {
		return fmt.Errorf("%s holds the library: choose another folder", dir)
	}
	files, err := l.siteFiles(opts)
	if err != nil {
		return err
	}
	return updateFolder(dir, files)
}

func (l *CompiledLibrary) siteFiles(opts SiteOptions) ([]siteFile, error) {
	index, err := libraryIndex(opts)
	if err != nil {
		return nil, err
	}
	files := []siteFile{{".nojekyll", nil}} // lets GitHub Pages serve _viewer
	err = eachViewerFile(opts.Viewer, func(name string, data []byte) error {
		files = append(files, siteFile{"_viewer/" + name, data})
		return nil
	})
	if err != nil {
		return nil, err
	}

	list := libraryList{SchemaVersion: LibrarySchemaVersion, Graphs: []libraryListGraph{}}
	for _, g := range l.Graphs {
		files = append(files, siteFile{g.Name + "/index.html", index})
		for _, f := range g.Bundle.SortedFiles() {
			files = append(files, siteFile{g.Name + "/data/" + f.Path, f.Data})
		}
		manifest := g.Bundle.Manifest
		questions := 0
		for _, count := range manifest.ItemCountsByGuide {
			questions += count
		}
		list.Graphs = append(list.Graphs, libraryListGraph{
			Folder:        g.Name,
			Title:         manifest.Graph.Title,
			Description:   manifest.Graph.Description,
			Subjects:      nonNilStrings(manifest.Graph.Subjects),
			Authors:       nonNilStrings(manifest.Graph.Authors),
			License:       manifest.Graph.License,
			GuideCount:    len(manifest.Graph.Guides),
			QuestionCount: questions,
		})
	}
	data, err := marshalCanonicalJSON(list)
	if err != nil {
		return nil, err
	}
	return append(files, siteFile{"graphs.json", data}), nil
}

// libraryIndex returns the page of every graph in a library. It loads the shared viewer, and shows HTML in guides and
// questions as text, because the graphs come from many authors.
func libraryIndex(opts SiteOptions) ([]byte, error) {
	index, err := siteIndex(opts)
	if err != nil {
		return nil, err
	}
	page := string(index)
	if !strings.Contains(page, "<html") || !strings.Contains(page, `="./assets/`) {
		return nil, errors.New("graphs can't share this viewer, because its index.html has no <html> tag or loads no ./assets/")
	}
	page = strings.Replace(page, "<html", "<html data-plain-html", 1)
	return []byte(strings.ReplaceAll(page, `="./`, `="../_viewer/`)), nil
}

// holdsPath reports whether path is folder or below it. Either may not exist yet. It compares the folders themselves,
// because links and names that differ only in case can give one folder several paths.
func holdsPath(folder, path string) (bool, error) {
	folderInfo, err := os.Stat(folder)
	if errors.Is(err, fs.ErrNotExist) {
		return false, nil
	} else if err != nil {
		return false, err
	}
	if path, err = filepath.Abs(path); err != nil {
		return false, err
	}
	for {
		realPath, err := filepath.EvalSymlinks(path)
		if err == nil {
			path = realPath
			break
		}
		if !errors.Is(err, fs.ErrNotExist) || filepath.Dir(path) == path {
			return false, err
		}
		path = filepath.Dir(path)
	}
	for {
		info, err := os.Stat(path)
		if err != nil {
			return false, err
		}
		if os.SameFile(info, folderInfo) {
			return true, nil
		}
		if filepath.Dir(path) == path {
			return false, nil
		}
		path = filepath.Dir(path)
	}
}

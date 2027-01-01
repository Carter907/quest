package main

import (
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"

	"github.com/Carter907/qst/engine/graph"
	"github.com/Carter907/qst/engine/workspace"
	webviewer "github.com/Carter907/quest/apps/web-viewer"
	"github.com/Carter907/quest/packages/bundle"
)

type buildOptions struct {
	out         string
	include     []string // course files, by their paths in the graph
	allowSearch bool
}

func runBuild(args []string) error {
	flags := flag.NewFlagSet("build", flag.ContinueOnError)
	flags.Usage = func() { fmt.Fprint(os.Stderr, usage) }
	var opts buildOptions
	flags.StringVar(&opts.out, "out", "public", "")
	flags.BoolVar(&opts.allowSearch, "allow-search", false, "")
	isLibrary := flags.Bool("library", false, "")
	flags.Func("include", "", func(file string) error {
		opts.include = append(opts.include, path.Clean(filepath.ToSlash(file)))
		return nil
	})
	folders, err := parseFolders(flags, args)
	if errors.Is(err, flag.ErrHelp) {
		return nil
	} else if err != nil {
		return err
	}
	dir := "."
	if len(folders) == 1 {
		dir = folders[0]
	} else if len(folders) > 1 {
		if *isLibrary {
			return errors.New("quest build --library needs one library folder")
		}
		return errors.New("quest build needs one graph folder")
	}
	if opts.out == "" {
		return errors.New("--out needs a folder")
	}
	if *isLibrary {
		return buildLibrary(os.Stdout, dir, webviewer.Files(), opts)
	}
	return build(os.Stdout, dir, webviewer.Files(), opts)
}

// build writes the website that Share makes to a folder. It writes nothing if the graph has errors.
func build(w io.Writer, dir string, viewer fs.FS, opts buildOptions) error {
	if !graph.IsGraph(dir) {
		return notGraph(dir)
	}
	if err := checkViewer(viewer); err != nil {
		return err
	}
	if holds, err := holdsGraph(opts.out, dir); err != nil {
		return err
	} else if holds {
		return fmt.Errorf("can't build in %s, because it holds the graph: choose another folder with --out", opts.out)
	}

	res, err := workspace.Check(dir)
	if err != nil {
		return err
	}
	if res.ErrorCount > 0 {
		return printIssues(w, res.Issues)
	}
	compiled, err := bundle.Compile(dir, bundle.CompileOptions{
		IncludeMaterial: func(file string) bool { return slices.Contains(opts.include, file) },
	})
	if err != nil {
		return err
	}
	for _, file := range opts.include {
		if !slices.ContainsFunc(compiled.Materials, func(m bundle.Material) bool { return m.Path == file }) {
			return fmt.Errorf("no curriculum lists a course file %s: --include needs its path in the graph's folder", file)
		}
	}
	if err := compiled.UpdateFolder(opts.out, bundle.SiteOptions{Viewer: viewer, AllowSearch: opts.allowSearch}); err != nil {
		return fmt.Errorf("can't make the website: %w", err)
	}

	issues := res.Issues
	for _, warning := range compiled.Warnings {
		issues = append(issues, graph.ValidationIssueDTO{Severity: "warning", Message: warning})
	}
	if err := printIssues(w, issues); err != nil {
		return err
	}
	var left strings.Builder
	for _, m := range compiled.Materials {
		if !slices.Contains(opts.include, m.Path) {
			fmt.Fprintf(&left, "  %s (%s)\n", m.Path, formatSize(m.Size))
		}
	}
	if left.Len() > 0 {
		if _, err := fmt.Fprintf(w, "\nLeft out these course files. Add those you have the right to share with --include:\n%s", left.String()); err != nil {
			return err
		}
	}
	_, err = fmt.Fprintf(w, "\nBuilt the website in %s. Upload that folder to a web host, because opening its index.html shows nothing.\n", opts.out)
	return err
}

// buildLibrary writes one website with every graph in a folder. It writes nothing if any graph has errors.
func buildLibrary(w io.Writer, dir string, viewer fs.FS, opts buildOptions) error {
	if len(opts.include) > 0 {
		return errors.New("--include doesn't work with --library, which always leaves course files out")
	}
	if err := checkViewer(viewer); err != nil {
		return err
	}
	compiled, err := bundle.CompileLibrary(dir)
	if err != nil {
		return err
	}
	if err := compiled.UpdateFolder(opts.out, bundle.SiteOptions{Viewer: viewer, AllowSearch: opts.allowSearch}); err != nil {
		return fmt.Errorf("can't make the website: %w", err)
	}

	var issues []graph.ValidationIssueDTO
	var addresses strings.Builder
	for _, g := range compiled.Graphs {
		for _, warning := range g.Warnings {
			issues = append(issues, graph.ValidationIssueDTO{Severity: "warning", Message: g.Name + ": " + warning})
		}
		fmt.Fprintf(&addresses, "  %s/\n", g.Name)
	}
	if err := printIssues(w, issues); err != nil {
		return err
	}
	if len(compiled.Graphs) == 0 {
		_, err = fmt.Fprintf(w, "\nBuilt the website in %s, but the library has no graphs.\n", opts.out)
		return err
	}
	_, err = fmt.Fprintf(w, "\nBuilt the website in %s. It has no home page, and its graphs are at:\n%s", opts.out, addresses.String())
	return err
}

func checkViewer(viewer fs.FS) error {
	if _, err := fs.Stat(viewer, "index.html"); err != nil {
		return errors.New(`this quest was built without its web viewer: run "make build-local" in the quest repository`)
	}
	return nil
}

// holdsGraph reports whether out is the graph's own folder or one above it.
func holdsGraph(out, dir string) (bool, error) {
	outInfo, err := os.Stat(out)
	if errors.Is(err, fs.ErrNotExist) {
		return false, nil
	} else if err != nil {
		return false, err
	}
	dir, err = filepath.Abs(dir)
	if err != nil {
		return false, err
	}
	if dir, err = filepath.EvalSymlinks(dir); err != nil {
		return false, err
	}
	for {
		info, err := os.Stat(dir)
		if err != nil {
			return false, err
		}
		if os.SameFile(info, outInfo) {
			return true, nil
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			return false, nil
		}
		dir = parent
	}
}

// formatSize shows a file's size as the Share dialog does.
func formatSize(bytes int64) string {
	if bytes < 1000 {
		return fmt.Sprintf("%d B", bytes)
	}
	units := []string{"kB", "MB", "GB"}
	size := float64(bytes) / 1000
	for size >= 999.5 && len(units) > 1 {
		size, units = size/1000, units[1:]
	}
	if size < 9.95 {
		return fmt.Sprintf("%.1f %s", size, units[0])
	}
	return fmt.Sprintf("%.0f %s", size, units[0])
}

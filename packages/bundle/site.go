package bundle

import (
	"archive/zip"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"regexp"
	"strings"
	"time"
)

// SiteOptions controls how a graph becomes a website of its own.
type SiteOptions struct {
	// Viewer holds the build of the web viewer, apps/web-viewer/dist-export.
	Viewer fs.FS
	// AllowSearch lets search engines list the website. Otherwise its page asks them not to.
	AllowSearch bool
}

// The tag in apps/web-viewer/index.html that asks search engines not to list the page.
var noIndexRe = regexp.MustCompile(`\s*<meta name="robots" content="noindex[^>]*>`)

// WriteZip writes the graph as a website that works in any folder of any static host. Its index.html is at the top of
// the ZIP. A failed write leaves an incomplete ZIP behind.
func (b *CompiledBundle) WriteZip(w io.Writer, opts SiteOptions) error {
	builtAt, err := time.Parse(time.RFC3339, b.Manifest.BuiltAt)
	if err != nil {
		return fmt.Errorf("read build time: %w", err)
	}
	archive := zip.NewWriter(w)
	err = b.eachSiteFile(opts, func(name string, data []byte) error {
		file, err := archive.CreateHeader(&zip.FileHeader{Name: name, Method: zip.Deflate, Modified: builtAt})
		if err != nil {
			return err
		}
		_, err = file.Write(data)
		return err
	})
	if err != nil {
		return err
	}
	return archive.Close()
}

// eachSiteFile calls write with every file of the website, always in the same order.
func (b *CompiledBundle) eachSiteFile(opts SiteOptions, write func(name string, data []byte) error) error {
	index, err := siteIndex(opts)
	if err != nil {
		return err
	}
	if err := write("index.html", index); err != nil {
		return fmt.Errorf("write index.html: %w", err)
	}
	// GitHub Pages leaves out files and folders that start with an underscore unless this file exists.
	if err := write(".nojekyll", nil); err != nil {
		return fmt.Errorf("write .nojekyll: %w", err)
	}

	if err := eachViewerFile(opts.Viewer, write); err != nil {
		return err
	}

	for _, f := range b.SortedFiles() {
		if err := write("data/"+f.Path, f.Data); err != nil {
			return fmt.Errorf("write %s: %w", f.Path, err)
		}
	}
	return nil
}

// eachViewerFile calls write with every file that the viewer's page loads.
func eachViewerFile(viewer fs.FS, write func(name string, data []byte) error) error {
	err := fs.WalkDir(viewer, ".", func(name string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() || name == "index.html" || name == ".keep" { // .keep is only for building quest
			return err
		}
		data, err := fs.ReadFile(viewer, name)
		if err != nil {
			return err
		}
		return write(name, data)
	})
	if err != nil {
		return fmt.Errorf("copy viewer: %w", err)
	}
	return nil
}

func siteIndex(opts SiteOptions) ([]byte, error) {
	index, err := fs.ReadFile(opts.Viewer, "index.html")
	if err != nil {
		return nil, fmt.Errorf("the viewer has no index.html: %w", err)
	}
	if strings.Contains(string(index), `="/assets/`) {
		return nil, errors.New("this viewer works only at the top of a domain (use apps/web-viewer/dist-export)")
	}
	if !noIndexRe.Match(index) {
		return nil, errors.New("the viewer's index.html has no robots tag to hide it from search engines")
	}
	if opts.AllowSearch {
		index = noIndexRe.ReplaceAll(index, nil)
	}
	return index, nil
}

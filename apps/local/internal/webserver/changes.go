package webserver

import (
	"encoding/json"
	"fmt"
	"hash/fnv"
	"io/fs"
	"net/http"
	"path/filepath"
	"strings"
	"time"
)

// checkInterval is how often an open page's graph is checked for changes. Comparing files works on every drive, unlike
// change notices from the system, which don't reach WSL when a Windows program saves a file.
const checkInterval = 500 * time.Millisecond

// graphVersion changes when a graph's files do. It matches apps/local/frontend/src/liveUpdates.ts.
type graphVersion struct {
	Files string `json:"files"`
	// Images covers only the images, which a page loads again only if they changed.
	Images string `json:"images"`
}

// watchGraph sends the graph's version now, then again each time its files change, until the page or the
// library closes.
func (l *openLibrary) watchGraph(w http.ResponseWriter, r *http.Request) {
	dir, err := l.library.GraphDir(r.PathValue("graph"))
	if err != nil {
		writeError(w, http.StatusNotFound, err.Error())
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	page := http.NewResponseController(w)
	send := func(version graphVersion) error {
		data, err := json.Marshal(version)
		if err != nil {
			return err
		}
		if _, err := fmt.Fprintf(w, "data: %s\n\n", data); err != nil {
			return err
		}
		return page.Flush()
	}

	sent := readVersion(dir)
	if send(sent) != nil {
		return // the page has closed
	}
	previous := sent
	ticker := time.NewTicker(checkInterval)
	defer ticker.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case <-l.closed:
			return // the page is refused when it connects again
		case <-ticker.C:
		}
		// Wait until two checks agree, so that several files saved together make one update.
		current := readVersion(dir)
		if current == previous && current != sent {
			if send(current) != nil {
				return
			}
			sent = current
		}
		previous = current
	}
}

// readVersion sums up the name, size and time of every file that a page can show. It leaves out hidden files such as
// saved progress, and hidden folders other than the two for course files.
func readVersion(dir string) graphVersion {
	if real, err := filepath.EvalSymlinks(dir); err == nil {
		dir = real // WalkDir doesn't enter a linked folder
	}
	files, images := fnv.New128a(), fnv.New128a()
	// A file can disappear during the walk. The next check sees that, so carry on.
	_ = filepath.WalkDir(dir, func(path string, entry fs.DirEntry, err error) error {
		if err != nil || path == dir {
			return nil
		}
		name := entry.Name()
		if entry.IsDir() {
			if name == "node_modules" || strings.HasPrefix(name, ".") && name != ".materials" && name != ".references" {
				return filepath.SkipDir
			}
			return nil
		}
		if strings.HasPrefix(name, ".") {
			return nil
		}
		info, err := entry.Info()
		if err != nil {
			return nil
		}
		line := fmt.Sprintf("%s\x00%d\x00%d\n", path, info.Size(), info.ModTime().UnixNano())
		_, _ = files.Write([]byte(line)) // a hash never fails to write
		if imageTypes[strings.ToLower(filepath.Ext(name))] != "" {
			_, _ = images.Write([]byte(line))
		}
		return nil
	})
	return graphVersion{Files: fmt.Sprintf("%x", files.Sum(nil)), Images: fmt.Sprintf("%x", images.Sum(nil))}
}

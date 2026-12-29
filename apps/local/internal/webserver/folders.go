package webserver

import (
	"errors"
	"fmt"
	"io/fs"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/Carter907/quest/apps/local/internal/library"
	"github.com/Carter907/quest/packages/qst-core/graph"
)

// openFolder opens a folder that the user chose, with errors that make sense in the folder browser.
func openFolder(path string) (*library.Library, error) {
	if !filepath.IsAbs(path) {
		return nil, errors.New("type the folder's full path")
	}
	lib, err := library.Open(path)
	if err == nil {
		_, err = os.ReadDir(path)
	}
	switch {
	case errors.Is(err, fs.ErrNotExist):
		return nil, fmt.Errorf("there's no folder at %s", path)
	case errors.Is(err, fs.ErrPermission):
		return nil, fmt.Errorf("you don't have permission to open %s", path)
	}
	return lib, err
}

// folderDTO is a folder that the user could open as a library. It matches apps/local/frontend/src/api.ts.
type folderDTO struct {
	Path string `json:"path"`
	// Parent is empty at the top of a drive.
	Parent  string `json:"parent"`
	IsGraph bool   `json:"is_graph"`
	// GraphCount leaves out graphs one folder down, because looking for them can take minutes in a system folder.
	GraphCount int            `json:"graph_count"`
	Folders    []subfolderDTO `json:"folders"`
}

type subfolderDTO struct {
	Name    string `json:"name"`
	Path    string `json:"path"`
	IsGraph bool   `json:"is_graph"`
}

// getFolder lists the folders in any folder on this computer, starting from the library's own. It never names files.
func (s *server) getFolder(w http.ResponseWriter, r *http.Request) {
	path := r.URL.Query().Get("path")
	if path == "" {
		path = s.current.Load().library.Root()
	}
	folder, err := readFolder(path)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, folder)
}

// remember adds a library to the recent folders. Failing to must not stop it from opening.
func (s *server) remember(lib *library.Library) {
	if err := s.recent.Add(lib.Root()); err != nil {
		log.Printf("can't save the list of recent folders: %v", err)
	}
}

// getRecentFolders lists the folders that the user opened before the current library, newest first.
func (s *server) getRecentFolders(w http.ResponseWriter, _ *http.Request) {
	out := []subfolderDTO{}
	for _, path := range s.recent.List() {
		if !library.SameFolder(path, s.current.Load().library.Root()) {
			out = append(out, subfolderDTO{Name: filepath.Base(path), Path: path, IsGraph: graph.IsGraph(path)})
		}
	}
	writeJSON(w, http.StatusOK, out)
}

func readFolder(path string) (*folderDTO, error) {
	lib, err := openFolder(path)
	if err != nil {
		return nil, err
	}
	path = lib.Root()
	entries, err := os.ReadDir(path)
	if err != nil {
		return nil, err
	}
	out := &folderDTO{Path: path, IsGraph: lib.IsGraph(), Folders: []subfolderDTO{}}
	if parent := filepath.Dir(path); parent != path {
		out.Parent = parent
	}
	for _, entry := range entries {
		// Typing a hidden folder's path still opens it.
		if strings.HasPrefix(entry.Name(), ".") {
			continue
		}
		inner := filepath.Join(path, entry.Name())
		if entry.Type()&os.ModeSymlink != 0 {
			if info, err := os.Stat(inner); err != nil || !info.IsDir() {
				continue
			}
		} else if !entry.IsDir() {
			continue
		}
		isGraph := graph.IsGraph(inner)
		out.Folders = append(out.Folders, subfolderDTO{Name: entry.Name(), Path: inner, IsGraph: isGraph})
		if isGraph && entry.IsDir() {
			out.GraphCount++
		}
	}
	slices.SortStableFunc(out.Folders, func(a, b subfolderDTO) int {
		return strings.Compare(strings.ToLower(a.Name), strings.ToLower(b.Name))
	})
	return out, nil
}

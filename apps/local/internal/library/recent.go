package library

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"sync"
)

const maxRecent = 10

// Recent remembers the folders that the user opened last, in a file of their own.
type Recent struct {
	file string
	mu   sync.Mutex
}

func NewRecent(file string) *Recent {
	return &Recent{file: file}
}

// List returns the folders that still exist, newest first. A list that can't be read counts as empty, because it holds
// nothing that opening a folder doesn't bring back.
func (r *Recent) List() []string {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.list()
}

func (r *Recent) list() []string {
	data, err := os.ReadFile(r.file)
	if err != nil {
		return nil
	}
	var folders []string
	if json.Unmarshal(data, &folders) != nil {
		return nil
	}
	return slices.DeleteFunc(folders, func(folder string) bool {
		info, err := os.Stat(folder)
		return err != nil || !info.IsDir() || !filepath.IsAbs(folder)
	})
}

// Add puts a folder at the top of the list.
func (r *Recent) Add(folder string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	others := slices.DeleteFunc(r.list(), func(other string) bool { return other == folder })
	folders := append([]string{folder}, others...)
	data, err := json.MarshalIndent(folders[:min(len(folders), maxRecent)], "", "  ")
	if err != nil {
		return err
	}

	dir := filepath.Dir(r.file)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	// Replace the file in one step, so that another running copy never reads half of it.
	temp, err := os.CreateTemp(dir, ".recent-*")
	if err != nil {
		return err
	}
	_, err = temp.Write(data)
	if err = errors.Join(err, temp.Close()); err == nil {
		err = os.Rename(temp.Name(), r.file)
	}
	if err != nil {
		return errors.Join(err, os.Remove(temp.Name()))
	}
	return nil
}

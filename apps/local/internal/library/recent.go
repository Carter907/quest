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

// List returns the folders that still exist, newest first and each one once. A list that can't be read counts as empty,
// because it holds nothing that opening a folder doesn't bring back.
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
	var saved, folders []string
	if json.Unmarshal(data, &saved) != nil {
		return nil
	}
	var seen []os.FileInfo
	for _, folder := range saved {
		info, err := os.Stat(folder)
		if err != nil || !info.IsDir() || !filepath.IsAbs(folder) {
			continue
		}
		if !slices.ContainsFunc(seen, func(other os.FileInfo) bool { return os.SameFile(other, info) }) {
			seen = append(seen, info)
			folders = append(folders, folder)
		}
	}
	return folders
}

// SameFolder reports whether two paths lead to one folder. They can differ, such as in case on Windows and macOS.
func SameFolder(a string, b string) bool {
	if a == b {
		return true
	}
	first, err := os.Stat(a)
	if err != nil {
		return false
	}
	second, err := os.Stat(b)
	return err == nil && os.SameFile(first, second)
}

// Add puts a folder at the top of the list.
func (r *Recent) Add(folder string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	others := slices.DeleteFunc(r.list(), func(other string) bool { return SameFolder(other, folder) })
	folders := append([]string{folder}, others...)
	return savePrivate(r.file, folders[:min(len(folders), maxRecent)])
}

// savePrivate writes a value as JSON to a file that only the user can read. It replaces the file in one step, so that
// another running copy never reads half of it.
func savePrivate(file string, value any) error {
	data, err := json.MarshalIndent(value, "", "  ")
	if err != nil {
		return err
	}
	dir := filepath.Dir(file)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	temp, err := os.CreateTemp(dir, ".save-*")
	if err != nil {
		return err
	}
	_, err = temp.Write(data)
	if err = errors.Join(err, temp.Close()); err == nil {
		err = os.Rename(temp.Name(), file)
	}
	if err != nil {
		return errors.Join(err, os.Remove(temp.Name()))
	}
	return nil
}

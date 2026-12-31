// Package atomicfile replaces workspace files without ever leaving a partly written one.
package atomicfile

import (
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"slices"
)

// tempPattern names the temporary files. They are hidden so that graph loading and file watchers ignore them.
const tempPattern = ".qst-tmp-*"

// Write replaces the file at path, or creates it. If it fails or is interrupted, an existing file keeps its old
// contents. Like os.WriteFile, it keeps an existing file's permissions, writes through symlinks, refuses to replace a
// read-only file, and fails if the folder doesn't exist.
func Write(path string, data []byte) error {
	if target, err := filepath.EvalSymlinks(path); err == nil {
		path = target
	}

	mode := os.FileMode(0o644)
	if f, err := os.OpenFile(path, os.O_WRONLY, 0); err == nil {
		info, statErr := f.Stat()
		_ = f.Close()
		if statErr != nil {
			return statErr
		}
		mode = info.Mode().Perm()
	} else if !os.IsNotExist(err) {
		return err
	}

	tmp, err := os.CreateTemp(filepath.Dir(path), tempPattern)
	if err != nil {
		return err
	}
	if err := writeAndClose(tmp, data, mode); err != nil {
		_ = os.Remove(tmp.Name())
		return err
	}
	if err := os.Rename(tmp.Name(), path); err != nil {
		_ = os.Remove(tmp.Name())
		return err
	}
	return nil
}

// WriteAll writes each file, by path, as Write does. It stops at the first that fails.
func WriteAll(files map[string][]byte) error {
	for _, path := range slices.Sorted(maps.Keys(files)) {
		if err := Write(path, files[path]); err != nil {
			return fmt.Errorf("failed to write %s: %w", path, err)
		}
	}
	return nil
}

func writeAndClose(f *os.File, data []byte, mode os.FileMode) error {
	_, err := f.Write(data)
	if err == nil {
		// Without this, a power cut soon after the rename could leave an empty file.
		err = f.Sync()
	}
	if closeErr := f.Close(); err == nil {
		err = closeErr
	}
	if err == nil {
		err = os.Chmod(f.Name(), mode)
	}
	return err
}

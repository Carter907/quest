package bundle

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

// siteRecordName is a hidden file in a website's folder that lists the files UpdateFolder made there, so that the next
// update can remove the ones it no longer makes.
const siteRecordName = ".quest-build.json"

// siteRecord holds slash-separated paths in the website's folder.
type siteRecord struct {
	Files []string `json:"files"`
}

type siteFile struct {
	name string
	data []byte
}

// UpdateFolder writes the website that WriteZip makes to a folder. In a folder it wrote before, it removes the files
// that the website no longer has, and leaves files it didn't make alone. It refuses any other folder that isn't empty.
func (b *CompiledBundle) UpdateFolder(dir string, opts SiteOptions) error {
	// Make every file first, so that a failure here leaves the folder as it was.
	var files []siteFile
	err := b.eachSiteFile(opts, func(name string, data []byte) error {
		files = append(files, siteFile{name, data})
		return nil
	})
	if err != nil {
		return err
	}
	return updateFolder(dir, files)
}

// updateFolder makes a folder hold files, as UpdateFolder describes. One record lists them all.
func updateFolder(dir string, files []siteFile) error {
	names := make([]string, len(files))
	for i, f := range files {
		names[i] = f.name
	}

	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	root, err := os.OpenRoot(dir) // keeps every change inside the folder
	if err != nil {
		return err
	}
	defer func() { _ = root.Close() }()

	old, err := readSiteRecord(root)
	if err != nil {
		return err
	}
	if err := checkInTheWay(root, old, names); err != nil {
		return err
	}
	// Until the update finishes, record both sets, so that a failed one loses track of nothing.
	if err := writeSiteRecord(root, slices.Concat(old, names)); err != nil {
		return err
	}
	// Remove before writing: where upper and lower case are the same, removing "limits" later would delete "Limits".
	if err := removeStale(root, old, names); err != nil {
		return err
	}
	for _, f := range files {
		name := filepath.FromSlash(f.name)
		if err := root.MkdirAll(filepath.Dir(name), 0o755); err != nil {
			return err
		}
		if err := root.WriteFile(name, f.data, 0o644); err != nil {
			return err
		}
	}
	return writeSiteRecord(root, names)
}

// readSiteRecord returns the files that the last update made. It fails if the folder holds only files from elsewhere.
func readSiteRecord(root *os.Root) ([]string, error) {
	data, err := root.ReadFile(siteRecordName)
	if errors.Is(err, fs.ErrNotExist) {
		entries, err := fs.ReadDir(root.FS(), ".")
		if err != nil {
			return nil, err
		}
		if len(entries) > 0 {
			return nil, fmt.Errorf("%s has files that quest didn't make: empty it or choose another folder", root.Name())
		}
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var record siteRecord
	if err := json.Unmarshal(data, &record); err != nil {
		return nil, fmt.Errorf("%s is damaged, so empty the folder or choose another: %w", filepath.Join(root.Name(), siteRecordName), err)
	}
	return record.Files, nil
}

func writeSiteRecord(root *os.Root, files []string) error {
	files = slices.Compact(slices.Sorted(slices.Values(files)))
	data, err := marshalCanonicalJSON(siteRecord{Files: files})
	if err != nil {
		return err
	}
	return root.WriteFile(siteRecordName, data, 0o644)
}

// checkInTheWay fails if writing names would replace a file that isn't in old.
func checkInTheWay(root *os.Root, old, names []string) error {
	made := make(map[string]bool, len(old))
	for _, name := range old {
		made[strings.ToLower(name)] = true
	}
	for _, name := range names {
		if made[strings.ToLower(name)] {
			continue
		}
		info, err := root.Lstat(filepath.FromSlash(name))
		if err == nil && !info.IsDir() {
			return fmt.Errorf("%s is in the way, and quest didn't make it: move it or choose another folder", filepath.Join(root.Name(), filepath.FromSlash(name)))
		}
	}
	return nil
}

func removeStale(root *os.Root, old, names []string) error {
	current := make(map[string]bool, len(names))
	for _, name := range names {
		current[name] = true
	}
	for _, slashed := range old {
		if current[slashed] {
			continue
		}
		name := filepath.FromSlash(slashed)
		if info, err := root.Lstat(name); err == nil && info.IsDir() {
			continue // someone else's, because the record lists only files
		}
		if err := root.Remove(name); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return fmt.Errorf("can't remove a file that is no longer in the website: %w", err)
		}
		// Remove the folders this leaves empty. Remove fails on the first one that isn't.
		for dir := filepath.Dir(name); dir != "." && root.Remove(dir) == nil; {
			dir = filepath.Dir(dir)
		}
	}
	return nil
}

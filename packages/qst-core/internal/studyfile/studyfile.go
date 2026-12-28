// Package studyfile names and encodes the quiz and curriculum files in a graph.
package studyfile

import (
	"bytes"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"unicode"

	"gopkg.in/yaml.v3"
)

// ValidateID trims an ID and checks that it can be a file name. Progress keys join IDs with "::", so an ID can't contain
// it. The kind, such as "curriculum", starts each error message.
func ValidateID(kind string, raw string) (string, error) {
	id := strings.TrimSpace(raw)
	if id == "" {
		return "", fmt.Errorf("%s id cannot be empty", kind)
	}
	if strings.Contains(id, "::") {
		return "", fmt.Errorf("%s id cannot contain '::'", kind)
	}
	if strings.ContainsAny(id, `/\:*?"<>|`) {
		return "", fmt.Errorf("%s id contains invalid filename characters", kind)
	}
	if strings.HasPrefix(id, ".") {
		return "", fmt.Errorf("%s id cannot start with '.'", kind)
	}
	for _, r := range id {
		if unicode.IsControl(r) {
			return "", fmt.Errorf("%s id contains control characters", kind)
		}
	}
	return id, nil
}

// CleanFolder normalizes a folder path inside quizzes/ or curriculums/. It refuses hidden folders and paths that lead
// outside.
func CleanFolder(raw string) (string, error) {
	trimmed := strings.TrimSpace(strings.ReplaceAll(raw, `\`, `/`))
	trimmed = strings.Trim(trimmed, "/")
	if trimmed == "" {
		return "", nil
	}
	parts := strings.Split(trimmed, "/")
	cleanParts := make([]string, 0, len(parts))
	for _, seg := range parts {
		s := strings.TrimSpace(seg)
		if s == "" {
			continue
		}
		if strings.HasPrefix(s, ".") {
			return "", fmt.Errorf("invalid folder segment %q", seg)
		}
		if strings.ContainsAny(s, `:*?"<>|`) {
			return "", fmt.Errorf("folder segment %q contains invalid characters", seg)
		}
		cleanParts = append(cleanParts, s)
	}
	return strings.Join(cleanParts, "/"), nil
}

// Path returns where a new file goes. The ID must come from ValidateID.
func Path(rootDir string, folderPath string, id string) (string, error) {
	folder, err := CleanFolder(folderPath)
	if err != nil {
		return "", err
	}
	return filepath.Join(rootDir, filepath.FromSlash(folder), id+".yaml"), nil
}

// Files lists the YAML and Markdown files under rootDir, skipping hidden files and folders. Both lists are empty if
// rootDir isn't a folder.
func Files(rootDir string) (yamlFiles []string, markdown []string, err error) {
	info, err := os.Stat(rootDir)
	if os.IsNotExist(err) || (err == nil && !info.IsDir()) {
		return nil, nil, nil
	} else if err != nil {
		return nil, nil, err
	}
	err = filepath.WalkDir(rootDir, func(path string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		hidden := path != rootDir && strings.HasPrefix(d.Name(), ".")
		if d.IsDir() {
			if hidden {
				return filepath.SkipDir
			}
			return nil
		}
		if hidden {
			return nil
		}
		switch strings.ToLower(filepath.Ext(path)) {
		case ".yaml", ".yml":
			yamlFiles = append(yamlFiles, path)
		case ".md":
			markdown = append(markdown, path)
		}
		return nil
	})
	return yamlFiles, markdown, err
}

// DefaultID is the ID of a file that doesn't set one: its path under rootDir, without the extension.
func DefaultID(rootDir string, path string) string {
	rel, err := filepath.Rel(rootDir, path)
	if err != nil {
		rel = filepath.Base(path)
	}
	return filepath.ToSlash(strings.TrimSuffix(rel, filepath.Ext(rel)))
}

// EmptyEntries returns the line of every list entry without a value, such as a stray "-". Decoding skips them, so nothing
// else would show that something is missing.
func EmptyEntries(data []byte) []int {
	var doc yaml.Node
	if err := yaml.Unmarshal(data, &doc); err != nil {
		return nil
	}
	var lines []int
	var walk func(n *yaml.Node)
	walk = func(n *yaml.Node) {
		for _, child := range n.Content {
			if n.Kind == yaml.SequenceNode && child.Tag == "!!null" {
				lines = append(lines, child.Line)
			}
			walk(child)
		}
	}
	walk(&doc)
	return lines
}

// HasSecondDocument reports whether a file holds more than one YAML document. Decoding reads the first one and ignores
// the rest.
func HasSecondDocument(data []byte) bool {
	decoder := yaml.NewDecoder(bytes.NewReader(data))
	var doc yaml.Node
	return decoder.Decode(&doc) == nil && decoder.Decode(&doc) != io.EOF
}

// Encode writes a document as YAML with two-space indents.
func Encode(doc any) ([]byte, error) {
	var buf bytes.Buffer
	enc := yaml.NewEncoder(&buf)
	enc.SetIndent(2)
	if err := enc.Encode(doc); err != nil {
		_ = enc.Close()
		return nil, err
	}
	if err := enc.Close(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

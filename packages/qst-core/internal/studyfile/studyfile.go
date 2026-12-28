// Package studyfile names and encodes the quiz and curriculum files in a graph.
package studyfile

import (
	"bytes"
	"fmt"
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

// Package notes reads and saves folders of Markdown notes, which is how learners, teaching styles and plans are stored.
package notes

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/Carter907/quest/packages/qst-core/revision"

	"gopkg.in/yaml.v3"
)

// ErrNotFound means that the folder has no note with that name.
var ErrNotFound = errors.New("not found")

// Summary describes a note without its text.
type Summary struct {
	Name        string `json:"name" jsonschema:"the file name without .md"`
	Description string `json:"description,omitempty"`
	Problem     string `json:"problem,omitempty" jsonschema:"why the note can't be read"`
}

// Note is a Markdown file that may start with YAML frontmatter holding a description.
type Note struct {
	Name        string `json:"name"`
	Description string `json:"description,omitempty"`
	Text        string `json:"text" jsonschema:"Markdown"`
	Revision    string `json:"revision" jsonschema:"identifies this version of the file"`
	Header      string `json:"-"` // the YAML frontmatter, which can hold other fields
}

// names returns the notes in dirPath. Links are left out, because they can lead outside the folder.
func names(dirPath string) ([]string, error) {
	entries, err := os.ReadDir(dirPath)
	if os.IsNotExist(err) {
		return nil, nil
	} else if err != nil {
		return nil, err
	}
	var found []string
	for _, e := range entries {
		name, isMarkdown := strings.CutSuffix(e.Name(), ".md")
		if isMarkdown && e.Type().IsRegular() && !strings.HasPrefix(name, ".") {
			found = append(found, name)
		}
	}
	return found, nil
}

// List describes every note in dirPath, sorted by name. A folder that doesn't exist has no notes.
func List(dirPath string) ([]Summary, error) {
	found, err := names(dirPath)
	if err != nil {
		return nil, err
	}
	summaries := make([]Summary, 0, len(found))
	for _, name := range found {
		summary := Summary{Name: name}
		if note, err := load(dirPath, name); err != nil {
			summary.Problem = err.Error()
		} else {
			summary.Description = note.Description
		}
		summaries = append(summaries, summary)
	}
	return summaries, nil
}

// Read returns one note from dirPath. The kind, such as "learner", is used in error messages.
func Read(dirPath string, kind string, name string) (*Note, error) {
	found, err := names(dirPath)
	if err != nil {
		return nil, err
	}
	// Only accepting listed names also keeps paths such as ../secret out.
	for _, n := range found {
		if n == name {
			return load(dirPath, name)
		}
	}
	return nil, fmt.Errorf("%s %q %w", kind, name, ErrNotFound)
}

func load(dirPath string, name string) (*Note, error) {
	data, err := os.ReadFile(filepath.Join(dirPath, name+".md"))
	if err != nil {
		return nil, err
	}
	return parse(name, data)
}

func parse(name string, data []byte) (*Note, error) {
	header, text, err := split(data)
	if err != nil {
		return nil, fmt.Errorf("%s.md: %w", name, err)
	}
	var meta struct {
		Description string `yaml:"description"`
	}
	if err := yaml.Unmarshal([]byte(header), &meta); err != nil {
		return nil, fmt.Errorf("%s.md: %w", name, err)
	}
	return &Note{
		Name:        name,
		Description: strings.TrimSpace(meta.Description),
		Text:        strings.TrimSpace(text),
		Revision:    revision.Of(data),
		Header:      header,
	}, nil
}

// split separates a note's frontmatter, which is empty if it has none, from its text.
func split(data []byte) (header string, text string, err error) {
	text = strings.ReplaceAll(strings.TrimPrefix(string(data), "\ufeff"), "\r\n", "\n")
	rest, ok := strings.CutPrefix(text, "---\n")
	if !ok {
		return "", text, nil
	}
	// The added newlines let the frontmatter be empty, or end the file.
	header, text, closed := strings.Cut("\n"+rest+"\n", "\n---\n")
	if !closed {
		return "", "", errors.New("frontmatter has no closing '---'")
	}
	return header, text, nil
}

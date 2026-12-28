package notes

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"

	"github.com/Carter907/quest/packages/qst-core/internal/atomicfile"
	"github.com/Carter907/quest/packages/qst-core/internal/graphlock"
	"github.com/Carter907/quest/packages/qst-core/internal/studyfile"
	"github.com/Carter907/quest/packages/qst-core/revision"

	"gopkg.in/yaml.v3"
)

// ErrExists means that a new note's name is already used.
var ErrExists = errors.New("already exists")

// Input is the content of a note to save.
type Input struct {
	Name        string
	Description string
	Text        string
	// BaseRevision is the Revision that this edit started from. Leave it empty to create a note.
	BaseRevision string
}

// Save creates a note in dirPath, which must exist, or edits the one that BaseRevision came from. It never replaces a
// note that the caller hasn't read: creating refuses a name that is used, and editing returns revision.ErrChanged if
// the note has changed since. Other fields in the frontmatter are kept. The kind, such as "learner", is used in error
// messages.
func Save(dirPath string, kind string, input Input) (*Note, error) {
	return SaveFields(dirPath, kind, input, func(string) ([]Field, error) { return nil, nil })
}

// Field is a named value in a note's frontmatter. Saving a nil value removes the field.
type Field struct {
	Name  string
	Value any
}

// SaveFields is Save for notes with more fields. It calls fields with the current frontmatter, which is empty for a new
// note, while no one else can change the note.
func SaveFields(dirPath string, kind string, input Input, fields func(header string) ([]Field, error)) (*Note, error) {
	description := strings.Join(strings.Fields(input.Description), " ") // always one line
	text := strings.TrimSpace(input.Text)
	if description == "" {
		return nil, fmt.Errorf("%s description cannot be empty", kind)
	}
	if text == "" {
		return nil, fmt.Errorf("%s text cannot be empty", kind)
	}

	unlock, err := graphlock.Lock(dirPath)
	if err != nil {
		return nil, err
	}
	defer unlock()

	name, header := input.Name, ""
	if input.BaseRevision == "" {
		if name, err = newName(dirPath, kind, input.Name); err != nil {
			return nil, err
		}
	} else {
		existing, err := Read(dirPath, kind, name)
		if err != nil {
			return nil, err
		}
		if err := revision.Check(input.BaseRevision, existing.Revision); err != nil {
			return nil, fmt.Errorf("%s %q %w", kind, name, err)
		}
		header = existing.Header
	}

	more, err := fields(header)
	if err != nil {
		return nil, err
	}
	header, err = setFields(header, append([]Field{{"description", description}}, more...))
	if err != nil {
		return nil, err
	}
	data := []byte("---\n" + header + "---\n\n" + text + "\n")
	note, err := parse(name, data)
	if err != nil {
		return nil, err
	}
	if err := atomicfile.Write(filepath.Join(dirPath, name+".md"), data); err != nil {
		return nil, err
	}
	return note, nil
}

// Delete removes the note that baseRevision came from. It returns revision.ErrChanged if the note has changed since, and
// ErrNotFound if it's already gone. The kind, such as "learner", is used in error messages.
func Delete(dirPath string, kind string, name string, baseRevision string) error {
	// Locking needs the folder.
	if _, err := os.Stat(dirPath); os.IsNotExist(err) {
		return fmt.Errorf("%s %q %w", kind, name, ErrNotFound)
	}
	unlock, err := graphlock.Lock(dirPath)
	if err != nil {
		return err
	}
	defer unlock()

	existing, err := Read(dirPath, kind, name)
	if err != nil {
		return err
	}
	if baseRevision != existing.Revision {
		return fmt.Errorf("%s %q %w", kind, name, revision.ErrChanged)
	}
	return os.Remove(filepath.Join(dirPath, name+".md"))
}

// newName checks that a note can be created. It looks at every file, including links, which List leaves out, because
// writing to a link would change a file outside the folder.
func newName(dirPath string, kind string, raw string) (string, error) {
	name, err := studyfile.ValidateID(kind, raw)
	if err != nil {
		return "", err
	}
	entries, err := os.ReadDir(dirPath)
	if err != nil {
		return "", err
	}
	for _, e := range entries {
		// Some systems ignore case in file names.
		if strings.EqualFold(e.Name(), name+".md") {
			return "", fmt.Errorf("%s %w: to edit it, read it first and pass its revision", e.Name(), ErrExists)
		}
	}
	return name, nil
}

// setFields changes some fields and keeps the rest of the frontmatter, including comments.
func setFields(header string, fields []Field) (string, error) {
	var doc yaml.Node
	if err := yaml.Unmarshal([]byte(header), &doc); err != nil {
		return "", err
	}
	if len(doc.Content) == 0 {
		doc = yaml.Node{Kind: yaml.DocumentNode, Content: []*yaml.Node{{Kind: yaml.MappingNode}}}
	}
	root := doc.Content[0]
	if root.Kind != yaml.MappingNode {
		return "", errors.New("frontmatter must be a list of named fields")
	}
	for _, field := range fields {
		if err := setField(root, field); err != nil {
			return "", err
		}
	}
	data, err := studyfile.Encode(&doc)
	return string(data), err
}

func setField(root *yaml.Node, field Field) error {
	index := -1
	for i := 0; i+1 < len(root.Content); i += 2 {
		if root.Content[i].Value == field.Name {
			index = i
		}
	}
	if field.Value == nil {
		if index >= 0 {
			root.Content = slices.Delete(root.Content, index, index+2)
		}
		return nil
	}

	value := &yaml.Node{}
	if err := value.Encode(field.Value); err != nil {
		return err
	}
	if index < 0 {
		key := &yaml.Node{}
		key.SetString(field.Name)
		root.Content = append(root.Content, key, value)
		return nil
	}
	old := root.Content[index+1]
	// Leave a value that hasn't changed as its author wrote it.
	current := reflect.New(reflect.TypeOf(field.Value))
	if old.Decode(current.Interface()) == nil && reflect.DeepEqual(current.Elem().Interface(), field.Value) {
		return nil
	}
	value.HeadComment, value.LineComment, value.FootComment = old.HeadComment, old.LineComment, old.FootComment
	root.Content[index+1] = value
	return nil
}

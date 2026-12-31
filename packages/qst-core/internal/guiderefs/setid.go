package guiderefs

import (
	"errors"
	"slices"
	"strings"

	"gopkg.in/yaml.v3"
)

// NewID is the id that a mapping should have.
type NewID struct {
	Mapping *yaml.Node
	ID      string
}

// SetIDs returns a quiz or curriculum file with the ids that find returns. It puts an id first in a mapping that doesn't
// have one, and leaves one that is already right as its author wrote it.
func SetIDs(data []byte, find func(root *yaml.Node) []NewID) ([]byte, error) {
	f, err := parse(data)
	if err != nil {
		return nil, err
	}
	if f.root() == nil || f.root().Kind != yaml.MappingNode {
		return nil, errors.New("the file must be a list of named fields")
	}

	var edits []textEdit
	inPlace := true
	for _, n := range find(f.root()) {
		old := Field(n.Mapping, "id")
		if old != nil && old.Kind == yaml.ScalarNode && strings.TrimSpace(old.Value) == n.ID {
			continue
		}
		var edit textEdit
		var ok bool
		if old != nil {
			edit, ok = f.replaceScalar(old, n.ID)
		} else {
			edit, ok = f.insertID(n.Mapping, n.ID)
		}
		edits = append(edits, edit)
		inPlace = inPlace && ok
		setID(n.Mapping, n.ID)
	}
	if len(edits) == 0 {
		return data, nil
	}
	var edited []byte
	if inPlace {
		edited = f.apply(edits)
	}
	return f.save(edited)
}

// insertID adds an id before a mapping's first field, on its own line unless the mapping is written as {a: b}. It
// reports false for an empty mapping.
func (f *file) insertID(mapping *yaml.Node, id string) (textEdit, bool) {
	if len(mapping.Content) == 0 {
		return textEdit{}, false
	}
	first := mapping.Content[0]
	start, ok := f.offset(first)
	if !ok {
		return textEdit{}, false
	}
	separator := ", "
	if mapping.Style&yaml.FlowStyle == 0 {
		separator = "\n" + strings.Repeat(" ", first.Column-1)
		if strings.HasSuffix(string(f.content[start:f.nextLine(start)]), "\r\n") {
			separator = "\r" + separator
		}
	}
	return textEdit{start, start, "id: " + formatScalar(id, 0) + separator}, true
}

// setID sets a mapping's id, and keeps the comments and quotes of the one it replaces. The old value isn't changed,
// because an alias elsewhere may use it.
func setID(mapping *yaml.Node, id string) {
	value := &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: id}
	for i := 0; i+1 < len(mapping.Content); i += 2 {
		if mapping.Content[i].Value == "id" {
			old := mapping.Content[i+1]
			value.Style = old.Style & (yaml.SingleQuotedStyle | yaml.DoubleQuotedStyle)
			value.HeadComment, value.LineComment, value.FootComment = old.HeadComment, old.LineComment, old.FootComment
			mapping.Content[i+1] = value
			return
		}
	}
	key := &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: "id"}
	mapping.Content = slices.Insert(mapping.Content, 0, key, value)
}

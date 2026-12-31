package guiderefs

import (
	"strings"

	"gopkg.in/yaml.v3"
)

// Rename returns a YAML file with a new name in place of oldID, among the values that findNames returns, and the number
// of names changed. The file is nil if there are none.
func Rename(data []byte, oldID, newID string, findNames func(root *yaml.Node) []*yaml.Node) ([]byte, int, error) {
	f, err := parse(data)
	if err != nil || f.root() == nil {
		return nil, 0, err
	}

	var names []*yaml.Node
	for _, n := range findNames(f.root()) {
		if n != nil && n.Kind == yaml.ScalarNode && strings.TrimSpace(n.Value) == oldID {
			names = append(names, n)
		}
	}
	if len(names) == 0 {
		return nil, 0, nil
	}

	edited := f.replaceNames(names, newID)
	for _, n := range names {
		n.Value, n.Tag = newID, "!!str" // the old name may have looked like a number
	}
	updated, err := f.save(edited)
	return updated, len(names), err
}

// replaceNames returns the file's content with the names changed and every other byte left as it is, or nil if one of
// them is written in a way that can't be replaced.
func (f *file) replaceNames(names []*yaml.Node, newID string) []byte {
	var edits []textEdit
	for _, n := range names {
		start, ok := f.offset(n)
		if !ok {
			return nil
		}
		length, ok := scalarLength(string(f.content[start:f.nextLine(start)]), n)
		if !ok {
			return nil
		}
		edits = append(edits, textEdit{start, start + length, formatScalar(newID, n.Style)})
	}
	return f.apply(edits)
}

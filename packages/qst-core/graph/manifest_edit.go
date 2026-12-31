package graph

import (
	"bytes"
	"errors"
	"reflect"
	"slices"
	"strings"

	"gopkg.in/yaml.v3"
)

// manifestFields holds the YAML name of every manifest field, in the order that new manifests have them.
var manifestFields = yamlFields[manifestFileDoc]()

// entryFields holds the YAML names of the fields that each entry has, for the lists whose entries have fields.
var entryFields = map[string][]string{
	"sources": yamlFields[SourceDTO](),
	"tours":   yamlFields[TourDTO](),
}

func yamlFields[T any]() []string {
	var names []string
	for field := range reflect.TypeFor[T]().Fields() {
		name, _, _ := strings.Cut(field.Tag.Get("yaml"), ",")
		names = append(names, name)
	}
	return names
}

// editManifest returns a manifest file with the values of m. Fields that already have the right value stay as they are
// written, with their comments, and so do the unchanged entries of a list. Fields that the format doesn't define are
// dropped.
func editManifest(content []byte, m *GraphDTO) ([]byte, error) {
	plain, err := serializeManifest(m)
	if err != nil {
		return nil, err
	}
	edited, err := editManifestFields(content, plain)
	if err != nil {
		return plain, nil
	}
	// Anchors and merge keys can tie a kept field to one that was changed or dropped. If the result no longer says the
	// same thing, write the manifest without its comments instead.
	if again, err := normalizeManifest(edited); err != nil || !bytes.Equal(again, plain) {
		return plain, nil
	}
	return edited, nil
}

// normalizeManifest writes a manifest the way serializeManifest does, so that two can be compared.
func normalizeManifest(content []byte) ([]byte, error) {
	var m GraphDTO
	if err := yaml.Unmarshal(content, &m); err != nil {
		return nil, err
	}
	return serializeManifest(&m)
}

// editManifestFields changes the fields of content that differ from plain, which comes from serializeManifest.
func editManifestFields(content []byte, plain []byte) ([]byte, error) {
	normalized, err := normalizeManifest(content)
	if err != nil {
		return nil, err
	}
	var doc, oldDoc, newDoc yaml.Node
	for node, data := range map[*yaml.Node][]byte{&doc: content, &oldDoc: normalized, &newDoc: plain} {
		if err := yaml.Unmarshal(data, node); err != nil {
			return nil, err
		}
		if len(node.Content) != 1 || node.Content[0].Kind != yaml.MappingNode {
			return nil, errors.New("the manifest must be a list of named fields")
		}
	}
	root, oldRoot, newRoot := doc.Content[0], oldDoc.Content[0], newDoc.Content[0]
	indent := blockIndent(root)

	changed := dropOtherFields(root, manifestFields)
	var fields []*yaml.Node // alternating keys and values
	for i := 0; i+1 < len(root.Content); i += 2 {
		key, value := root.Content[i], root.Content[i+1]
		if names, ok := entryFields[key.Value]; ok {
			for _, entry := range value.Content {
				if dropOtherFields(entry, names) {
					changed = true
				}
			}
		}
		_, oldValue := manifestField(oldRoot, key.Value)
		_, newValue := manifestField(newRoot, key.Value)
		if !sameYAML(oldValue, newValue) {
			changed = true
			if newValue == nil {
				continue
			}
			value = replaceValue(key, value, oldValue, newValue)
		}
		fields = append(fields, key, value)
	}
	root.Content = fields

	last := 0 // where the next missing field goes: after the closest field that comes before it in the format
	for _, name := range manifestFields {
		if i := fieldIndex(root, name); i >= 0 {
			last = i + 2
			continue
		}
		_, oldValue := manifestField(oldRoot, name)
		newKey, newValue := manifestField(newRoot, name)
		if newValue == nil || sameYAML(oldValue, newValue) {
			continue // leave out a field that is still at its default
		}
		changed = true
		root.Content = slices.Insert(root.Content, last, newKey, newValue)
		last += 2
	}

	if !changed {
		return content, nil
	}
	return encodeYAML(&doc, indent)
}

// dropOtherFields removes the fields that aren't in names from a mapping, and reports whether there were any.
func dropOtherFields(mapping *yaml.Node, names []string) bool {
	if mapping.Kind != yaml.MappingNode {
		return false
	}
	var fields []*yaml.Node
	for i := 0; i+1 < len(mapping.Content); i += 2 {
		if slices.Contains(names, mapping.Content[i].Value) {
			fields = append(fields, mapping.Content[i], mapping.Content[i+1])
		}
	}
	dropped := len(fields) < len(mapping.Content)
	mapping.Content = fields
	return dropped
}

// replaceValue returns newValue with the comments of value, which it replaces. oldValue is value as serializeManifest
// writes it.
func replaceValue(key, value, oldValue, newValue *yaml.Node) *yaml.Node {
	newValue.HeadComment, newValue.LineComment, newValue.FootComment = value.HeadComment, value.LineComment, value.FootComment
	if newValue.Kind != yaml.SequenceNode || value.Kind != yaml.SequenceNode {
		return newValue
	}
	if len(value.Content) > 0 && len(newValue.Content) > 0 {
		newValue.Style = value.Style
	}
	// A comment on the field's line belongs to the name if the entries start on the next line, and to the list if not.
	comment := key.LineComment + value.LineComment
	key.LineComment, newValue.LineComment = "", comment
	if newValue.Style&yaml.FlowStyle == 0 && len(newValue.Content) > 0 {
		key.LineComment, newValue.LineComment = comment, ""
	}

	// Entries without a value aren't read, so the lists can only be matched if they are equally long.
	if len(value.Content) != len(oldValue.Content) {
		return newValue
	}
	used := make([]bool, len(value.Content))
	for i, entry := range newValue.Content {
		for j, oldEntry := range oldValue.Content {
			if !used[j] && sameYAML(oldEntry, entry) {
				newValue.Content[i], used[j] = value.Content[j], true
				break
			}
		}
	}
	return newValue
}

// manifestField returns the key and value of a field, or nil if the mapping doesn't have it.
func manifestField(mapping *yaml.Node, name string) (key, value *yaml.Node) {
	if i := fieldIndex(mapping, name); i >= 0 {
		return mapping.Content[i], mapping.Content[i+1]
	}
	return nil, nil
}

func fieldIndex(mapping *yaml.Node, name string) int {
	for i := 0; i+1 < len(mapping.Content); i += 2 {
		if mapping.Content[i].Value == name {
			return i
		}
	}
	return -1
}

// sameYAML reports whether two values from serializeManifest are the same. Either can be nil.
func sameYAML(a, b *yaml.Node) bool {
	if a == nil || b == nil {
		return a == b
	}
	return a.Kind == b.Kind && a.Tag == b.Tag && a.Value == b.Value && slices.EqualFunc(a.Content, b.Content, sameYAML)
}

// blockIndent returns how many spaces a file indents its lists with, or 2 if it has none that are indented.
func blockIndent(root *yaml.Node) int {
	for i := 1; i < len(root.Content); i += 2 {
		value := root.Content[i]
		if value.Kind == yaml.SequenceNode && value.Style&yaml.FlowStyle == 0 && value.Column > root.Column {
			return value.Column - root.Column
		}
	}
	return defaultManifestIndent
}

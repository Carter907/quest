// Package guiderefs edits the lists of guides in quiz and curriculum files.
package guiderefs

import (
	"bytes"
	"strings"

	"gopkg.in/yaml.v3"
)

// Remove returns a YAML file without a guide's entries in the lists that findLists returns, while preserving comments
// and style. An entry is a name, or a mapping with an id. It returns nil if there is nothing to remove.
func Remove(data []byte, guideID string, findLists func(root *yaml.Node) []*yaml.Node) ([]byte, error) {
	var doc yaml.Node
	if err := yaml.Unmarshal(data, &doc); err != nil {
		return nil, err
	}
	if len(doc.Content) == 0 {
		return nil, nil
	}

	removed := false
	for _, list := range findLists(doc.Content[0]) {
		if list == nil || list.Kind != yaml.SequenceNode {
			continue
		}
		kept := make([]*yaml.Node, 0, len(list.Content))
		for _, entry := range list.Content {
			if names(entry, guideID) {
				removed = true
			} else {
				kept = append(kept, entry)
			}
		}
		list.Content = kept
	}
	if !removed {
		return nil, nil
	}

	var buf bytes.Buffer
	enc := yaml.NewEncoder(&buf)
	enc.SetIndent(2)
	if err := enc.Encode(&doc); err != nil {
		return nil, err
	}
	if err := enc.Close(); err != nil {
		return nil, err
	}
	// The file is no longer readable if an alias elsewhere needs an anchor in a removed entry.
	if err := yaml.Unmarshal(buf.Bytes(), new(yaml.Node)); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func names(entry *yaml.Node, guideID string) bool {
	if entry.Kind == yaml.AliasNode {
		entry = entry.Alias
	}
	if entry.Kind == yaml.MappingNode {
		for i := 0; i+1 < len(entry.Content); i += 2 {
			if entry.Content[i].Value == "id" {
				return names(entry.Content[i+1], guideID)
			}
		}
		return false
	}
	return entry.Kind == yaml.ScalarNode && strings.TrimSpace(entry.Value) == guideID
}

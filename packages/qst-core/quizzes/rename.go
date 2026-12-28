package quizzes

import (
	"bytes"
	"fmt"
	"os"
	"strings"

	"gopkg.in/yaml.v3"
)

// RenameGuideRefs rewrites a guide's name in the related_guides and questions of quizzes/*.yaml while preserving YAML
// comments and style. It returns the number of names changed.
func RenameGuideRefs(dirPath string, oldID string, newID string) (int, error) {
	total := 0
	err := walkQuizFiles(dirPath, func(path string) error {
		data, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		var doc yaml.Node
		if err := yaml.Unmarshal(data, &doc); err != nil {
			return fmt.Errorf("failed to parse quiz YAML %s: %w", path, err)
		}
		updated := renameGuideInYAMLDoc(&doc, oldID, newID)
		if updated == 0 {
			return nil
		}

		var buf bytes.Buffer
		enc := yaml.NewEncoder(&buf)
		enc.SetIndent(2)
		if err := enc.Encode(&doc); err != nil {
			return err
		}
		if err := enc.Close(); err != nil {
			return err
		}
		if err := os.WriteFile(path, buf.Bytes(), 0o644); err != nil {
			return err
		}
		total += updated
		return nil
	})
	return total, err
}

func renameGuideInYAMLDoc(doc *yaml.Node, oldID string, newID string) int {
	if len(doc.Content) == 0 {
		return 0
	}
	root := doc.Content[0]
	updated := 0
	rename := func(n *yaml.Node) {
		if n != nil && n.Kind == yaml.ScalarNode && strings.TrimSpace(n.Value) == oldID {
			n.Value = newID
			updated++
		}
	}
	if guides := findMappingValue(root, "related_guides"); guides != nil && guides.Kind == yaml.SequenceNode {
		for _, guide := range guides.Content {
			rename(guide)
		}
	}
	if items := findMappingValue(root, "items"); items != nil && items.Kind == yaml.SequenceNode {
		for _, item := range items.Content {
			rename(findMappingValue(item, "guide_id"))
		}
	}
	return updated
}

func findMappingValue(mapping *yaml.Node, key string) *yaml.Node {
	if mapping.Kind != yaml.MappingNode {
		return nil
	}
	for i := 0; i+1 < len(mapping.Content); i += 2 {
		if mapping.Content[i].Value == key {
			return mapping.Content[i+1]
		}
	}
	return nil
}

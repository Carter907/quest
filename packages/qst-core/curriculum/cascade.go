package curriculum

import (
	"bytes"
	"fmt"
	"os"
	"strings"

	"github.com/Carter907/quest/packages/qst-core/internal/atomicfile"
	"github.com/Carter907/quest/packages/qst-core/internal/guiderefs"

	"gopkg.in/yaml.v3"
)

type GuideRefImpactDTO struct {
	CurriculumID    string `json:"curriculum_id"`
	CurriculumTitle string `json:"curriculum_title"`
	UnitID          string `json:"unit_id"`
	UnitTitle       string `json:"unit_title"`
	FilePath        string `json:"file_path"`
}

// FindGuideRefs locates all curriculum unit references to guideID across <dirPath>/curriculums/.
func FindGuideRefs(dirPath string, guideID string) ([]GuideRefImpactDTO, error) {
	all, err := loadAllParsed(dirPath)
	if err != nil {
		return nil, err
	}

	refs := make([]GuideRefImpactDTO, 0)
	for _, p := range all {
		for ui, u := range p.raw.Units {
			unitID := strings.TrimSpace(u.ID)
			if unitID == "" {
				unitID = fmt.Sprintf("unit-%d", ui+1)
			}
			unitTitle := strings.TrimSpace(u.Title)
			if unitTitle == "" {
				unitTitle = unitID
			}
			for _, g := range u.Guides {
				if strings.TrimSpace(g.ID) == guideID {
					refs = append(refs, GuideRefImpactDTO{
						CurriculumID:    p.id,
						CurriculumTitle: strings.TrimSpace(p.raw.Title),
						UnitID:          unitID,
						UnitTitle:       unitTitle,
						FilePath:        p.filePath,
					})
					break
				}
			}
		}
	}
	return refs, nil
}

// PlanGuideRemoval returns the new contents, by path, of the curriculums whose units list guideID. It writes nothing.
func PlanGuideRemoval(dirPath string, guideID string) (map[string][]byte, error) {
	return planRemoval(dirPath, "guides", guideID)
}

// PlanQuizRemoval is PlanGuideRemoval for a quiz.
func PlanQuizRemoval(dirPath string, quizID string) (map[string][]byte, error) {
	return planRemoval(dirPath, "quizzes", quizID)
}

// planRemoval removes an ID from one of the lists in each unit, "guides" or "quizzes".
func planRemoval(dirPath string, list string, id string) (map[string][]byte, error) {
	all, err := loadAllParsed(dirPath)
	if err != nil {
		return nil, err
	}

	files := make(map[string][]byte)
	for _, p := range all {
		data, err := os.ReadFile(p.filePath)
		if err != nil {
			return nil, err
		}
		updated, err := guiderefs.Remove(data, id, func(root *yaml.Node) []*yaml.Node {
			var lists []*yaml.Node
			if units := findMappingValue(root, "units"); units != nil && units.Kind == yaml.SequenceNode {
				for _, unit := range units.Content {
					lists = append(lists, findMappingValue(unit, list))
				}
			}
			return lists
		})
		if err != nil {
			return nil, fmt.Errorf("failed to remove an entry from curriculum %s: %w", p.filePath, err)
		}
		if updated != nil {
			files[p.filePath] = updated
		}
	}
	return files, nil
}

// RenameGuideRefs rewrites matching guide references in curriculums/*.yaml while preserving YAML comments and style.
// The caller must hold the graph's lock.
func RenameGuideRefs(dirPath string, oldID string, newID string) (int, error) {
	return renameRefs(dirPath, "guides", oldID, newID)
}

// RenameQuizRefs is RenameGuideRefs for a quiz.
func RenameQuizRefs(dirPath string, oldID string, newID string) (int, error) {
	return renameRefs(dirPath, "quizzes", oldID, newID)
}

func renameRefs(dirPath string, list string, oldID string, newID string) (int, error) {
	files, updated, err := planRename(dirPath, list, oldID, newID)
	if err != nil {
		return 0, err
	}
	return updated, atomicfile.WriteAll(files)
}

// PlanGuideRename returns the new contents, by path, of the curriculums that RenameGuideRefs would change. It writes
// nothing.
func PlanGuideRename(dirPath string, oldID string, newID string) (map[string][]byte, error) {
	files, _, err := planRename(dirPath, "guides", oldID, newID)
	return files, err
}

func planRename(dirPath string, list string, oldID string, newID string) (map[string][]byte, int, error) {
	all, err := loadAllParsed(dirPath)
	if err != nil {
		return nil, 0, err
	}

	files := make(map[string][]byte)
	totalUpdated := 0
	for _, p := range all {
		data, err := os.ReadFile(p.filePath)
		if err != nil {
			return nil, 0, err
		}

		var doc yaml.Node
		if err := yaml.Unmarshal(data, &doc); err != nil {
			return nil, 0, fmt.Errorf("failed to parse curriculum YAML %s: %w", p.filePath, err)
		}

		updatedInFile := renameInYAMLDoc(&doc, list, oldID, newID)
		if updatedInFile == 0 {
			continue
		}

		var buf bytes.Buffer
		enc := yaml.NewEncoder(&buf)
		enc.SetIndent(2)
		if err := enc.Encode(&doc); err != nil {
			_ = enc.Close()
			return nil, 0, err
		}
		if err := enc.Close(); err != nil {
			return nil, 0, err
		}

		files[p.filePath] = buf.Bytes()
		totalUpdated += updatedInFile
	}

	return files, totalUpdated, nil
}

func renameInYAMLDoc(doc *yaml.Node, list string, oldID string, newID string) int {
	if doc == nil {
		return 0
	}
	root := doc
	if root.Kind == yaml.DocumentNode && len(root.Content) > 0 {
		root = root.Content[0]
	}
	if root.Kind != yaml.MappingNode {
		return 0
	}

	unitsNode := findMappingValue(root, "units")
	if unitsNode == nil || unitsNode.Kind != yaml.SequenceNode {
		return 0
	}

	updated := 0
	for _, unitNode := range unitsNode.Content {
		if unitNode.Kind != yaml.MappingNode {
			continue
		}
		listNode := findMappingValue(unitNode, list)
		if listNode == nil || listNode.Kind != yaml.SequenceNode {
			continue
		}
		for _, entry := range listNode.Content {
			switch entry.Kind {
			case yaml.ScalarNode:
				if strings.TrimSpace(entry.Value) == oldID {
					entry.Value = newID
					updated++
				}
			case yaml.MappingNode:
				if idNode := findMappingValue(entry, "id"); idNode != nil && idNode.Kind == yaml.ScalarNode {
					if strings.TrimSpace(idNode.Value) == oldID {
						idNode.Value = newID
						updated++
					}
				}
			}
		}
	}
	return updated
}

func findMappingValue(mapping *yaml.Node, key string) *yaml.Node {
	if mapping == nil || mapping.Kind != yaml.MappingNode {
		return nil
	}
	for i := 0; i+1 < len(mapping.Content); i += 2 {
		if mapping.Content[i].Value == key {
			return mapping.Content[i+1]
		}
	}
	return nil
}

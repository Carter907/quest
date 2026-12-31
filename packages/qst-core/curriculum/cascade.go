package curriculum

import (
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
		updated, err := guiderefs.Remove(data, id, list, func(root *yaml.Node) []*yaml.Node {
			return guiderefs.Entries(guiderefs.Field(root, "units"))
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

// RenameGuideRefs changes a guide's name in the units of curriculums/*.yaml, and keeps the rest of each file as it is.
// It returns the number of names changed.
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

		updated, count, err := guiderefs.Rename(data, oldID, newID, func(root *yaml.Node) []*yaml.Node {
			return namesInUnits(root, list)
		})
		if err != nil {
			return nil, 0, fmt.Errorf("failed to rename an entry in curriculum %s: %w", p.filePath, err)
		}
		if count > 0 {
			files[p.filePath] = updated
			totalUpdated += count
		}
	}

	return files, totalUpdated, nil
}

// namesInUnits returns the names in one of the lists in each unit. An entry is a name, or a mapping with an id.
func namesInUnits(root *yaml.Node, list string) []*yaml.Node {
	var names []*yaml.Node
	for _, unit := range guiderefs.Entries(guiderefs.Field(root, "units")) {
		for _, entry := range guiderefs.Entries(guiderefs.Field(unit, list)) {
			if entry.Kind == yaml.MappingNode {
				entry = guiderefs.Field(entry, "id")
			}
			names = append(names, entry)
		}
	}
	return names
}

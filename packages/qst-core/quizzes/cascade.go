package quizzes

import (
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/Carter907/quest/packages/qst-core/internal/atomicfile"
	"github.com/Carter907/quest/packages/qst-core/internal/guiderefs"

	"gopkg.in/yaml.v3"
)

// GuideRefImpactDTO describes how a quiz names a guide.
type GuideRefImpactDTO struct {
	QuizTitle     string `json:"quiz_title"`
	FilePath      string `json:"file_path"`
	Related       bool   `json:"related"`        // listed in related_guides
	QuestionCount int    `json:"question_count"` // questions in the quiz with this guide_id
}

// FindGuideRefs locates the quizzes that name guideID.
func FindGuideRefs(dirPath string, guideID string) ([]GuideRefImpactDTO, error) {
	refs := make([]GuideRefImpactDTO, 0)
	err := walkQuizFiles(dirPath, func(path string) error {
		data, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		var raw standaloneQuizFile
		if err := yaml.Unmarshal(data, &raw); err != nil {
			return fmt.Errorf("failed to parse quiz %s: %w", path, err)
		}
		ref := GuideRefImpactDTO{QuizTitle: strings.TrimSpace(raw.Title), FilePath: path}
		if ref.QuizTitle == "" {
			ref.QuizTitle = strings.TrimSuffix(filepath.Base(path), filepath.Ext(path))
		}
		for _, id := range raw.RelatedGuides {
			if strings.TrimSpace(id) == guideID {
				ref.Related = true
			}
		}
		for _, item := range raw.Items {
			if strings.TrimSpace(item.GuideID) == guideID {
				ref.QuestionCount++
			}
		}
		if ref.Related || ref.QuestionCount > 0 {
			refs = append(refs, ref)
		}
		return nil
	})
	return refs, err
}

// PlanGuideRemoval returns the new contents, by path, of the quizzes that list guideID in related_guides. It writes
// nothing. Questions keep their guide_id, because removing them would change the quiz.
func PlanGuideRemoval(dirPath string, guideID string) (map[string][]byte, error) {
	files := make(map[string][]byte)
	err := walkQuizFiles(dirPath, func(path string) error {
		data, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		updated, err := guiderefs.Remove(data, guideID, "related_guides", func(root *yaml.Node) []*yaml.Node {
			return []*yaml.Node{root}
		})
		if err != nil {
			return fmt.Errorf("failed to remove guide from quiz %s: %w", path, err)
		}
		if updated != nil {
			files[path] = updated
		}
		return nil
	})
	return files, err
}

// RenameGuideRefs changes a guide's name in the related_guides and questions of quizzes/*.yaml, and keeps the rest of
// each file as it is. It returns the number of names changed.
// The caller must hold the graph's lock.
func RenameGuideRefs(dirPath string, oldID string, newID string) (int, error) {
	files, total, err := planRename(dirPath, oldID, newID)
	if err != nil {
		return 0, err
	}
	return total, atomicfile.WriteAll(files)
}

// PlanGuideRename returns the new contents, by path, of the quizzes that RenameGuideRefs would change. It writes nothing.
func PlanGuideRename(dirPath string, oldID string, newID string) (map[string][]byte, error) {
	files, _, err := planRename(dirPath, oldID, newID)
	return files, err
}

func planRename(dirPath string, oldID string, newID string) (map[string][]byte, int, error) {
	files := make(map[string][]byte)
	total := 0
	err := walkQuizFiles(dirPath, func(path string) error {
		data, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		updated, count, err := guiderefs.Rename(data, oldID, newID, guideNames)
		if err != nil {
			return fmt.Errorf("failed to rename guide in quiz %s: %w", path, err)
		}
		if count > 0 {
			files[path] = updated
			total += count
		}
		return nil
	})
	return files, total, err
}

// guideNames returns the values in a quiz that name a guide. A question without a guide_id adds nil.
func guideNames(root *yaml.Node) []*yaml.Node {
	names := slices.Clone(guiderefs.Entries(guiderefs.Field(root, "related_guides")))
	for _, item := range guiderefs.Entries(guiderefs.Field(root, "items")) {
		names = append(names, guiderefs.Field(item, "guide_id"))
	}
	return names
}

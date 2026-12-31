package quizzes

import (
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/Carter907/quest/packages/qst-core/internal/atomicfile"
	"github.com/Carter907/quest/packages/qst-core/internal/graphlock"
	"github.com/Carter907/quest/packages/qst-core/internal/guiderefs"
	"github.com/Carter907/quest/packages/qst-core/internal/studyfile"
	"github.com/Carter907/quest/packages/qst-core/quiz"
	"github.com/Carter907/quest/packages/qst-core/revision"

	"gopkg.in/yaml.v3"
)

// QuizInputDTO holds the content of a quiz to create or save.
type QuizInputDTO struct {
	ID            string             `json:"id"` // used by Create; Save keeps the current one
	Title         string             `json:"title"`
	Description   string             `json:"description"`
	Tags          []string           `json:"tags"`
	RelatedGuides []string           `json:"related_guides"`
	Items         []quiz.QuizItemDTO `json:"items"`
	BaseRevision  string             `json:"base_revision,omitempty"` // the Revision this edit started from, used by Save
}

type CreateQuizRequest struct {
	FolderPath string       `json:"folder_path"`
	Quiz       QuizInputDTO `json:"quiz"`
}

type yamlQuizDoc struct {
	ID            string      `yaml:"id"`
	Title         string      `yaml:"title"`
	Description   string      `yaml:"description,omitempty"`
	Tags          []string    `yaml:"tags,omitempty"`
	RelatedGuides []string    `yaml:"related_guides,omitempty"`
	Items         []yaml.Node `yaml:"items"`
}

// Create validates and writes a new quiz under <dirPath>/quizzes/.
func Create(dirPath string, req CreateQuizRequest) (*StandaloneQuizDetailDTO, error) {
	unlock, err := graphlock.Lock(dirPath)
	if err != nil {
		return nil, err
	}
	defer unlock()

	id, err := studyfile.ValidateID("quiz", req.Quiz.ID)
	if err != nil {
		return nil, err
	}
	all, err := loadAll(dirPath)
	if err != nil {
		return nil, err
	}
	for _, q := range all {
		if strings.EqualFold(q.ID, id) {
			return nil, fmt.Errorf("a quiz with id %q already exists", q.ID)
		}
	}

	path, err := studyfile.Path(quizzesDir(dirPath), req.FolderPath, id)
	if err != nil {
		return nil, err
	}
	if _, err := os.Stat(path); err == nil {
		return nil, fmt.Errorf("file %s already exists", filepath.Base(path))
	}
	return write(dirPath, path, id, req.Quiz)
}

// Save replaces an existing quiz's content, and keeps its ID and file path. It returns revision.ErrChanged if
// BaseRevision is set and the quiz has changed since. YAML comments in the file are lost.
func Save(dirPath string, quizID string, input QuizInputDTO) (*StandaloneQuizDetailDTO, error) {
	unlock, err := graphlock.Lock(dirPath)
	if err != nil {
		return nil, err
	}
	defer unlock()

	existing, err := Get(dirPath, quizID)
	if err != nil {
		return nil, err
	}
	if err := revision.Check(input.BaseRevision, existing.Revision); err != nil {
		return nil, fmt.Errorf("quiz %q %w", quizID, err)
	}
	return write(dirPath, existing.FilePath, existing.ID, input)
}

// Rename changes a quiz's ID and file name. Its questions keep their IDs, even ones numbered from the quiz's old ID.
// The caller must hold the graph's lock, and update the quiz's progress and the curriculums that list it.
func Rename(dirPath string, oldID string, newID string) error {
	newID, err := studyfile.ValidateID("quiz", newID)
	if err != nil {
		return err
	}
	all, err := loadAll(dirPath)
	if err != nil {
		return err
	}
	index := slices.IndexFunc(all, func(q StandaloneQuizDetailDTO) bool { return q.ID == oldID })
	if index < 0 {
		return fmt.Errorf("quiz %q not found", oldID)
	}
	old := all[index]
	if newID == oldID {
		return fmt.Errorf("quiz %q already has that id", oldID)
	}
	for _, q := range all {
		if q.ID != oldID && strings.EqualFold(q.ID, newID) {
			return fmt.Errorf("a quiz with id %q already exists", q.ID)
		}
	}
	path, err := studyfile.Path(quizzesDir(dirPath), old.FolderPath, newID)
	if err != nil {
		return err
	}

	data, err := os.ReadFile(old.FilePath)
	if err != nil {
		return err
	}
	data, err = guiderefs.SetIDs(data, func(root *yaml.Node) []guiderefs.NewID {
		ids := []guiderefs.NewID{{Mapping: root, ID: newID}}
		next := 0
		for _, item := range guiderefs.Entries(guiderefs.Field(root, "items")) {
			if item.Tag == "!!null" || next == len(old.Items) {
				continue // loading skips empty entries
			}
			if item.Kind == yaml.MappingNode {
				ids = append(ids, guiderefs.NewID{Mapping: item, ID: old.Items[next].ID})
			}
			next++
		}
		return ids
	})
	if err != nil {
		return err
	}
	renamed, err := parseQuiz(quizzesDir(dirPath), path, data)
	if err != nil {
		return err
	}
	if !slices.EqualFunc(renamed.Items, old.Items, func(a, b quiz.QuizItemDTO) bool { return a.ID == b.ID }) {
		return fmt.Errorf("quiz %q has questions without an id, so give them one first", oldID)
	}
	return studyfile.Rename(old.FilePath, path, data)
}

// Delete deletes a quiz's file.
// The caller must hold the graph's lock, and update the quiz's progress and the curriculums that list it.
func Delete(dirPath string, quizID string) error {
	existing, err := Get(dirPath, quizID)
	if err != nil {
		return err
	}
	return os.Remove(existing.FilePath)
}

func write(dirPath string, path string, id string, input QuizInputDTO) (*StandaloneQuizDetailDTO, error) {
	doc, err := buildYAMLDoc(id, input)
	if err != nil {
		return nil, err
	}
	data, err := studyfile.Encode(doc)
	if err != nil {
		return nil, err
	}
	// Load it the way it will be read back, so a quiz that can't be opened is never written.
	saved, err := parseQuiz(quizzesDir(dirPath), path, data)
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return nil, err
	}
	if err := atomicfile.Write(path, data); err != nil {
		return nil, err
	}
	return saved, nil
}

func buildYAMLDoc(id string, input QuizInputDTO) (*yamlQuizDoc, error) {
	title := strings.TrimSpace(input.Title)
	if title == "" {
		return nil, fmt.Errorf("quiz title cannot be empty")
	}
	if len(input.Items) == 0 {
		return nil, fmt.Errorf("quiz %q needs at least one question", id)
	}

	items := make([]yaml.Node, len(input.Items))
	for i, item := range input.Items {
		// Loading would number it by position, and moving it later would lose its saved progress.
		if strings.TrimSpace(item.ID) == "" {
			return nil, fmt.Errorf("quiz %q: question %d needs an id", id, i+1)
		}
		if err := items[i].Encode(item); err != nil {
			return nil, err
		}
		dropEmptyGuideFields(&items[i])
	}
	return &yamlQuizDoc{
		ID:            id,
		Title:         title,
		Description:   strings.TrimSpace(input.Description),
		Tags:          trimList(input.Tags),
		RelatedGuides: trimList(input.RelatedGuides),
		Items:         items,
	}, nil
}

// dropEmptyGuideFields removes the fields that items.yaml always writes but quiz questions rarely use.
func dropEmptyGuideFields(item *yaml.Node) {
	kept := item.Content[:0]
	for i := 0; i+1 < len(item.Content); i += 2 {
		key, value := item.Content[i], item.Content[i+1]
		if value.Value == "" && slices.Contains([]string{"guide_id", "segment", "scope"}, key.Value) {
			continue
		}
		kept = append(kept, key, value)
	}
	item.Content = kept
}

func trimList(list []string) []string {
	out := make([]string, 0, len(list))
	for _, s := range list {
		if s = strings.TrimSpace(s); s != "" {
			out = append(out, s)
		}
	}
	return out
}

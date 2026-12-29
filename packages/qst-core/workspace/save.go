package workspace

import (
	"errors"
	"fmt"
	"strings"

	"github.com/Carter907/quest/packages/qst-core/curriculum"
	"github.com/Carter907/quest/packages/qst-core/graph"
	"github.com/Carter907/quest/packages/qst-core/quiz"
	"github.com/Carter907/quest/packages/qst-core/quizzes"
)

// The functions here save only content that Check finds no errors in. The packages they call are more forgiving: they
// quietly correct or leave out what they can't use, which would hide a mistake from whoever wrote it.

// split returns one error that names every error in issues, and the messages of the warnings.
func split(issues []graph.ValidationIssueDTO) (warnings []string, err error) {
	var problems []string
	for _, issue := range issues {
		if issue.Severity == "error" {
			problems = append(problems, issue.Message)
		} else {
			warnings = append(warnings, issue.Message)
		}
	}
	if len(problems) > 0 {
		return nil, errors.New("nothing was saved:\n- " + strings.Join(problems, "\n- "))
	}
	return warnings, nil
}

// SaveQuestions creates and updates questions in items.yaml. If one can't be saved, none are.
func SaveQuestions(dirPath string, edits []quiz.ItemEdit) (warnings []string, err error) {
	if warnings, err = checkEdits(dirPath, edits); err != nil {
		return nil, err
	}
	return warnings, quiz.SaveItems(dirPath, edits)
}

// SaveQuestion creates or updates one question with the same rules as SaveQuestions, and returns its new revision.
func SaveQuestion(dirPath string, edit quiz.ItemEdit) (revision string, err error) {
	if _, err := checkEdits(dirPath, []quiz.ItemEdit{edit}); err != nil {
		return "", err
	}
	return quiz.SaveEditableItem(dirPath, edit)
}

func checkEdits(dirPath string, edits []quiz.ItemEdit) (warnings []string, err error) {
	snap, err := graph.LoadSnapshot(dirPath)
	if err != nil {
		return nil, err
	}
	var issues []graph.ValidationIssueDTO
	add := func(severity string, code string, guideID string, format string, args ...any) {
		issues = append(issues, graph.ValidationIssueDTO{Severity: severity, Code: code, GuideID: guideID, Message: fmt.Sprintf(format, args...)})
	}
	for i, edit := range edits {
		item := edit.Item
		label := fmt.Sprintf("question %q", item.ID)
		if strings.TrimSpace(item.ID) == "" {
			add("error", "question_missing_id", item.GuideID, "question %d has no id", i+1)
		}
		checkQuestion(label, item, snap.Guides, add)
		if guide, ok := snap.Guides[item.GuideID]; ok {
			if problem := graph.QuestionSegmentProblem(guide, item.Segment); problem != "" {
				add("error", "question_invalid_segment", item.GuideID, "%s: %s", label, problem)
			}
		}
	}
	return split(issues)
}

// SaveQuiz creates a quiz in folderPath if BaseRevision is empty, or edits the one it came from.
func SaveQuiz(dirPath string, folderPath string, input quizzes.QuizInputDTO) (saved *quizzes.StandaloneQuizDetailDTO, warnings []string, err error) {
	snap, err := graph.LoadSnapshot(dirPath)
	if err != nil {
		return nil, nil, err
	}
	if warnings, err = split(quizzes.CheckInput(input, snap.Guides)); err != nil {
		return nil, nil, err
	}
	if input.BaseRevision == "" {
		saved, err = quizzes.Create(dirPath, quizzes.CreateQuizRequest{FolderPath: folderPath, Quiz: input})
	} else {
		saved, err = quizzes.Save(dirPath, input.ID, input)
	}
	return saved, warnings, err
}

// SaveCurriculum creates a curriculum in folderPath if BaseRevision is empty, or edits the one it came from.
func SaveCurriculum(dirPath string, folderPath string, input curriculum.CurriculumInputDTO) (saved *curriculum.CurriculumDetailDTO, warnings []string, err error) {
	snap, err := graph.LoadSnapshot(dirPath)
	if err != nil {
		return nil, nil, err
	}
	quizIDs, _, err := quizzes.Check(dirPath, snap.Guides)
	if err != nil {
		return nil, nil, err
	}
	issues, err := curriculum.CheckInput(dirPath, input, snap.Guides, quizIDs)
	if err != nil {
		return nil, nil, err
	}
	if input.BaseRevision != "" {
		if err := allowSavedMaterials(dirPath, input.ID, issues); err != nil {
			return nil, nil, err
		}
	}
	if warnings, err = split(issues); err != nil {
		return nil, nil, err
	}
	if input.BaseRevision == "" {
		saved, err = curriculum.Create(dirPath, curriculum.CreateCurriculumRequest{FolderPath: folderPath, Curriculum: input})
	} else {
		saved, err = curriculum.Save(dirPath, input.ID, input)
	}
	return saved, warnings, err
}

// allowSavedMaterials turns errors about materials that the saved curriculum already lists into warnings. Materials are
// often private, so someone else's copy of the graph lacks them, and that shouldn't stop other edits.
func allowSavedMaterials(dirPath string, curriculumID string, issues []graph.ValidationIssueDTO) error {
	saved, err := curriculum.GetInput(dirPath, curriculumID)
	if err != nil {
		return err
	}
	paths := make(map[string]bool)
	for _, unit := range saved.Units {
		for _, material := range unit.Materials {
			paths[fmt.Sprintf("material %q ", material.Path)] = true
		}
	}
	for i, issue := range issues {
		if issue.Code != "curriculum_invalid_material" {
			continue
		}
		for path := range paths {
			if strings.Contains(issue.Message, path) {
				issues[i].Severity = "warning"
			}
		}
	}
	return nil
}

package workspace

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/Carter907/quest/packages/qst-core/curriculum"
	"github.com/Carter907/quest/packages/qst-core/graph"
	"github.com/Carter907/quest/packages/qst-core/internal/studyfile"
	"github.com/Carter907/quest/packages/qst-core/quiz"
	"github.com/Carter907/quest/packages/qst-core/quizzes"

	"gopkg.in/yaml.v3"
)

// Check runs graph.Validate's checks, and also checks every question, quiz and curriculum. It only reads, and it reports
// problems that loading tolerates or corrects without saying so.
func Check(dirPath string) (*graph.ValidationResultDTO, error) {
	snap, err := graph.LoadSnapshot(dirPath)
	if err != nil {
		return nil, err
	}
	res := graph.AddQuestionIssues(dirPath, snap.Guides, graph.ValidateSnapshot(snap.Manifest, snap.Guides, snap.ExtraIssues))
	for i := range res.Issues {
		// This is a warning elsewhere so that editing a guide is never blocked, but the question is broken.
		if res.Issues[i].Code == "question_invalid_segment" {
			res.Issues[i].Severity = "error"
		}
	}

	issues, err := checkQuestions(dirPath, snap.Guides)
	if err != nil {
		return nil, err
	}
	quizIDs, quizIssues, err := quizzes.Check(dirPath, snap.Guides)
	if err != nil {
		return nil, err
	}
	curriculumIssues, err := curriculum.Check(dirPath, snap.Guides, quizIDs)
	if err != nil {
		return nil, err
	}
	res = graph.AddIssues(res, append(append(issues, quizIssues...), curriculumIssues...))
	return &res, nil
}

// checkQuestions checks items.yaml, apart from segments, which graph.AddQuestionIssues checks.
func checkQuestions(dirPath string, guides map[string]graph.GuideDetailDTO) ([]graph.ValidationIssueDTO, error) {
	data, err := os.ReadFile(filepath.Join(dirPath, "items.yaml"))
	if os.IsNotExist(err) {
		return nil, nil
	} else if err != nil {
		return nil, err
	}

	var issues []graph.ValidationIssueDTO
	add := func(severity string, code string, guideID string, format string, args ...any) {
		issues = append(issues, graph.ValidationIssueDTO{
			Severity: severity, Code: code, GuideID: guideID, Field: "questions",
			Message: "items.yaml: " + fmt.Sprintf(format, args...),
		})
	}
	var bank quiz.QuizBankFile
	if err := yaml.Unmarshal(data, &bank); err != nil {
		add("error", "questions_unreadable", "", "%v", err)
		return issues, nil
	}
	if bank.Items == nil {
		add("error", "questions_unreadable", "", "needs a top-level 'items' list")
		return issues, nil
	}

	if studyfile.HasSecondDocument(data) {
		add("error", "question_second_document", "", "a second YAML document is ignored, so remove the --- that starts it")
	}
	for _, line := range studyfile.EmptyEntries(data) {
		add("error", "question_empty_entry", "", "the list entry on line %d is empty", line)
	}
	seen := make(map[string]bool, len(bank.Items))
	for i, item := range bank.Items {
		id := strings.TrimSpace(item.ID)
		label := fmt.Sprintf("question %q", id)
		if id == "" {
			label = fmt.Sprintf("question %d", i+1)
			add("error", "question_missing_id", item.GuideID, "%s has no id", label)
		} else if seen[id] {
			add("error", "question_duplicate_id", item.GuideID, "%s appears more than once", label)
		}
		seen[id] = true

		checkQuestion(label, item, guides, add)
	}
	return issues, nil
}

// checkQuestion checks one question's content, guide and scope, but not its segment.
func checkQuestion(label string, item quiz.QuizItemDTO, guides map[string]graph.GuideDetailDTO, add func(severity string, code string, guideID string, format string, args ...any)) {
	problems, warnings := quiz.Check(item)
	for _, p := range problems {
		add("error", "question_invalid", item.GuideID, "%s: %s", label, p)
	}
	for _, w := range warnings {
		add("warning", "question_no_solution", item.GuideID, "%s: %s", label, w)
	}

	guide, ok := guides[item.GuideID]
	if !ok {
		add("error", "question_unknown_guide", item.GuideID, "%s: guide %q doesn't exist", label, item.GuideID)
		return
	}
	// A question without a scope uses its guide's.
	scope, guideScope := strings.TrimSpace(item.Scope), strings.TrimSpace(guide.Scope)
	if scope != "" && scope != guideScope && guide.ParseError == "" {
		add("error", "question_scope_mismatch", item.GuideID, "%s: scope %q differs from its guide's scope %q", label, scope, guideScope)
	}
}

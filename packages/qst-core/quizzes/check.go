package quizzes

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/Carter907/quest/packages/qst-core/graph"
	"github.com/Carter907/quest/packages/qst-core/internal/studyfile"
	"github.com/Carter907/quest/packages/qst-core/quiz"

	"gopkg.in/yaml.v3"
)

// Check looks for problems in every quiz file, and also returns the IDs of the quizzes it could read. Unlike LoadAll, it
// doesn't stop at the first problem.
func Check(dirPath string, guides map[string]graph.GuideDetailDTO) (map[string]bool, []graph.ValidationIssueDTO, error) {
	rootDir := quizzesDir(dirPath)
	files, markdown, err := studyfile.Files(rootDir)
	if err != nil {
		return nil, nil, err
	}

	var issues []graph.ValidationIssueDTO
	add := func(severity string, code string, path string, format string, args ...any) {
		rel, err := filepath.Rel(dirPath, path)
		if err != nil {
			rel = path
		}
		issues = append(issues, graph.ValidationIssueDTO{
			Severity: severity, Code: code, Field: "quizzes",
			Message: filepath.ToSlash(rel) + ": " + fmt.Sprintf(format, args...),
		})
	}
	for _, path := range markdown {
		add("error", "quiz_stray_markdown", path, "move Markdown files out of quizzes/")
	}

	ids := make(map[string]bool, len(files))
	for _, path := range files {
		data, err := os.ReadFile(path)
		if err != nil {
			return nil, nil, err
		}
		var raw standaloneQuizFile
		if err := yaml.Unmarshal(data, &raw); err != nil {
			add("error", "quiz_unreadable", path, "%v", err)
			continue
		}
		if studyfile.HasSecondDocument(data) {
			add("error", "quiz_second_document", path, "a second YAML document is ignored, so remove the --- that starts it")
		}
		for _, line := range studyfile.EmptyEntries(data) {
			add("error", "quiz_empty_entry", path, "the list entry on line %d is empty", line)
		}
		id := strings.TrimSpace(raw.ID)
		if id == "" {
			id = studyfile.DefaultID(rootDir, path)
		}
		if ids[id] {
			add("error", "quiz_duplicate_id", path, "quiz ID %q is already used by another file", id)
		}
		ids[id] = true

		checkContent(raw, guides, func(severity string, code string, format string, args ...any) {
			add(severity, code, path, format, args...)
		})
	}
	return ids, issues, nil
}

// CheckInput looks for the same problems in a quiz that isn't saved yet.
func CheckInput(input QuizInputDTO, guides map[string]graph.GuideDetailDTO) []graph.ValidationIssueDTO {
	var issues []graph.ValidationIssueDTO
	checkContent(standaloneQuizFile{RelatedGuides: input.RelatedGuides, Items: input.Items}, guides,
		func(severity string, code string, format string, args ...any) {
			issues = append(issues, graph.ValidationIssueDTO{
				Severity: severity, Code: code, Field: "quizzes", Message: fmt.Sprintf(format, args...),
			})
		})
	return issues
}

func checkContent(raw standaloneQuizFile, guides map[string]graph.GuideDetailDTO, add func(severity string, code string, format string, args ...any)) {
	for _, guideID := range raw.RelatedGuides {
		if _, ok := guides[guideID]; !ok {
			add("error", "quiz_unknown_guide", "related guide %q doesn't exist", guideID)
		}
	}
	if len(raw.Items) == 0 {
		add("error", "quiz_empty", "needs at least one question")
	}
	seen := make(map[string]bool, len(raw.Items))
	for i, item := range raw.Items {
		itemID := strings.TrimSpace(item.ID)
		label := fmt.Sprintf("question %q", itemID)
		if itemID == "" {
			label = fmt.Sprintf("question %d", i+1)
			add("warning", "question_missing_id", "%s has no id, so its progress is lost if the questions are reordered", label)
		} else if seen[itemID] {
			add("error", "question_duplicate_id", "%s appears more than once", label)
		}
		seen[itemID] = true

		problems, warnings := quiz.Check(item)
		for _, p := range problems {
			add("error", "question_invalid", "%s: %s", label, p)
		}
		for _, w := range warnings {
			add("warning", "question_no_solution", "%s: %s", label, w)
		}
	}
}

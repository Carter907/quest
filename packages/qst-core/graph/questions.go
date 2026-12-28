package graph

import (
	"fmt"
	"strings"

	"github.com/Carter907/quest/packages/qst-core/quiz"
)

// questionCoversWholeGuide reports whether a question segment uses one of the values that mean
// "the whole guide" rather than specific lines.
func questionCoversWholeGuide(segment string, lineCount int) bool {
	s := strings.TrimSpace(segment)
	return s == "" || strings.EqualFold(s, "ALL") || (s == "1-1" && lineCount > 1)
}

// QuestionSegmentProblem says why a question's segment doesn't work in its guide, or returns "" if it does.
func QuestionSegmentProblem(g GuideDetailDTO, segment string) string {
	if g.ParseError != "" || questionCoversWholeGuide(segment, g.LineCount) {
		return ""
	}
	resolved, err := g.ResolveSegment(segment)
	if err != nil {
		return err.Error()
	}
	for _, seg := range resolved {
		if seg.EndLine > g.LineCount {
			return fmt.Sprintf("segment %q exceeds body line count (%d)", seg.Selector, g.LineCount)
		}
	}
	return ""
}

// AddQuestionIssues appends a warning for every question in the workspace's items.yaml whose
// segment does not resolve in its guide. They are warnings, so they never block a save.
func AddQuestionIssues(dirPath string, guides map[string]GuideDetailDTO, res ValidationResultDTO) ValidationResultDTO {
	items, err := quiz.GetItems(dirPath, "")
	if err != nil {
		return res
	}
	issues := append([]ValidationIssueDTO(nil), res.Issues...)
	for _, item := range items {
		g, ok := guides[item.GuideID]
		if !ok {
			continue
		}
		if reason := QuestionSegmentProblem(g, item.Segment); reason != "" {
			issues = append(issues, ValidationIssueDTO{
				Severity: "warning",
				Code:     "question_invalid_segment",
				GuideID:  g.ID,
				Field:    "questions",
				Message:  fmt.Sprintf("Question %q on guide %q: %s", item.ID, g.ID, reason),
			})
		}
	}
	return finalizeValidation(issues)
}

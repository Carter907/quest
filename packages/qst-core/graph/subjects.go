package graph

import (
	"fmt"
	"strings"
)

// subjectsFormat is the format that added subjects.
const subjectsFormat = 4

// maxSubjects keeps subjects broad enough to group graphs by. Details belong in guide tags.
//
// The qst CLI has the same limit. To change it, also change MAX_SUBJECTS in packages/qst-editor/src/stores/graphHelpers.ts
// and apps/site/src/catalog.ts, and "up to three" in write.go and instructions/graphs.md in apps/local/internal/mcpserver.
const maxSubjects = 3

// subjectIssues checks the optional subjects field. Any name is allowed. The qst CLI has the same rules, so change
// both together.
func subjectIssues(m *GraphDTO) []ValidationIssueDTO {
	if len(m.Subjects) == 0 {
		return nil
	}
	var issues []ValidationIssueDTO
	report := func(code, field, message string) {
		issues = append(issues, ValidationIssueDTO{Severity: "error", Code: code, Field: field, Message: message})
	}

	if m.Format < subjectsFormat {
		report("manifest_subjects_format", "format", fmt.Sprintf("Subjects need 'format: %d' in the manifest", subjectsFormat))
	}
	seen := make(map[string]bool, len(m.Subjects))
	for i, subject := range m.Subjects {
		name := strings.TrimSpace(subject)
		if name == "" {
			report("manifest_blank_subject", "subjects", fmt.Sprintf("Subject %d is blank", i+1))
			continue
		}
		// Names that differ only by case would be the same group of graphs.
		key := strings.ToLower(name)
		if seen[key] {
			report("manifest_duplicate_subject", "subjects", fmt.Sprintf("Duplicate subject %q in manifest", name))
		}
		seen[key] = true
	}
	if len(m.Subjects) > maxSubjects {
		report("manifest_too_many_subjects", "subjects",
			fmt.Sprintf("The manifest has %d subjects, but a graph can have up to %d", len(m.Subjects), maxSubjects))
	}
	return issues
}

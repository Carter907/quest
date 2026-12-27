package graph

import (
	"fmt"
	"strings"
)

// creditsFormat is the format that added authors and license.
const creditsFormat = 2

func usesCredits(m *GraphDTO) bool {
	return len(m.Authors) > 0 || m.License != ""
}

// raiseFormat moves a manifest up to the format its fields need. It never lowers the format.
func raiseFormat(m *GraphDTO) {
	if usesCredits(m) && m.Format < creditsFormat {
		m.Format = creditsFormat
	}
}

// creditIssues checks the optional authors and license fields.
func creditIssues(m *GraphDTO) []ValidationIssueDTO {
	if !usesCredits(m) {
		return nil
	}
	var issues []ValidationIssueDTO
	report := func(code, field, message string) {
		issues = append(issues, ValidationIssueDTO{Severity: "error", Code: code, Field: field, Message: message})
	}

	if m.Format < creditsFormat {
		report("manifest_credits_format", "format",
			fmt.Sprintf("Authors and license need 'format: %d' in the manifest", creditsFormat))
	}
	seen := make(map[string]bool, len(m.Authors))
	for idx, author := range m.Authors {
		name := strings.TrimSpace(author)
		if name == "" {
			report("manifest_blank_author", "authors", fmt.Sprintf("Author at index %d cannot be empty", idx))
			continue
		}
		if seen[name] {
			report("manifest_duplicate_author", "authors", fmt.Sprintf("Duplicate author %q in manifest", name))
		}
		seen[name] = true
	}
	if m.License != "" && strings.TrimSpace(m.License) == "" {
		report("manifest_blank_license", "license", "License cannot be blank")
	}
	return issues
}

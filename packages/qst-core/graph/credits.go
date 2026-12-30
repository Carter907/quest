package graph

import (
	"fmt"
	"strings"
)

// creditsFormat is the format that added authors and license.
const creditsFormat = 2

// License describes a manifest license for display. URL is empty for a license Quest doesn't know.
type License struct {
	Name string
	URL  string
}

// knownLicenses maps lowercase SPDX IDs to the Creative Commons licenses. The qst CLI has the
// same list, so change both together.
var knownLicenses = map[string]License{
	"cc0-1.0":         {"CC0 1.0", "https://creativecommons.org/publicdomain/zero/1.0/"},
	"cc-by-4.0":       {"CC BY 4.0", "https://creativecommons.org/licenses/by/4.0/"},
	"cc-by-sa-4.0":    {"CC BY-SA 4.0", "https://creativecommons.org/licenses/by-sa/4.0/"},
	"cc-by-nd-4.0":    {"CC BY-ND 4.0", "https://creativecommons.org/licenses/by-nd/4.0/"},
	"cc-by-nc-4.0":    {"CC BY-NC 4.0", "https://creativecommons.org/licenses/by-nc/4.0/"},
	"cc-by-nc-sa-4.0": {"CC BY-NC-SA 4.0", "https://creativecommons.org/licenses/by-nc-sa/4.0/"},
	"cc-by-nc-nd-4.0": {"CC BY-NC-ND 4.0", "https://creativecommons.org/licenses/by-nc-nd/4.0/"},
}

// ResolveLicense returns the name and link for a manifest license. Unknown text is its own name.
func ResolveLicense(license string) License {
	license = strings.TrimSpace(license)
	if known, ok := knownLicenses[strings.ToLower(license)]; ok {
		return known
	}
	return License{Name: license}
}

func usesCredits(m *GraphDTO) bool {
	return len(m.Authors) > 0 || m.License != ""
}

// raiseFormat moves a manifest up to the format its fields need. It never lowers the format.
func raiseFormat(m *GraphDTO) {
	if usesCredits(m) && m.Format < creditsFormat {
		m.Format = creditsFormat
	}
	if len(m.Sources) > 0 && m.Format < sourcesFormat {
		m.Format = sourcesFormat
	}
	if len(m.Subjects) > 0 && m.Format < subjectsFormat {
		m.Format = subjectsFormat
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

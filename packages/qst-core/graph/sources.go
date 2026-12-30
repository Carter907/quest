package graph

import (
	"fmt"
	"net/url"
	"strings"
)

// sourcesFormat is the format that added sources.
const sourcesFormat = 3

// SourceDTO is a work that a graph is based on, such as a book or a website.
type SourceDTO struct {
	Title string `json:"title" yaml:"title"`
	By    string `json:"by,omitempty" yaml:"by,omitempty"`
	URL   string `json:"url,omitempty" yaml:"url,omitempty"`
	Note  string `json:"note,omitempty" yaml:"note,omitempty"`
}

// sourceIssues checks the optional sources field. The qst CLI has the same rules, so change both together.
func sourceIssues(m *GraphDTO) []ValidationIssueDTO {
	if len(m.Sources) == 0 {
		return nil
	}
	var issues []ValidationIssueDTO
	report := func(code, field, message string) {
		issues = append(issues, ValidationIssueDTO{Severity: "error", Code: code, Field: field, Message: message})
	}

	if m.Format < sourcesFormat {
		report("manifest_sources_format", "format", fmt.Sprintf("Sources need 'format: %d' in the manifest", sourcesFormat))
	}
	seen := make(map[string]bool, len(m.Sources))
	for i, source := range m.Sources {
		title := strings.TrimSpace(source.Title)
		if title == "" {
			report("manifest_untitled_source", "sources", fmt.Sprintf("Source %d has no title", i+1))
		} else if seen[title] {
			report("manifest_duplicate_source", "sources", fmt.Sprintf("Duplicate source %q in manifest", title))
		}
		seen[title] = true
		if source.URL != "" && !isWebURL(source.URL) {
			report("manifest_invalid_source_url", "sources",
				fmt.Sprintf("Source %d has an invalid url %q: it must start with http:// or https://", i+1, source.URL))
		}
	}
	return issues
}

// isWebURL reports whether text is a complete web address. Sites turn it into a link, so other schemes, such as
// javascript:, aren't safe.
func isWebURL(text string) bool {
	parsed, err := url.Parse(text)
	return err == nil && (parsed.Scheme == "http" || parsed.Scheme == "https") && parsed.Hostname() != ""
}

// ShownSources returns the sources that are safe to show. Graphs are shown even when they break the rules, so this
// drops sources without a title and links that aren't web addresses.
func ShownSources(sources []SourceDTO) []SourceDTO {
	shown := make([]SourceDTO, 0, len(sources))
	for _, s := range trimSources(sources) {
		if s.Title == "" {
			continue
		}
		if !isWebURL(s.URL) {
			s.URL = ""
		}
		shown = append(shown, s)
	}
	return shown
}

func trimSources(sources []SourceDTO) []SourceDTO {
	trimmed := make([]SourceDTO, 0, len(sources))
	for _, s := range sources {
		trimmed = append(trimmed, SourceDTO{
			Title: strings.TrimSpace(s.Title), By: strings.TrimSpace(s.By),
			URL: strings.TrimSpace(s.URL), Note: strings.TrimSpace(s.Note),
		})
	}
	return trimmed
}

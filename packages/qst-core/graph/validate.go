package graph

import (
	"fmt"
	"sort"
	"strconv"
	"strings"
)

type ValidationIssueDTO struct {
	Severity string `json:"severity"` // "error" | "warning"
	Code     string `json:"code"`
	GuideID  string `json:"guide_id,omitempty"`
	Field    string `json:"field,omitempty"`
	Line     int    `json:"line,omitempty"`
	Message  string `json:"message"`
}

type ValidationResultDTO struct {
	Valid        bool                 `json:"valid"`
	ErrorCount   int                  `json:"error_count"`
	WarningCount int                  `json:"warning_count"`
	Issues       []ValidationIssueDTO `json:"issues"`
}

var windowsReservedNames = map[string]bool{
	"CON": true, "PRN": true, "AUX": true, "NUL": true,
	"COM1": true, "COM2": true, "COM3": true, "COM4": true, "COM5": true,
	"COM6": true, "COM7": true, "COM8": true, "COM9": true,
	"LPT1": true, "LPT2": true, "LPT3": true, "LPT4": true, "LPT5": true,
	"LPT6": true, "LPT7": true, "LPT8": true, "LPT9": true,
}

// ValidateGuideID verifies that a guide basename is safe across Linux, macOS, and Windows.
func ValidateGuideID(id string) error {
	if id == "" || strings.TrimSpace(id) == "" {
		return fmt.Errorf("guide ID cannot be empty")
	}
	if strings.TrimSpace(id) != id {
		return fmt.Errorf("guide ID %q cannot have leading or trailing whitespace", id)
	}
	if id == "." || id == ".." {
		return fmt.Errorf("guide ID %q is reserved", id)
	}
	if strings.HasSuffix(id, ".") {
		return fmt.Errorf("guide ID %q cannot end with a period", id)
	}
	if strings.HasPrefix(id, ".") {
		return fmt.Errorf("guide ID %q cannot start with a period", id)
	}
	if strings.HasSuffix(strings.ToLower(id), ".md") {
		return fmt.Errorf("guide ID %q should not include the .md extension", id)
	}
	for _, r := range id {
		if r < 0x20 || strings.ContainsRune(`:?*<>|/\`+"\"", r) {
			return fmt.Errorf("guide ID %q contains invalid filename character %q", id, r)
		}
	}
	if windowsReservedNames[strings.ToUpper(id)] {
		return fmt.Errorf("guide ID %q is a reserved filename on Windows", id)
	}
	return nil
}

// ValidateFolderPath normalizes and validates a workspace-relative guide folder path.
func ValidateFolderPath(folder string) (string, error) {
	trimmed := strings.TrimSpace(folder)
	if trimmed == "" || trimmed == "." || trimmed == "/" {
		return "", nil
	}
	normalized := strings.ReplaceAll(trimmed, "\\", "/")
	if strings.HasPrefix(normalized, "/") {
		return "", fmt.Errorf("folder path %q must be relative to the workspace root", folder)
	}
	normalized = strings.Trim(normalized, "/")
	if normalized == "" {
		return "", nil
	}

	parts := strings.Split(normalized, "/")
	cleanParts := make([]string, 0, len(parts))
	for i, seg := range parts {
		if seg == "" || seg == "." || seg == ".." {
			return "", fmt.Errorf("folder path %q contains invalid segment %q", folder, seg)
		}
		if strings.HasPrefix(seg, ".") {
			return "", fmt.Errorf("folder path %q cannot contain hidden directory %q", folder, seg)
		}
		if i == 0 && shouldSkipGraphSubdir(seg) {
			return "", fmt.Errorf("folder %q is reserved and cannot store graph guides", seg)
		}
		if err := ValidateGuideID(seg); err != nil {
			return "", fmt.Errorf("invalid folder segment %q: %w", seg, err)
		}
		cleanParts = append(cleanParts, seg)
	}
	return strings.Join(cleanParts, "/"), nil
}

// Validate parses a workspace directory from disk and runs all qst validation rules.
func Validate(dirPath string) (*ValidationResultDTO, error) {
	manifest, err := parseManifest(dirPath)
	if err != nil {
		return nil, err
	}
	scan, err := scanGraphDir(dirPath)
	if err != nil {
		return nil, err
	}

	var extra []ValidationIssueDTO
	extra = append(extra, scan.ParseIssues...)

	dupKeys := make([]string, 0, len(scan.Duplicates))
	for k := range scan.Duplicates {
		dupKeys = append(dupKeys, k)
	}
	sort.Strings(dupKeys)
	for _, k := range dupKeys {
		paths := scan.Duplicates[k]
		sort.Strings(paths)
		extra = append(extra, ValidationIssueDTO{
			Severity: "error",
			Code:     "duplicate_guide_id",
			GuideID:  k,
			Field:    "id",
			Message:  fmt.Sprintf("Duplicate guide basename %q found in: %s", k, strings.Join(paths, ", ")),
		})
	}

	res := AddQuestionIssues(dirPath, scan.Guides, ValidateSnapshot(manifest, scan.Guides, extra))
	return &res, nil
}

// ValidateSnapshot runs all qst graph invariants on an in-memory manifest and guide map.
func ValidateSnapshot(manifest *GraphDTO, guides map[string]GuideDetailDTO, extraIssues []ValidationIssueDTO) ValidationResultDTO {
	issues := make([]ValidationIssueDTO, 0, len(extraIssues))
	issues = append(issues, extraIssues...)

	if manifest == nil {
		issues = append(issues, ValidationIssueDTO{
			Severity: "error",
			Code:     "manifest_missing",
			Field:    "manifest",
			Message:  "Manifest is missing",
		})
		return finalizeValidation(issues)
	}

	// 1. Manifest checks
	if strings.TrimSpace(manifest.Title) == "" {
		issues = append(issues, ValidationIssueDTO{
			Severity: "error",
			Code:     "manifest_empty_title",
			Field:    "title",
			Message:  "Manifest title cannot be empty",
		})
	}

	scopeIndex := make(map[string]int, len(manifest.Scopes))
	if len(manifest.Scopes) == 0 {
		issues = append(issues, ValidationIssueDTO{
			Severity: "error",
			Code:     "manifest_empty_scopes",
			Field:    "scopes",
			Message:  "Manifest must declare at least one scope",
		})
	} else {
		for idx, rawSc := range manifest.Scopes {
			sc := strings.TrimSpace(rawSc)
			if sc == "" {
				issues = append(issues, ValidationIssueDTO{
					Severity: "error",
					Code:     "manifest_blank_scope",
					Field:    "scopes",
					Message:  fmt.Sprintf("Scope at index %d cannot be empty", idx),
				})
				continue
			}
			if _, dup := scopeIndex[sc]; dup {
				issues = append(issues, ValidationIssueDTO{
					Severity: "error",
					Code:     "manifest_duplicate_scope",
					Field:    "scopes",
					Message:  fmt.Sprintf("Duplicate scope %q in manifest", sc),
				})
				continue
			}
			scopeIndex[sc] = idx
		}
	}

	adherenceSet := make(map[string]bool, len(manifest.Adherences))
	if len(manifest.Adherences) == 0 {
		issues = append(issues, ValidationIssueDTO{
			Severity: "error",
			Code:     "manifest_empty_adherences",
			Field:    "adherences",
			Message:  "Manifest must declare at least one adherence level",
		})
	} else {
		for idx, rawAdh := range manifest.Adherences {
			adh := strings.TrimSpace(rawAdh)
			if adh == "" {
				issues = append(issues, ValidationIssueDTO{
					Severity: "error",
					Code:     "manifest_blank_adherence",
					Field:    "adherences",
					Message:  fmt.Sprintf("Adherence at index %d cannot be empty", idx),
				})
				continue
			}
			if adherenceSet[adh] {
				issues = append(issues, ValidationIssueDTO{
					Severity: "error",
					Code:     "manifest_duplicate_adherence",
					Field:    "adherences",
					Message:  fmt.Sprintf("Duplicate adherence %q in manifest", adh),
				})
				continue
			}
			adherenceSet[adh] = true
		}
	}

	tourNames := make(map[string]bool, len(manifest.Tours))
	inAnyTour := make(map[string]bool)
	for i, tour := range manifest.Tours {
		name := strings.TrimSpace(tour.Name)
		if name == "" {
			issues = append(issues, ValidationIssueDTO{
				Severity: "error",
				Code:     "tour_empty_name",
				Field:    "tours",
				Message:  fmt.Sprintf("Tour #%d must have a non-empty name", i+1),
			})
		} else if tourNames[name] {
			issues = append(issues, ValidationIssueDTO{
				Severity: "error",
				Code:     "tour_duplicate_name",
				Field:    "tours",
				Message:  fmt.Sprintf("Duplicate tour name %q", name),
			})
		} else {
			tourNames[name] = true
		}

		for _, gid := range tour.Guides {
			if _, exists := guides[gid]; !exists {
				issues = append(issues, ValidationIssueDTO{
					Severity: "error",
					Code:     "tour_missing_guide",
					Field:    "tours",
					Message:  fmt.Sprintf("Tour %q references missing guide %q", name, gid),
				})
			} else {
				inAnyTour[gid] = true
			}
		}
	}

	// Deterministic guide ordering
	guideIDs := sortedGuideIDs(guides)

	// Build parent lookup (child -> parents) and degree counters for orphan check
	parentsOf := make(map[string]map[string]bool)
	hasConnection := make(map[string]bool)

	// Check guide ID validity & case-insensitive collisions in-memory
	seenLower := make(map[string]string, len(guideIDs))
	for _, id := range guideIDs {
		if err := ValidateGuideID(id); err != nil {
			issues = append(issues, ValidationIssueDTO{
				Severity: "error",
				Code:     "invalid_guide_id",
				GuideID:  id,
				Field:    "id",
				Message:  err.Error(),
			})
		}
		lower := strings.ToLower(id)
		if prev, dup := seenLower[lower]; dup && prev != id {
			issues = append(issues, ValidationIssueDTO{
				Severity: "error",
				Code:     "duplicate_guide_id",
				GuideID:  id,
				Field:    "id",
				Message:  fmt.Sprintf("Guide ID %q collides case-insensitively with %q", id, prev),
			})
		} else {
			seenLower[lower] = id
		}

		g := guides[id]
		for _, sg := range g.SubGuides {
			if sg.Guide != "" {
				if parentsOf[sg.Guide] == nil {
					parentsOf[sg.Guide] = make(map[string]bool)
				}
				parentsOf[sg.Guide][id] = true
				if _, ok := guides[sg.Guide]; ok {
					hasConnection[id] = true
					hasConnection[sg.Guide] = true
				}
			}
		}
		for _, p := range g.Prerequisites {
			if _, ok := guides[p]; ok {
				hasConnection[id] = true
				hasConnection[p] = true
			}
		}
	}

	hasParseIssue := make(map[string]bool)
	for _, iss := range extraIssues {
		if iss.Code == "guide_frontmatter_parse" && iss.GuideID != "" {
			hasParseIssue[iss.GuideID] = true
		}
	}

	// 2. Per-guide rules
	for _, id := range guideIDs {
		g := guides[id]

		// Skip redundant per-guide checks when YAML frontmatter failed to parse.
		if g.ParseError != "" {
			if !hasParseIssue[id] {
				issues = append(issues, ValidationIssueDTO{
					Severity: "error",
					Code:     "guide_frontmatter_parse",
					GuideID:  id,
					Field:    "frontmatter",
					Message:  g.ParseError,
				})
				hasParseIssue[id] = true
			}
			continue
		}

		// Scope check
		srcLevel, srcScopeValid := scopeIndex[g.Scope]
		if strings.TrimSpace(g.Scope) == "" {
			issues = append(issues, ValidationIssueDTO{
				Severity: "error",
				Code:     "guide_missing_scope",
				GuideID:  id,
				Field:    "scope",
				Message:  fmt.Sprintf("Guide %q is missing a frontmatter scope", id),
			})
		} else if !srcScopeValid {
			issues = append(issues, ValidationIssueDTO{
				Severity: "error",
				Code:     "guide_unknown_scope",
				GuideID:  id,
				Field:    "scope",
				Message:  fmt.Sprintf("Guide %q uses undeclared scope %q", id, g.Scope),
			})
		}

		// Empty body warning
		if strings.TrimSpace(g.Body) == "" {
			issues = append(issues, ValidationIssueDTO{
				Severity: "warning",
				Code:     "guide_empty_body",
				GuideID:  id,
				Field:    "body",
				Message:  fmt.Sprintf("Guide %q has an empty body", id),
			})
		}

		// Prerequisites (horizontal edges)
		seenPrereq := make(map[string]bool, len(g.Prerequisites))
		for _, p := range g.Prerequisites {
			if strings.TrimSpace(p) == "" {
				issues = append(issues, ValidationIssueDTO{
					Severity: "error",
					Code:     "prereq_empty",
					GuideID:  id,
					Field:    "prerequisites",
					Message:  fmt.Sprintf("Guide %q has an empty prerequisite entry", id),
				})
				continue
			}
			if p == id {
				issues = append(issues, ValidationIssueDTO{
					Severity: "error",
					Code:     "prereq_self_loop",
					GuideID:  id,
					Field:    "prerequisites",
					Message:  fmt.Sprintf("Guide %q cannot list itself as a prerequisite", id),
				})
				continue
			}
			if seenPrereq[p] {
				issues = append(issues, ValidationIssueDTO{
					Severity: "error",
					Code:     "prereq_duplicate",
					GuideID:  id,
					Field:    "prerequisites",
					Message:  fmt.Sprintf("Guide %q lists prerequisite %q more than once", id, p),
				})
				continue
			}
			seenPrereq[p] = true

			target, exists := guides[p]
			if !exists {
				issues = append(issues, ValidationIssueDTO{
					Severity: "error",
					Code:     "prereq_missing_target",
					GuideID:  id,
					Field:    "prerequisites",
					Message:  fmt.Sprintf("Guide %q references missing prerequisite %q", id, p),
				})
				continue
			}

			if parentsOf[id][p] {
				issues = append(issues, ValidationIssueDTO{
					Severity: "error",
					Code:     "prereq_parent_reference",
					GuideID:  id,
					Field:    "prerequisites",
					Message:  fmt.Sprintf("Guide %q cannot list its parent guide %q as a prerequisite", id, p),
				})
			}

			_, targetScopeValid := scopeIndex[target.Scope]
			if srcScopeValid && targetScopeValid && g.Scope != target.Scope {
				issues = append(issues, ValidationIssueDTO{
					Severity: "error",
					Code:     "prereq_scope_mismatch",
					GuideID:  id,
					Field:    "prerequisites",
					Message:  fmt.Sprintf("Horizontal edges must have identical scope: %q (%s) -> %q (%s)", id, g.Scope, p, target.Scope),
				})
			}
		}

		// Sub-guides (vertical edges)
		if srcScopeValid {
			if srcLevel == 0 && len(g.SubGuides) > 0 {
				issues = append(issues, ValidationIssueDTO{
					Severity: "error",
					Code:     "leaf_has_subguides",
					GuideID:  id,
					Field:    "sub_guides",
					Message:  fmt.Sprintf("Leaf scope %q guide %q cannot have sub_guides", g.Scope, id),
				})
			}
			if manifest.RequireSubguides && srcLevel > 0 && len(g.SubGuides) == 0 {
				issues = append(issues, ValidationIssueDTO{
					Severity: "error",
					Code:     "missing_required_subguides",
					GuideID:  id,
					Field:    "sub_guides",
					Message:  fmt.Sprintf("Non-leaf guide %q (%s) must declare at least one sub_guide (require_subguides is enabled)", id, g.Scope),
				})
			}
		}

		type segInterval struct {
			start int
			end   int
			guide string
		}
		var validSegments []segInterval
		referencedMarkers := make(map[string]bool)

		for _, sg := range g.SubGuides {
			if strings.TrimSpace(sg.Guide) == "" {
				issues = append(issues, ValidationIssueDTO{
					Severity: "error",
					Code:     "subguide_empty_target",
					GuideID:  id,
					Field:    "sub_guides",
					Message:  fmt.Sprintf("Guide %q has a sub_guide entry with no target guide", id),
				})
			} else if sg.Guide == id {
				issues = append(issues, ValidationIssueDTO{
					Severity: "error",
					Code:     "subguide_self_loop",
					GuideID:  id,
					Field:    "sub_guides",
					Message:  fmt.Sprintf("Guide %q cannot reference itself as a sub_guide", id),
				})
			} else if target, exists := guides[sg.Guide]; !exists {
				issues = append(issues, ValidationIssueDTO{
					Severity: "error",
					Code:     "subguide_missing_target",
					GuideID:  id,
					Field:    "sub_guides",
					Message:  fmt.Sprintf("Guide %q references missing sub_guide %q", id, sg.Guide),
				})
			} else if srcScopeValid {
				if targetLevel, ok := scopeIndex[target.Scope]; ok && srcLevel > 0 {
					if !manifest.RelaxedSubguides {
						if targetLevel != srcLevel-1 {
							expectedScope := manifest.Scopes[srcLevel-1]
							issues = append(issues, ValidationIssueDTO{
								Severity: "error",
								Code:     "subguide_scope_level",
								GuideID:  id,
								Field:    "sub_guides",
								Message:  fmt.Sprintf("Strict N-1 scope step-down required: %q (%s) must link to %q sub_guides, got %q (%s)", id, g.Scope, expectedScope, sg.Guide, target.Scope),
							})
						}
					} else {
						if targetLevel >= srcLevel {
							issues = append(issues, ValidationIssueDTO{
								Severity: "error",
								Code:     "subguide_scope_level",
								GuideID:  id,
								Field:    "sub_guides",
								Message:  fmt.Sprintf("Sub-guide %q (%s) must have a lower scope than parent %q (%s)", sg.Guide, target.Scope, id, g.Scope),
							})
						}
					}
				}
			}

			// Adherence check
			if len(adherenceSet) > 0 && !adherenceSet[sg.Adherence] {
				issues = append(issues, ValidationIssueDTO{
					Severity: "error",
					Code:     "subguide_unknown_adherence",
					GuideID:  id,
					Field:    "sub_guides",
					Message:  fmt.Sprintf("Guide %q sub_guide %q uses undeclared adherence %q", id, sg.Guide, sg.Adherence),
				})
			}

			// Segment check
			for _, markerID := range segmentMarkerIDs(sg.Segment) {
				referencedMarkers[markerID] = true
			}
			resolved, segErr := g.ResolveSegment(sg.Segment)
			if segErr != nil {
				issues = append(issues, ValidationIssueDTO{
					Severity: "error",
					Code:     "subguide_invalid_segment",
					GuideID:  id,
					Field:    "sub_guides",
					Message:  fmt.Sprintf("Guide %q sub_guide %q: %s", id, sg.Guide, segErr.Error()),
				})
			}
			for _, seg := range resolved {
				if seg.EndLine > g.LineCount {
					issues = append(issues, ValidationIssueDTO{
						Severity: "error",
						Code:     "subguide_segment_out_of_bounds",
						GuideID:  id,
						Field:    "sub_guides",
						Line:     seg.StartLine,
						Message:  fmt.Sprintf("Guide %q sub_guide %q segment %q exceeds body line count (%d)", id, sg.Guide, seg.Selector, g.LineCount),
					})
					continue
				}
				validSegments = append(validSegments, segInterval{start: seg.StartLine, end: seg.EndLine, guide: sg.Guide})
			}
		}

		// Segment markers must be well formed and referenced by a sub_guide
		structure := scanBodyStructure(g.segmentBody())
		if structure.markerErr != nil {
			issues = append(issues, ValidationIssueDTO{
				Severity: "error",
				Code:     "guide_invalid_marker",
				GuideID:  id,
				Field:    "body",
				Line:     structure.markerErrLn,
				Message:  fmt.Sprintf("Guide %q: %s", id, structure.markerErr.Error()),
			})
		} else {
			for _, markerID := range structure.markerOrder {
				if !referencedMarkers[markerID] {
					issues = append(issues, ValidationIssueDTO{
						Severity: "error",
						Code:     "guide_unreferenced_marker",
						GuideID:  id,
						Field:    "body",
						Line:     structure.markerLines[markerID],
						Message:  fmt.Sprintf("Guide %q: segment marker '@%s' is not referenced by any sub_guide", id, markerID),
					})
				}
			}
		}

		// Non-overlapping segments check
		if len(validSegments) > 1 {
			sort.Slice(validSegments, func(i, j int) bool {
				if validSegments[i].start != validSegments[j].start {
					return validSegments[i].start < validSegments[j].start
				}
				return validSegments[i].end < validSegments[j].end
			})
			for i := 1; i < len(validSegments); i++ {
				prev := validSegments[i-1]
				curr := validSegments[i]
				if curr.start <= prev.end {
					issues = append(issues, ValidationIssueDTO{
						Severity: "error",
						Code:     "subguide_segment_overlap",
						GuideID:  id,
						Field:    "sub_guides",
						Line:     curr.start,
						Message:  fmt.Sprintf("Overlapping sub_guide segments in %q: %q (%d-%d) overlaps %q (%d-%d)", id, prev.guide, prev.start, prev.end, curr.guide, curr.start, curr.end),
					})
				}
			}
		}

		// Strict coverage check
		if manifest.StrictCoverage && srcScopeValid && srcLevel > 0 && g.LineCount > 0 {
			covered := make([]bool, g.LineCount+1)
			for _, seg := range validSegments {
				for l := seg.start; l <= seg.end && l <= g.LineCount; l++ {
					covered[l] = true
				}
			}
			uncoveredRanges, firstUncovered := collectUncoveredRanges(covered, g.LineCount)
			if len(uncoveredRanges) > 0 {
				issues = append(issues, ValidationIssueDTO{
					Severity: "error",
					Code:     "strict_coverage_uncovered",
					GuideID:  id,
					Field:    "sub_guides",
					Line:     firstUncovered,
					Message:  fmt.Sprintf("Strict coverage enabled: guide %q has uncovered body lines: %s", id, strings.Join(uncoveredRanges, ", ")),
				})
			}
		}
	}

	// 3. Cycle detection (prerequisites & sub_guides)
	for _, cyc := range detectCycles(guideIDs, func(id string) []string {
		return guides[id].Prerequisites
	}) {
		issues = append(issues, ValidationIssueDTO{
			Severity: "error",
			Code:     "prereq_cycle",
			GuideID:  cyc[0],
			Field:    "prerequisites",
			Message:  fmt.Sprintf("Prerequisite cycle detected: %s", strings.Join(append(cyc, cyc[0]), " -> ")),
		})
	}

	for _, cyc := range detectCycles(guideIDs, func(id string) []string {
		sgs := guides[id].SubGuides
		out := make([]string, 0, len(sgs))
		for _, sg := range sgs {
			if sg.Guide != "" {
				out = append(out, sg.Guide)
			}
		}
		return out
	}) {
		issues = append(issues, ValidationIssueDTO{
			Severity: "error",
			Code:     "subguide_cycle",
			GuideID:  cyc[0],
			Field:    "sub_guides",
			Message:  fmt.Sprintf("Sub-guide hierarchy cycle detected: %s", strings.Join(append(cyc, cyc[0]), " -> ")),
		})
	}

	// 4. Orphan guide warnings (when graph has > 1 guide)
	if len(guideIDs) > 1 {
		for _, id := range guideIDs {
			if guides[id].ParseError != "" {
				continue
			}
			if !hasConnection[id] && !inAnyTour[id] {
				issues = append(issues, ValidationIssueDTO{
					Severity: "warning",
					Code:     "orphan_guide",
					GuideID:  id,
					Message:  fmt.Sprintf("Guide %q has no prerequisites, sub_guides, parent links, or tour references", id),
				})
			}
		}
	}

	return finalizeValidation(issues)
}

// FinalizeValidation sorts issues deterministically and computes error/warning totals.
func FinalizeValidation(issues []ValidationIssueDTO) ValidationResultDTO {
	return finalizeValidation(issues)
}

type issueFingerprint struct {
	Code    string
	GuideID string
	Field   string
	Line    int
	Message string
}

func fingerprintIssue(iss ValidationIssueDTO) issueFingerprint {
	return issueFingerprint{
		Code:    iss.Code,
		GuideID: iss.GuideID,
		Field:   iss.Field,
		Line:    iss.Line,
		Message: iss.Message,
	}
}

// filterBlockingErrors returns errors from `after` that must block a mutation:
//   - any error whose GuideID is listed in mustBeValidIDs (pass "" to require manifest-level validity)
//   - any newly introduced error anywhere in the graph not present in `before`
func filterBlockingErrors(before ValidationResultDTO, after ValidationResultDTO, mustBeValidIDs ...string) []ValidationIssueDTO {
	mustValid := make(map[string]bool, len(mustBeValidIDs))
	for _, id := range mustBeValidIDs {
		mustValid[id] = true
	}

	beforeCounts := make(map[issueFingerprint]int, before.ErrorCount)
	for _, iss := range before.Issues {
		if iss.Severity != "error" {
			continue
		}
		beforeCounts[fingerprintIssue(iss)]++
	}

	blocking := make([]ValidationIssueDTO, 0)
	for _, iss := range after.Issues {
		if iss.Severity != "error" {
			continue
		}
		if mustValid[iss.GuideID] {
			blocking = append(blocking, iss)
			continue
		}
		fp := fingerprintIssue(iss)
		if beforeCounts[fp] > 0 {
			beforeCounts[fp]--
			continue
		}
		blocking = append(blocking, iss)
	}
	return blocking
}

func finalizeValidation(issues []ValidationIssueDTO) ValidationResultDTO {
	if issues == nil {
		issues = []ValidationIssueDTO{}
	}
	sort.Slice(issues, func(i, j int) bool {
		if issues[i].Severity != issues[j].Severity {
			return issues[i].Severity == "error"
		}
		if issues[i].GuideID != issues[j].GuideID {
			return issues[i].GuideID < issues[j].GuideID
		}
		if issues[i].Line != issues[j].Line {
			return issues[i].Line < issues[j].Line
		}
		if issues[i].Code != issues[j].Code {
			return issues[i].Code < issues[j].Code
		}
		return issues[i].Message < issues[j].Message
	})

	errCount := 0
	warnCount := 0
	for _, iss := range issues {
		if iss.Severity == "error" {
			errCount++
		} else {
			warnCount++
		}
	}

	return ValidationResultDTO{
		Valid:        errCount == 0,
		ErrorCount:   errCount,
		WarningCount: warnCount,
		Issues:       issues,
	}
}

func sortedGuideIDs(guides map[string]GuideDetailDTO) []string {
	ids := make([]string, 0, len(guides))
	for id := range guides {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	return ids
}

func collectUncoveredRanges(covered []bool, lineCount int) ([]string, int) {
	var ranges []string
	first := 0
	i := 1
	for i <= lineCount {
		if covered[i] {
			i++
			continue
		}
		start := i
		if first == 0 {
			first = start
		}
		for i <= lineCount && !covered[i] {
			i++
		}
		end := i - 1
		if start == end {
			ranges = append(ranges, strconv.Itoa(start))
		} else {
			ranges = append(ranges, fmt.Sprintf("%d-%d", start, end))
		}
	}
	return ranges, first
}

// detectCycles finds directed cycles of length >= 2 (self-loops are handled separately)
// and deduplicates equivalent cycle rotations.
func detectCycles(nodes []string, neighbors func(string) []string) [][]string {
	nodeSet := make(map[string]bool, len(nodes))
	for _, n := range nodes {
		nodeSet[n] = true
	}

	const (
		unvisited = 0
		visiting  = 1
		visited   = 2
	)
	state := make(map[string]int, len(nodes))
	var stack []string
	stackIdx := make(map[string]int)
	seenCycles := make(map[string]bool)
	var cycles [][]string

	var dfs func(u string)
	dfs = func(u string) {
		state[u] = visiting
		stackIdx[u] = len(stack)
		stack = append(stack, u)

		for _, v := range neighbors(u) {
			if !nodeSet[v] || v == u {
				continue
			}
			if state[v] == visiting {
				cyc := append([]string(nil), stack[stackIdx[v]:]...)
				canon := canonicalizeCycle(cyc)
				key := strings.Join(canon, "\x00")
				if !seenCycles[key] {
					seenCycles[key] = true
					cycles = append(cycles, canon)
				}
			} else if state[v] == unvisited {
				dfs(v)
			}
		}

		stack = stack[:len(stack)-1]
		delete(stackIdx, u)
		state[u] = visited
	}

	for _, n := range nodes {
		if state[n] == unvisited {
			dfs(n)
		}
	}

	return cycles
}

func canonicalizeCycle(cyc []string) []string {
	if len(cyc) <= 1 {
		return cyc
	}
	minIdx := 0
	for i := 1; i < len(cyc); i++ {
		if cyc[i] < cyc[minIdx] {
			minIdx = i
		}
	}
	out := make([]string, 0, len(cyc))
	out = append(out, cyc[minIdx:]...)
	out = append(out, cyc[:minIdx]...)
	return out
}

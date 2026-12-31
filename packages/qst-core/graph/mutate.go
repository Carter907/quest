package graph

import (
	"bytes"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"github.com/Carter907/quest/packages/qst-core/internal/atomicfile"
	"github.com/Carter907/quest/packages/qst-core/internal/graphlock"
	"github.com/Carter907/quest/packages/qst-core/revision"

	"gopkg.in/yaml.v3"
)

type CreateGuideRequest struct {
	ID            string        `json:"id"`
	FolderPath    string        `json:"folder_path"`
	Scope         string        `json:"scope"`
	Body          string        `json:"body"`
	Prerequisites []string      `json:"prerequisites"`
	SubGuides     []SubGuideDTO `json:"sub_guides"`
	Tags          []string      `json:"tags"`
}

type SaveGuideRequest struct {
	ID            string        `json:"id"`
	RawMode       bool          `json:"raw_mode"`
	RawContent    string        `json:"raw_content"`
	Scope         string        `json:"scope"`
	Body          string        `json:"body"`
	Prerequisites []string      `json:"prerequisites"`
	SubGuides     []SubGuideDTO `json:"sub_guides"`
	Tags          []string      `json:"tags"`
	BaseRevision  string        `json:"base_revision,omitempty"` // the guide Revision this edit started from
}

type SubGuideRefImpactDTO struct {
	ParentGuideID                string `json:"parent_guide_id"`
	Segment                      string `json:"segment"`
	RemainingSubGuideCount       int    `json:"remaining_sub_guide_count"`
	WouldViolateRequireSubguides bool   `json:"would_violate_require_subguides"`
}

type GraphReferenceImpact struct {
	ReferencingPrereqGuides    []string               `json:"referencing_prereq_guides"`
	ReferencingSubGuideParents []SubGuideRefImpactDTO `json:"referencing_sub_guide_parents"`
	ReferencingTours           []string               `json:"referencing_tours"`
}

type guideFrontmatterDoc struct {
	Scope         string        `yaml:"scope"`
	Prerequisites []string      `yaml:"prerequisites"`
	SubGuides     []SubGuideDTO `yaml:"sub_guides,omitempty"`
	Tags          []string      `yaml:"tags,omitempty"`
}

// SerializeGuide builds a canonical qst Markdown guide file with YAML frontmatter and normalized LF newlines.
func SerializeGuide(scope string, prereqs []string, subGuides []SubGuideDTO, tags []string, body string) (string, error) {
	cleanPrereqs := make([]string, 0, len(prereqs))
	for _, p := range prereqs {
		if t := strings.TrimSpace(p); t != "" {
			cleanPrereqs = append(cleanPrereqs, t)
		}
	}
	cleanSubGuides := make([]SubGuideDTO, 0, len(subGuides))
	for _, sg := range subGuides {
		cleanSubGuides = append(cleanSubGuides, SubGuideDTO{
			Guide:   strings.TrimSpace(sg.Guide),
			Segment: strings.TrimSpace(sg.Segment),
		})
	}
	cleanTags := make([]string, 0, len(tags))
	for _, tg := range tags {
		if t := strings.TrimSpace(tg); t != "" {
			cleanTags = append(cleanTags, t)
		}
	}

	doc := guideFrontmatterDoc{
		Scope:         strings.TrimSpace(scope),
		Prerequisites: cleanPrereqs,
		SubGuides:     cleanSubGuides,
		Tags:          cleanTags,
	}

	var fmBuf bytes.Buffer
	enc := yaml.NewEncoder(&fmBuf)
	enc.SetIndent(2)
	if err := enc.Encode(&doc); err != nil {
		_ = enc.Close()
		return "", err
	}
	if err := enc.Close(); err != nil {
		return "", err
	}

	normalizedBody := strings.ReplaceAll(body, "\r\n", "\n")
	normalizedBody = strings.TrimSuffix(normalizedBody, "\n")

	var out strings.Builder
	out.WriteString("---\n")
	out.Write(fmBuf.Bytes())
	out.WriteString("---\n")
	if normalizedBody != "" {
		out.WriteString(normalizedBody)
		out.WriteString("\n")
	}
	return out.String(), nil
}

func scanExtraIssues(scan *graphScanResult) []ValidationIssueDTO {
	if scan == nil {
		return nil
	}
	extra := make([]ValidationIssueDTO, 0, len(scan.ParseIssues)+len(scan.Duplicates))
	extra = append(extra, scan.ParseIssues...)

	dupKeys := make([]string, 0, len(scan.Duplicates))
	for k := range scan.Duplicates {
		dupKeys = append(dupKeys, k)
	}
	sort.Strings(dupKeys)
	for _, k := range dupKeys {
		paths := append([]string(nil), scan.Duplicates[k]...)
		sort.Strings(paths)
		extra = append(extra, ValidationIssueDTO{
			Severity: "error",
			Code:     "duplicate_guide_id",
			GuideID:  k,
			Field:    "id",
			Message:  fmt.Sprintf("Duplicate guide basename %q found in: %s", k, strings.Join(paths, ", ")),
		})
	}
	return extra
}

func cloneGuidesMap(src map[string]GuideDetailDTO) map[string]GuideDetailDTO {
	dst := make(map[string]GuideDetailDTO, len(src))
	for k, v := range src {
		copyG := v
		copyG.Prerequisites = append([]string{}, v.Prerequisites...)
		copyG.SubGuides = append([]SubGuideDTO{}, v.SubGuides...)
		copyG.Tags = append([]string{}, v.Tags...)
		dst[k] = copyG
	}
	return dst
}

func cloneManifest(src *GraphDTO) *GraphDTO {
	if src == nil {
		return nil
	}
	dst := *src
	dst.Subjects = append([]string{}, src.Subjects...)
	dst.Authors = append([]string{}, src.Authors...)
	dst.Sources = append([]SourceDTO{}, src.Sources...)
	dst.Scopes = append([]string{}, src.Scopes...)
	dst.Tours = make([]TourDTO, len(src.Tours))
	for i, t := range src.Tours {
		dst.Tours[i] = TourDTO{
			Name:   t.Name,
			Guides: append([]string{}, t.Guides...),
		}
	}
	return &dst
}

func guideIDCollides(guides map[string]GuideDetailDTO, candidateID string, ignoreID string) (string, bool) {
	lowerCand := strings.ToLower(candidateID)
	for existingID := range guides {
		if existingID == ignoreID {
			continue
		}
		if strings.ToLower(existingID) == lowerCand {
			return existingID, true
		}
	}
	return "", false
}

// ListFolders returns all existing guide subdirectories in the workspace.
func ListFolders(dirPath string) ([]string, error) {
	scan, err := scanGraphDir(dirPath)
	if err != nil {
		return nil, err
	}
	if scan.Folders == nil {
		return []string{}, nil
	}
	return scan.Folders, nil
}

// CreateGuide atomically creates a new guide markdown file in the workspace.
// Only filesystem and guide-ID safety checks block creation; incomplete graph fields are
// saved and surfaced through the returned Validation result.
func CreateGuide(dirPath string, req CreateGuideRequest) (*GraphMutationResultDTO, error) {
	unlock, err := graphlock.Lock(dirPath)
	if err != nil {
		return nil, err
	}
	defer unlock()

	manifest, err := parseManifest(dirPath)
	if err != nil {
		return nil, err
	}
	scan, err := scanGraphDir(dirPath)
	if err != nil {
		return nil, err
	}

	id := strings.TrimSpace(req.ID)
	if err := ValidateGuideID(id); err != nil {
		val := finalizeValidation([]ValidationIssueDTO{{
			Severity: "error",
			Code:     "invalid_guide_id",
			GuideID:  id,
			Field:    "id",
			Message:  err.Error(),
		}})
		return &GraphMutationResultDTO{Saved: false, Validation: val}, nil
	}

	cleanFolder, folderErr := ValidateFolderPath(req.FolderPath)
	if folderErr != nil {
		val := finalizeValidation([]ValidationIssueDTO{{
			Severity: "error",
			Code:     "invalid_folder_path",
			GuideID:  id,
			Field:    "folder_path",
			Message:  folderErr.Error(),
		}})
		return &GraphMutationResultDTO{Saved: false, Validation: val}, nil
	}

	if existingID, collides := guideIDCollides(scan.Guides, id, ""); collides {
		val := finalizeValidation([]ValidationIssueDTO{{
			Severity: "error",
			Code:     "duplicate_guide_id",
			GuideID:  id,
			Field:    "id",
			Message:  fmt.Sprintf("A guide with ID %q already exists (conflicts with %q)", id, existingID),
		}})
		return &GraphMutationResultDTO{Saved: false, Validation: val}, nil
	}

	raw, err := SerializeGuide(req.Scope, req.Prerequisites, req.SubGuides, req.Tags, req.Body)
	if err != nil {
		return nil, fmt.Errorf("failed to serialize guide: %w", err)
	}

	targetPath := filepath.Join(dirPath, filepath.FromSlash(cleanFolder), id+".md")
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		return nil, fmt.Errorf("failed to create guide folder: %w", err)
	}
	if err := atomicfile.Write(targetPath, []byte(raw)); err != nil {
		return nil, fmt.Errorf("failed to write guide file: %w", err)
	}

	savedGuide, parseIssue, ioErr := parseGuideFileTolerant(dirPath, targetPath)
	if ioErr != nil {
		return nil, ioErr
	}
	cloned := cloneGuidesMap(scan.Guides)
	cloned[id] = *savedGuide

	extra := scanExtraIssues(scan)
	if parseIssue != nil {
		extra = append(extra, *parseIssue)
	}
	afterVal := AddQuestionIssues(dirPath, cloned, ValidateSnapshot(manifest, cloned, extra))
	manifest.Guides = buildGuideSummaries(cloned)
	stats := ComputeStats(manifest, cloned)

	return &GraphMutationResultDTO{
		Saved:      true,
		DirPath:    dirPath,
		Validation: afterVal,
		Graph:      manifest,
		Guide:      savedGuide,
		Stats:      &stats,
	}, nil
}

// SaveGuide atomically saves edits (structured or raw) to an existing guide.
// Incomplete guides and malformed raw frontmatter are saved without blocking; any resulting
// issues are surfaced in the returned Validation result and tolerant guide metadata.
// It returns revision.ErrChanged if BaseRevision is set and the guide has changed since.
func SaveGuide(dirPath string, req SaveGuideRequest) (*GraphMutationResultDTO, error) {
	unlock, err := graphlock.Lock(dirPath)
	if err != nil {
		return nil, err
	}
	defer unlock()

	manifest, err := parseManifest(dirPath)
	if err != nil {
		return nil, err
	}
	scan, err := scanGraphDir(dirPath)
	if err != nil {
		return nil, err
	}

	existing, exists := scan.Guides[req.ID]
	if !exists {
		return nil, fmt.Errorf("guide %q not found", req.ID)
	}
	if err := revision.Check(req.BaseRevision, existing.Revision); err != nil {
		return nil, fmt.Errorf("guide %q %w", req.ID, err)
	}

	var raw string
	if req.RawMode {
		raw = strings.ReplaceAll(req.RawContent, "\r\n", "\n")
	} else {
		var serErr error
		raw, serErr = SerializeGuide(req.Scope, req.Prerequisites, req.SubGuides, req.Tags, req.Body)
		if serErr != nil {
			return nil, fmt.Errorf("failed to serialize guide: %w", serErr)
		}
	}

	if err := atomicfile.Write(existing.Path, []byte(raw)); err != nil {
		return nil, fmt.Errorf("failed to save guide file: %w", err)
	}

	savedGuide, parseIssue, ioErr := parseGuideFileTolerant(dirPath, existing.Path)
	if ioErr != nil {
		return nil, ioErr
	}

	cloned := cloneGuidesMap(scan.Guides)
	cloned[req.ID] = *savedGuide

	// Exclude any pre-existing frontmatter parse issue for this specific guide since we just rewrote it.
	afterExtra := filterParseIssuesForGuide(scanExtraIssues(scan), req.ID)
	if parseIssue != nil {
		afterExtra = append(afterExtra, *parseIssue)
	}
	afterVal := AddQuestionIssues(dirPath, cloned, ValidateSnapshot(manifest, cloned, afterExtra))
	manifest.Guides = buildGuideSummaries(cloned)
	stats := ComputeStats(manifest, cloned)

	return &GraphMutationResultDTO{
		Saved:      true,
		DirPath:    dirPath,
		Validation: afterVal,
		Graph:      manifest,
		Guide:      savedGuide,
		Stats:      &stats,
	}, nil
}

func filterParseIssuesForGuide(issues []ValidationIssueDTO, guideID string) []ValidationIssueDTO {
	out := make([]ValidationIssueDTO, 0, len(issues))
	for _, iss := range issues {
		if iss.Code == "guide_frontmatter_parse" && iss.GuideID == guideID {
			continue
		}
		out = append(out, iss)
	}
	return out
}

// MoveGuide relocates a guide's markdown file to a different workspace subdirectory without changing its ID.
func MoveGuide(dirPath string, guideID string, targetFolder string) (*GraphMutationResultDTO, error) {
	unlock, err := graphlock.Lock(dirPath)
	if err != nil {
		return nil, err
	}
	defer unlock()

	manifest, err := parseManifest(dirPath)
	if err != nil {
		return nil, err
	}
	scan, err := scanGraphDir(dirPath)
	if err != nil {
		return nil, err
	}

	existing, exists := scan.Guides[guideID]
	if !exists {
		return nil, fmt.Errorf("guide %q not found", guideID)
	}

	cleanFolder, folderErr := ValidateFolderPath(targetFolder)
	if folderErr != nil {
		val := finalizeValidation([]ValidationIssueDTO{{
			Severity: "error",
			Code:     "invalid_folder_path",
			GuideID:  guideID,
			Field:    "folder_path",
			Message:  folderErr.Error(),
		}})
		return &GraphMutationResultDTO{Saved: false, Validation: val}, nil
	}

	destPath := filepath.Join(dirPath, filepath.FromSlash(cleanFolder), guideID+".md")
	if filepath.Clean(destPath) == filepath.Clean(existing.Path) {
		val := AddQuestionIssues(dirPath, scan.Guides, ValidateSnapshot(manifest, scan.Guides, scanExtraIssues(scan)))
		manifest.Guides = buildGuideSummaries(scan.Guides)
		stats := ComputeStats(manifest, scan.Guides)
		return &GraphMutationResultDTO{
			Saved:      true,
			DirPath:    dirPath,
			Validation: val,
			Graph:      manifest,
			Guide:      &existing,
			Stats:      &stats,
		}, nil
	}

	if _, statErr := os.Stat(destPath); statErr == nil {
		val := finalizeValidation([]ValidationIssueDTO{{
			Severity: "error",
			Code:     "move_destination_exists",
			GuideID:  guideID,
			Field:    "folder_path",
			Message:  fmt.Sprintf("Destination file %q already exists", destPath),
		}})
		return &GraphMutationResultDTO{Saved: false, Validation: val}, nil
	}

	if err := os.MkdirAll(filepath.Dir(destPath), 0755); err != nil {
		return nil, fmt.Errorf("failed to create destination folder: %w", err)
	}
	if err := os.Rename(existing.Path, destPath); err != nil {
		return nil, fmt.Errorf("failed to move guide file: %w", err)
	}

	movedGuide, movedParseIssue, ioErr := parseGuideFileTolerant(dirPath, destPath)
	if ioErr != nil {
		return nil, ioErr
	}
	scan.Guides[guideID] = *movedGuide
	extra := filterParseIssuesForGuide(scanExtraIssues(scan), guideID)
	if movedParseIssue != nil {
		extra = append(extra, *movedParseIssue)
	}
	val := AddQuestionIssues(dirPath, scan.Guides, ValidateSnapshot(manifest, scan.Guides, extra))
	manifest.Guides = buildGuideSummaries(scan.Guides)
	stats := ComputeStats(manifest, scan.Guides)

	return &GraphMutationResultDTO{
		Saved:      true,
		DirPath:    dirPath,
		Validation: val,
		Graph:      manifest,
		Guide:      movedGuide,
		Stats:      &stats,
	}, nil
}

// --- Graph-level Cascade Support (consumed by internal/workspace/cascade.go) ---

type GraphSnapshot struct {
	Manifest        *GraphDTO
	manifestContent []byte // the file that Manifest comes from
	Guides          map[string]GuideDetailDTO
	ExtraIssues     []ValidationIssueDTO
}

// LoadSnapshot loads manifest, guides, and scan issues for atomic simulation.
func LoadSnapshot(dirPath string) (*GraphSnapshot, error) {
	manifest, content, err := readManifest(dirPath)
	if err != nil {
		return nil, err
	}
	scan, err := scanGraphDir(dirPath)
	if err != nil {
		return nil, err
	}
	return &GraphSnapshot{
		Manifest:        manifest,
		manifestContent: content,
		Guides:          scan.Guides,
		ExtraIssues:     scanExtraIssues(scan),
	}, nil
}

// InspectGraphImpact finds all references to guideID across other guides and manifest tours.
func InspectGraphImpact(snap *GraphSnapshot, guideID string) GraphReferenceImpact {
	impact := GraphReferenceImpact{
		ReferencingPrereqGuides:    []string{},
		ReferencingSubGuideParents: []SubGuideRefImpactDTO{},
		ReferencingTours:           []string{},
	}

	scopeIndex := make(map[string]int, len(snap.Manifest.Scopes))
	for i, sc := range snap.Manifest.Scopes {
		scopeIndex[sc] = i
	}

	ids := sortedGuideIDs(snap.Guides)
	for _, id := range ids {
		if id == guideID {
			continue
		}
		g := snap.Guides[id]
		for _, p := range g.Prerequisites {
			if p == guideID {
				impact.ReferencingPrereqGuides = append(impact.ReferencingPrereqGuides, id)
				break
			}
		}

		// Count how many sub_guides remain if guideID is unlinked from g.
		remaining := 0
		var matched []SubGuideDTO
		for _, sg := range g.SubGuides {
			if sg.Guide == guideID {
				matched = append(matched, sg)
			} else {
				remaining++
			}
		}
		if len(matched) > 0 {
			parentLevel, ok := scopeIndex[g.Scope]
			wouldViolate := snap.Manifest.RequireSubguides && ok && parentLevel > 0 && remaining == 0
			for _, sg := range matched {
				impact.ReferencingSubGuideParents = append(impact.ReferencingSubGuideParents, SubGuideRefImpactDTO{
					ParentGuideID:                id,
					Segment:                      sg.Segment,
					RemainingSubGuideCount:       remaining,
					WouldViolateRequireSubguides: wouldViolate,
				})
			}
		}
	}

	for _, t := range snap.Manifest.Tours {
		for _, gid := range t.Guides {
			if gid == guideID {
				impact.ReferencingTours = append(impact.ReferencingTours, t.Name)
				break
			}
		}
	}

	return impact
}

// RenamePlan holds the validated in-memory result of renaming a guide within the graph.
type RenamePlan struct {
	OldPath         string
	NewPath         string
	UpdatedManifest *GraphDTO
	ManifestDirty   bool
	UpdatedGuides   map[string]GuideDetailDTO
	DirtyGuideIDs   []string
	Validation      ValidationResultDTO
	BlockingErrors  []ValidationIssueDTO
	CanProceed      bool
}

func remapIssueGuideID(iss ValidationIssueDTO, oldID string, newID string) ValidationIssueDTO {
	if iss.GuideID == oldID {
		iss.GuideID = newID
	}
	if oldID != "" && newID != "" && oldID != newID {
		iss.Message = strings.ReplaceAll(iss.Message, fmt.Sprintf("%q", oldID), fmt.Sprintf("%q", newID))
	}
	return iss
}

func remapValidationGuideID(val ValidationResultDTO, oldID string, newID string) ValidationResultDTO {
	remapped := make([]ValidationIssueDTO, len(val.Issues))
	for i, iss := range val.Issues {
		remapped[i] = remapIssueGuideID(iss, oldID, newID)
	}
	return finalizeValidation(remapped)
}

func remapExtraIssuesGuideID(issues []ValidationIssueDTO, oldID string, newID string) []ValidationIssueDTO {
	out := make([]ValidationIssueDTO, len(issues))
	for i, iss := range issues {
		out[i] = remapIssueGuideID(iss, oldID, newID)
	}
	return out
}

// PlanRename simulates renaming oldID to newID across all guides and manifest tours and validates the result.
func PlanRename(snap *GraphSnapshot, oldID string, newID string) (*RenamePlan, error) {
	existing, ok := snap.Guides[oldID]
	if !ok {
		return nil, fmt.Errorf("guide %q not found", oldID)
	}

	cleanNew := strings.TrimSpace(newID)
	if err := ValidateGuideID(cleanNew); err != nil {
		blocking := []ValidationIssueDTO{{
			Severity: "error",
			Code:     "invalid_guide_id",
			GuideID:  cleanNew,
			Field:    "id",
			Message:  err.Error(),
		}}
		return &RenamePlan{
			Validation:     finalizeValidation(blocking),
			BlockingErrors: blocking,
			CanProceed:     false,
		}, nil
	}

	if cleanNew == oldID {
		blocking := []ValidationIssueDTO{{
			Severity: "error",
			Code:     "rename_same_id",
			GuideID:  cleanNew,
			Field:    "id",
			Message:  "New guide ID is identical to the current ID",
		}}
		return &RenamePlan{
			Validation:     finalizeValidation(blocking),
			BlockingErrors: blocking,
			CanProceed:     false,
		}, nil
	}

	if collidesWith, collides := guideIDCollides(snap.Guides, cleanNew, oldID); collides {
		blocking := []ValidationIssueDTO{{
			Severity: "error",
			Code:     "duplicate_guide_id",
			GuideID:  cleanNew,
			Field:    "id",
			Message:  fmt.Sprintf("Guide ID %q conflicts with existing guide %q", cleanNew, collidesWith),
		}}
		return &RenamePlan{
			Validation:     finalizeValidation(blocking),
			BlockingErrors: blocking,
			CanProceed:     false,
		}, nil
	}

	newPath := filepath.Join(filepath.Dir(existing.Path), cleanNew+".md")
	if strings.ToLower(newPath) != strings.ToLower(existing.Path) {
		if _, err := os.Stat(newPath); err == nil {
			blocking := []ValidationIssueDTO{{
				Severity: "error",
				Code:     "rename_destination_exists",
				GuideID:  cleanNew,
				Field:    "id",
				Message:  fmt.Sprintf("File %q already exists on disk", newPath),
			}}
			return &RenamePlan{
				Validation:     finalizeValidation(blocking),
				BlockingErrors: blocking,
				CanProceed:     false,
			}, nil
		}
	}

	nextManifest := cloneManifest(snap.Manifest)
	manifestDirty := false
	for ti := range nextManifest.Tours {
		for gi, gid := range nextManifest.Tours[ti].Guides {
			if gid == oldID {
				nextManifest.Tours[ti].Guides[gi] = cleanNew
				manifestDirty = true
			}
		}
	}

	nextGuides := cloneGuidesMap(snap.Guides)
	moved := nextGuides[oldID]
	delete(nextGuides, oldID)
	moved.ID = cleanNew
	moved.Path = newPath
	nextGuides[cleanNew] = moved

	var dirtyIDs []string
	for _, id := range sortedGuideIDs(nextGuides) {
		g := nextGuides[id]
		changed := false
		for i, p := range g.Prerequisites {
			if p == oldID {
				g.Prerequisites[i] = cleanNew
				changed = true
			}
		}
		for i, sg := range g.SubGuides {
			if sg.Guide == oldID {
				g.SubGuides[i].Guide = cleanNew
				changed = true
			}
		}
		if changed {
			nextGuides[id] = g
			dirtyIDs = append(dirtyIDs, id)
		}
	}

	beforeVal := ValidateSnapshot(snap.Manifest, snap.Guides, snap.ExtraIssues)
	remappedBefore := remapValidationGuideID(beforeVal, oldID, cleanNew)
	nextExtra := remapExtraIssuesGuideID(snap.ExtraIssues, oldID, cleanNew)
	afterVal := ValidateSnapshot(nextManifest, nextGuides, nextExtra)
	blocking := filterBlockingErrors(remappedBefore, afterVal)

	return &RenamePlan{
		OldPath:         existing.Path,
		NewPath:         newPath,
		UpdatedManifest: nextManifest,
		ManifestDirty:   manifestDirty,
		UpdatedGuides:   nextGuides,
		DirtyGuideIDs:   dirtyIDs,
		Validation:      afterVal,
		BlockingErrors:  blocking,
		CanProceed:      len(blocking) == 0,
	}, nil
}

// ExecuteRename commits a validated RenamePlan to disk.
// The caller must hold the graph's lock.
func ExecuteRename(dirPath string, snap *GraphSnapshot, plan *RenamePlan, newID string) (*GraphMutationResultDTO, error) {
	if !plan.CanProceed {
		return &GraphMutationResultDTO{Saved: false, Validation: finalizeValidation(plan.BlockingErrors)}, nil
	}

	// Work this out before the first write, so that a failure changes nothing.
	manifestData, err := editManifest(snap.manifestContent, plan.UpdatedManifest)
	if err != nil {
		return nil, fmt.Errorf("failed to update manifest tours: %w", err)
	}

	// Rename file (handle case-only rename on case-insensitive filesystems cleanly via temp path).
	if strings.EqualFold(plan.OldPath, plan.NewPath) && plan.OldPath != plan.NewPath {
		tmpPath := plan.OldPath + ".qst-rename-tmp"
		if err := os.Rename(plan.OldPath, tmpPath); err != nil {
			return nil, fmt.Errorf("failed to stage rename: %w", err)
		}
		if err := os.Rename(tmpPath, plan.NewPath); err != nil {
			_ = os.Rename(tmpPath, plan.OldPath)
			return nil, fmt.Errorf("failed to finalize rename: %w", err)
		}
	} else {
		if err := os.Rename(plan.OldPath, plan.NewPath); err != nil {
			return nil, fmt.Errorf("failed to rename guide file: %w", err)
		}
	}

	for _, id := range plan.DirtyGuideIDs {
		g := plan.UpdatedGuides[id]
		raw, err := SerializeGuide(g.Scope, g.Prerequisites, g.SubGuides, g.Tags, g.Body)
		if err != nil {
			return nil, fmt.Errorf("failed to serialize referencing guide %q: %w", id, err)
		}
		if err := atomicfile.Write(g.Path, []byte(raw)); err != nil {
			return nil, fmt.Errorf("failed to write referencing guide %q: %w", id, err)
		}
	}

	if plan.ManifestDirty {
		if err := writeManifestFile(dirPath, plan.UpdatedManifest, manifestData); err != nil {
			return nil, fmt.Errorf("failed to update manifest tours: %w", err)
		}
	}

	renamedGuide, _, ioErr := parseGuideFileTolerant(dirPath, plan.NewPath)
	if ioErr != nil {
		return nil, ioErr
	}
	plan.UpdatedGuides[newID] = *renamedGuide
	plan.UpdatedManifest.Guides = buildGuideSummaries(plan.UpdatedGuides)
	stats := ComputeStats(plan.UpdatedManifest, plan.UpdatedGuides)

	return &GraphMutationResultDTO{
		Saved:      true,
		DirPath:    dirPath,
		Validation: plan.Validation,
		Graph:      plan.UpdatedManifest,
		Guide:      renamedGuide,
		Stats:      &stats,
	}, nil
}

// DeletePlan holds the validated in-memory result of deleting a guide within the graph.
type DeletePlan struct {
	DeletePath      string
	UpdatedManifest *GraphDTO
	ManifestDirty   bool
	UpdatedGuides   map[string]GuideDetailDTO
	DirtyGuideIDs   []string
	Validation      ValidationResultDTO
	BlockingErrors  []ValidationIssueDTO
	CanProceed      bool
}

// PlanDelete simulates deleting guideID (optionally unlinking references) and validates the resulting graph.
func PlanDelete(snap *GraphSnapshot, guideID string, unlinkReferences bool) (*DeletePlan, error) {
	existing, ok := snap.Guides[guideID]
	if !ok {
		return nil, fmt.Errorf("guide %q not found", guideID)
	}

	nextManifest := cloneManifest(snap.Manifest)
	manifestDirty := false
	nextGuides := cloneGuidesMap(snap.Guides)
	delete(nextGuides, guideID)

	var dirtyIDs []string
	if unlinkReferences {
		for ti := range nextManifest.Tours {
			filtered := make([]string, 0, len(nextManifest.Tours[ti].Guides))
			for _, gid := range nextManifest.Tours[ti].Guides {
				if gid == guideID {
					manifestDirty = true
					continue
				}
				filtered = append(filtered, gid)
			}
			nextManifest.Tours[ti].Guides = filtered
		}

		for _, id := range sortedGuideIDs(nextGuides) {
			g := nextGuides[id]
			changed := false

			newPrereqs := make([]string, 0, len(g.Prerequisites))
			for _, p := range g.Prerequisites {
				if p == guideID {
					changed = true
					continue
				}
				newPrereqs = append(newPrereqs, p)
			}

			newSubGuides := make([]SubGuideDTO, 0, len(g.SubGuides))
			for _, sg := range g.SubGuides {
				if sg.Guide == guideID {
					changed = true
					continue
				}
				newSubGuides = append(newSubGuides, sg)
			}

			if changed {
				g.Prerequisites = newPrereqs
				g.SubGuides = newSubGuides
				nextGuides[id] = g
				dirtyIDs = append(dirtyIDs, id)
			}
		}
	}

	beforeVal := ValidateSnapshot(snap.Manifest, snap.Guides, snap.ExtraIssues)
	extra := filterParseIssuesForGuide(snap.ExtraIssues, guideID)
	afterVal := ValidateSnapshot(nextManifest, nextGuides, extra)
	blocking := filterBlockingErrors(beforeVal, afterVal)

	return &DeletePlan{
		DeletePath:      existing.Path,
		UpdatedManifest: nextManifest,
		ManifestDirty:   manifestDirty,
		UpdatedGuides:   nextGuides,
		DirtyGuideIDs:   dirtyIDs,
		Validation:      afterVal,
		BlockingErrors:  blocking,
		CanProceed:      len(blocking) == 0,
	}, nil
}

// ExecuteDelete commits a validated DeletePlan to disk.
// The caller must hold the graph's lock.
func ExecuteDelete(dirPath string, snap *GraphSnapshot, plan *DeletePlan) (*GraphMutationResultDTO, error) {
	if !plan.CanProceed {
		return &GraphMutationResultDTO{Saved: false, Validation: finalizeValidation(plan.BlockingErrors)}, nil
	}

	// Work this out before the first write, so that a failure changes nothing.
	manifestData, err := editManifest(snap.manifestContent, plan.UpdatedManifest)
	if err != nil {
		return nil, fmt.Errorf("failed to update manifest tours: %w", err)
	}

	for _, id := range plan.DirtyGuideIDs {
		g := plan.UpdatedGuides[id]
		raw, err := SerializeGuide(g.Scope, g.Prerequisites, g.SubGuides, g.Tags, g.Body)
		if err != nil {
			return nil, fmt.Errorf("failed to serialize updated guide %q: %w", id, err)
		}
		if err := atomicfile.Write(g.Path, []byte(raw)); err != nil {
			return nil, fmt.Errorf("failed to write updated guide %q: %w", id, err)
		}
	}

	if plan.ManifestDirty {
		if err := writeManifestFile(dirPath, plan.UpdatedManifest, manifestData); err != nil {
			return nil, fmt.Errorf("failed to update manifest tours: %w", err)
		}
	}

	if err := os.Remove(plan.DeletePath); err != nil && !os.IsNotExist(err) {
		return nil, fmt.Errorf("failed to delete guide file: %w", err)
	}

	plan.UpdatedManifest.Guides = buildGuideSummaries(plan.UpdatedGuides)
	stats := ComputeStats(plan.UpdatedManifest, plan.UpdatedGuides)

	return &GraphMutationResultDTO{
		Saved:      true,
		DirPath:    dirPath,
		Validation: plan.Validation,
		Graph:      plan.UpdatedManifest,
		Stats:      &stats,
	}, nil
}

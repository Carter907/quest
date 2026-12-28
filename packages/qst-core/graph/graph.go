package graph

import (
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"sort"
	"strings"

	"github.com/Carter907/quest/packages/qst-core/internal/atomicfile"
	"github.com/Carter907/quest/packages/qst-core/revision"

	"gopkg.in/yaml.v3"
)

type SubGuideDTO struct {
	Guide   string `json:"guide" yaml:"guide"`
	Segment string `json:"segment" yaml:"segment"`
}

type GuideSummaryDTO struct {
	ID             string        `json:"id"`
	Scope          string        `json:"scope"`
	FolderPath     string        `json:"folder_path"`
	LineCount      int           `json:"line_count"`
	HasFrontmatter bool          `json:"has_frontmatter"`
	ParseError     string        `json:"parse_error,omitempty"`
	Prerequisites  []string      `json:"prerequisites"`
	SubGuides      []SubGuideDTO `json:"sub_guides"`
}

type TourDTO struct {
	Name   string   `json:"name" yaml:"name"`
	Guides []string `json:"guides" yaml:"guides"`
}

type GraphDTO struct {
	Format           int               `json:"-" yaml:"format"`
	Title            string            `json:"title" yaml:"title"`
	Description      string            `json:"description" yaml:"description"`
	Authors          []string          `json:"authors" yaml:"authors"`
	License          string            `json:"license" yaml:"license"`
	Scopes           []string          `json:"scopes" yaml:"scopes"`
	RelaxedSubguides bool              `json:"relaxed_subguides" yaml:"relaxed_subguides"`
	StrictCoverage   bool              `json:"strict_coverage" yaml:"strict_coverage"`
	RequireSubguides bool              `json:"require_subguides" yaml:"require_subguides"`
	ManifestFile     string            `json:"manifest_file" yaml:"-"`
	ManifestRevision string            `json:"manifest_revision" yaml:"-"`
	Guides           []GuideSummaryDTO `json:"guides" yaml:"-"`
	Tours            []TourDTO         `json:"tours" yaml:"tours"`
}

type GuideDetailDTO struct {
	ID             string        `json:"id" yaml:"-"`
	Scope          string        `json:"scope" yaml:"scope"`
	Path           string        `json:"path" yaml:"-"`
	FolderPath     string        `json:"folder_path" yaml:"-"`
	Body           string        `json:"body" yaml:"-"`
	RawContent     string        `json:"raw_content" yaml:"-"`
	LineCount      int           `json:"line_count" yaml:"-"`
	ModifiedAt     int64         `json:"modified_at" yaml:"-"`
	Revision       string        `json:"revision" yaml:"-"`
	HasFrontmatter bool          `json:"has_frontmatter" yaml:"-"`
	ParseError     string        `json:"parse_error,omitempty" yaml:"-"`
	Prerequisites  []string      `json:"prerequisites" yaml:"prerequisites"`
	SubGuides      []SubGuideDTO `json:"sub_guides" yaml:"sub_guides"`
	Tags           []string      `json:"tags" yaml:"tags"`
}

type graphScanResult struct {
	Guides      map[string]GuideDetailDTO
	Duplicates  map[string][]string // lowercase ID -> colliding relative file paths
	ParseIssues []ValidationIssueDTO
	Folders     []string // sorted unique relative subdirectory paths (excluding root "")
}

var manifestCandidates = []string{"qst.yaml", "manifest.yaml", "quest.yaml"}

// LoadedWorkspace holds the parsed manifest and all guide details from a qst directory.
type LoadedWorkspace struct {
	Graph  *GraphDTO
	Guides map[string]GuideDetailDTO
}

// LoadFull parses the manifest and all markdown guides in a single pass (tolerant of frontmatter parse errors).
func LoadFull(dirPath string) (*LoadedWorkspace, error) {
	graph, err := parseManifest(dirPath)
	if err != nil {
		return nil, fmt.Errorf("failed to parse manifest: %w", err)
	}

	guidesMap, err := parseGraphDir(dirPath)
	if err != nil {
		return nil, fmt.Errorf("failed to parse graph guides: %w", err)
	}

	graph.Guides = buildGuideSummaries(guidesMap)
	return &LoadedWorkspace{
		Graph:  graph,
		Guides: guidesMap,
	}, nil
}

// LoadFullStrict parses the manifest and all markdown guides, returning an error if any guide has frontmatter parse errors.
func LoadFullStrict(dirPath string) (*LoadedWorkspace, error) {
	graph, err := parseManifest(dirPath)
	if err != nil {
		return nil, fmt.Errorf("failed to parse manifest: %w", err)
	}

	scan, err := scanGraphDir(dirPath)
	if err != nil {
		return nil, fmt.Errorf("failed to parse graph guides: %w", err)
	}
	if len(scan.ParseIssues) > 0 {
		return nil, fmt.Errorf("failed to parse graph guides: %s", scan.ParseIssues[0].Message)
	}

	graph.Guides = buildGuideSummaries(scan.Guides)
	return &LoadedWorkspace{
		Graph:  graph,
		Guides: scan.Guides,
	}, nil
}

// Load parses and returns the full graph structure from a directory.
func Load(dirPath string) (*GraphDTO, error) {
	ws, err := LoadFull(dirPath)
	if err != nil {
		return nil, err
	}
	return ws.Graph, nil
}

func buildGuideSummaries(guidesMap map[string]GuideDetailDTO) []GuideSummaryDTO {
	ids := make([]string, 0, len(guidesMap))
	for id := range guidesMap {
		ids = append(ids, id)
	}
	sort.Slice(ids, func(i, j int) bool {
		li := strings.ToLower(ids[i])
		lj := strings.ToLower(ids[j])
		if li != lj {
			return li < lj
		}
		return ids[i] < ids[j]
	})

	summaries := make([]GuideSummaryDTO, 0, len(ids))
	for _, id := range ids {
		g := guidesMap[id]
		prereqs := g.Prerequisites
		if prereqs == nil {
			prereqs = []string{}
		}
		subGuides := g.SubGuides
		if subGuides == nil {
			subGuides = []SubGuideDTO{}
		}
		summaries = append(summaries, GuideSummaryDTO{
			ID:             g.ID,
			Scope:          g.Scope,
			FolderPath:     g.FolderPath,
			LineCount:      g.LineCount,
			HasFrontmatter: g.HasFrontmatter,
			ParseError:     g.ParseError,
			Prerequisites:  prereqs,
			SubGuides:      subGuides,
		})
	}
	return summaries
}

// GetGuide loads a specific guide's markdown body, raw content, and metadata.
func GetGuide(dirPath string, guideID string) (*GuideDetailDTO, error) {
	guidesMap, err := parseGraphDir(dirPath)
	if err != nil {
		return nil, err
	}

	g, exists := guidesMap[guideID]
	if !exists {
		return nil, fmt.Errorf("guide %q not found", guideID)
	}
	return &g, nil
}

// GetLearningPath computes the prerequisite sequence leading to a target guide.
func GetLearningPath(dirPath string, targetID string) ([]string, error) {
	guidesMap, err := parseGraphDir(dirPath)
	if err != nil {
		return nil, err
	}
	return computePrerequisitePath(targetID, guidesMap)
}

// GetSubtreePath computes the recursive sub-guide sequence bottom-up from foundational leaves to rootID.
func GetSubtreePath(dirPath string, rootID string) ([]string, error) {
	guidesMap, err := parseGraphDir(dirPath)
	if err != nil {
		return nil, err
	}
	return computeSubtreePath(rootID, guidesMap)
}

// GetTourGuides returns the ordered guide IDs for the named tour in the manifest.
func GetTourGuides(dirPath string, tourName string) ([]string, error) {
	graph, err := parseManifest(dirPath)
	if err != nil {
		return nil, err
	}
	for _, tour := range graph.Tours {
		if tour.Name == tourName {
			if tour.Guides == nil {
				return []string{}, nil
			}
			return tour.Guides, nil
		}
	}
	return nil, fmt.Errorf("tour %q not found", tourName)
}

// GetGuideScopes returns a map of guide ID to frontmatter scope.
func GetGuideScopes(dirPath string) (map[string]string, error) {
	guidesMap, err := parseGraphDir(dirPath)
	if err != nil {
		return nil, err
	}
	scopes := make(map[string]string, len(guidesMap))
	for id, g := range guidesMap {
		scopes[id] = g.Scope
	}
	return scopes, nil
}

// SaveGuideContent writes raw markdown content (frontmatter + body) directly to disk.
func SaveGuideContent(filePath string, rawContent string) error {
	if filePath == "" {
		return fmt.Errorf("file path is empty")
	}
	return atomicfile.Write(filePath, []byte(rawContent))
}

func parseManifest(dirPath string) (*GraphDTO, error) {
	g, _, err := parseManifestWithFilename(dirPath)
	return g, err
}

// IsGraph reports whether a folder has a manifest, even one that can't be read.
func IsGraph(dirPath string) bool {
	for _, name := range manifestCandidates {
		if info, err := os.Stat(filepath.Join(dirPath, name)); err == nil && !info.IsDir() {
			return true
		}
	}
	return false
}

func parseManifestWithFilename(dirPath string) (*GraphDTO, string, error) {
	var data []byte
	var foundName string
	var err error
	for _, cand := range manifestCandidates {
		data, err = os.ReadFile(filepath.Join(dirPath, cand))
		if err == nil {
			foundName = cand
			break
		}
	}
	if err != nil {
		return nil, "", fmt.Errorf("no qst.yaml, manifest.yaml, or quest.yaml found in %s", dirPath)
	}

	if err := checkFormat(data); err != nil {
		return nil, "", err
	}

	var graph GraphDTO
	if err := yaml.Unmarshal(data, &graph); err != nil {
		return nil, "", fmt.Errorf("failed to parse manifest: %w", err)
	}
	normalizeManifestSlices(&graph)
	graph.ManifestFile = foundName
	graph.ManifestRevision = revision.Of(data)
	return &graph, foundName, nil
}

func normalizeManifestSlices(graph *GraphDTO) {
	if graph.Authors == nil {
		graph.Authors = []string{}
	}
	if graph.Scopes == nil {
		graph.Scopes = []string{}
	}
	if graph.Tours == nil {
		graph.Tours = []TourDTO{}
	}
	for i := range graph.Tours {
		if graph.Tours[i].Guides == nil {
			graph.Tours[i].Guides = []string{}
		}
	}
}

func parseGuideContent(filePath string, folderPath string, content []byte, modTimeMs int64) (*GuideDetailDTO, error) {
	contentStr := strings.TrimPrefix(strings.ReplaceAll(string(content), "\r\n", "\n"), "\uFEFF")
	lines := strings.Split(contentStr, "\n")

	var frontmatterLines []string
	bodyStart := 0
	hasFrontmatter := false

	if len(lines) > 0 && strings.TrimSpace(lines[0]) == "---" {
		closingIdx := -1
		for i := 1; i < len(lines); i++ {
			if strings.TrimSpace(lines[i]) == "---" {
				closingIdx = i
				break
			}
		}
		if closingIdx == -1 {
			return nil, fmt.Errorf("unclosed YAML frontmatter in %s: missing closing '---'", filePath)
		}
		hasFrontmatter = true
		frontmatterLines = lines[1:closingIdx]
		bodyStart = closingIdx + 1
	}

	var guide GuideDetailDTO
	if len(frontmatterLines) > 0 {
		fmRaw := strings.Join(frontmatterLines, "\n")
		if err := yaml.Unmarshal([]byte(fmRaw), &guide); err != nil {
			return nil, fmt.Errorf("invalid frontmatter in %s: %w", filePath, err)
		}
	}

	var body string
	if bodyStart < len(lines) {
		body = strings.Join(lines[bodyStart:], "\n")
		// Strip a single trailing EOF newline so POSIX newline-terminated files
		// don't count an extra phantom empty line.
		body = strings.TrimSuffix(body, "\n")
	}

	normalizeGuideSlices(&guide)
	guide.ID = strings.TrimSuffix(filepath.Base(filePath), filepath.Ext(filePath))
	guide.Path = filePath
	guide.FolderPath = folderPath
	guide.Body = body
	guide.RawContent = string(content)
	guide.LineCount = countBodyLines(body)
	guide.ModifiedAt = modTimeMs
	guide.Revision = revision.Of(content)
	guide.HasFrontmatter = hasFrontmatter
	return &guide, nil
}

func normalizeGuideSlices(guide *GuideDetailDTO) {
	if guide.Prerequisites == nil {
		guide.Prerequisites = []string{}
	}
	if guide.SubGuides == nil {
		guide.SubGuides = []SubGuideDTO{}
	}
	if guide.Tags == nil {
		guide.Tags = []string{}
	}
}

// countBodyLines counts the lines of a body whose final newline has already been stripped,
// so any newline left at the end is a real blank line.
func countBodyLines(body string) int {
	if body == "" {
		return 0
	}
	return strings.Count(body, "\n") + 1
}

func parseGuideFileTolerant(dirPath string, filePath string) (*GuideDetailDTO, *ValidationIssueDTO, error) {
	info, err := os.Stat(filePath)
	if err != nil {
		return nil, nil, err
	}
	content, err := os.ReadFile(filePath)
	if err != nil {
		return nil, nil, err
	}

	folderPath := ""
	if dirPath != "" {
		if rel, relErr := filepath.Rel(dirPath, filepath.Dir(filePath)); relErr == nil {
			slash := filepath.ToSlash(rel)
			if slash != "." && slash != "/" {
				folderPath = slash
			}
		}
	}

	modTimeMs := info.ModTime().UnixMilli()
	g, parseErr := parseGuideContent(filePath, folderPath, content, modTimeMs)
	if parseErr != nil {
		id := strings.TrimSuffix(filepath.Base(filePath), filepath.Ext(filePath))
		normalized := strings.TrimPrefix(strings.ReplaceAll(string(content), "\r\n", "\n"), "\uFEFF")
		bodyFallback := strings.TrimSuffix(normalized, "\n")
		fallback := &GuideDetailDTO{
			ID:             id,
			Path:           filePath,
			FolderPath:     folderPath,
			Body:           bodyFallback,
			RawContent:     string(content),
			LineCount:      countBodyLines(bodyFallback),
			ModifiedAt:     modTimeMs,
			Revision:       revision.Of(content),
			HasFrontmatter: false,
			ParseError:     parseErr.Error(),
		}
		normalizeGuideSlices(fallback)
		issue := &ValidationIssueDTO{
			Severity: "error",
			Code:     "guide_frontmatter_parse",
			GuideID:  id,
			Field:    "frontmatter",
			Message:  parseErr.Error(),
		}
		return fallback, issue, nil
	}
	return g, nil, nil
}

func parseGuideFile(dirPath string, filePath string) (*GuideDetailDTO, error) {
	g, issue, err := parseGuideFileTolerant(dirPath, filePath)
	if err != nil {
		return nil, err
	}
	if issue != nil {
		return nil, fmt.Errorf("%s", issue.Message)
	}
	return g, nil
}

// isIgnoredFolder reports whether nothing in a folder can be a guide, given its slash-separated path in the graph.
// qst's docs/format.md defines the rule, and testdata/guide_files.json has a case for each part of it.
func isIgnoredFolder(relPath string) bool {
	parts := strings.Split(relPath, "/")
	if parts[0] == "quizzes" || parts[0] == "curriculums" {
		return true
	}
	return slices.ContainsFunc(parts, func(name string) bool {
		return strings.HasPrefix(name, ".") || name == "public" || name == "node_modules" || name == "assets" || name == "vendor"
	})
}

// walkWorkspace is filepath.Walk for a workspace directory that may itself be a symlink.
// filepath.Walk does not descend into a symlinked root, so the root is resolved first.
// Paths passed to fn stay under root as given. Symlinks below the root behave as in filepath.Walk.
func walkWorkspace(root string, fn filepath.WalkFunc) error {
	realRoot, err := filepath.EvalSymlinks(root)
	if err != nil {
		// Let filepath.Walk report the unreadable root to fn.
		return filepath.Walk(root, fn)
	}

	return filepath.Walk(realRoot, func(path string, info os.FileInfo, walkErr error) error {
		rel, err := filepath.Rel(realRoot, path)
		if err != nil {
			return err
		}
		if rel == "." {
			return fn(root, info, walkErr)
		}
		return fn(filepath.Join(root, rel), info, walkErr)
	})
}

func scanGraphDir(dirPath string) (*graphScanResult, error) {
	res := &graphScanResult{
		Guides:      make(map[string]GuideDetailDTO),
		Duplicates:  make(map[string][]string),
		ParseIssues: []ValidationIssueDTO{},
		Folders:     []string{},
	}

	seenLower := make(map[string]string) // lower ID -> first relPath
	folderSet := make(map[string]bool)

	cleanRoot := filepath.Clean(dirPath)
	err := walkWorkspace(cleanRoot, func(path string, info os.FileInfo, err error) error {
		if err != nil {
			return err
		}
		if info.IsDir() {
			if filepath.Clean(path) == cleanRoot {
				return nil
			}
			rel, err := filepath.Rel(cleanRoot, path)
			if err != nil {
				return err
			}
			slash := filepath.ToSlash(rel)
			if isIgnoredFolder(slash) {
				return filepath.SkipDir
			}
			folderSet[slash] = true
			return nil
		}

		if filepath.Ext(path) == ".md" && !strings.HasPrefix(info.Name(), ".") {
			relPath, _ := filepath.Rel(cleanRoot, path)
			slashRel := filepath.ToSlash(relPath)
			id := strings.TrimSuffix(filepath.Base(path), filepath.Ext(path))
			lowerID := strings.ToLower(id)

			if firstRel, exists := seenLower[lowerID]; exists {
				if len(res.Duplicates[lowerID]) == 0 {
					res.Duplicates[lowerID] = append(res.Duplicates[lowerID], firstRel)
				}
				res.Duplicates[lowerID] = append(res.Duplicates[lowerID], slashRel)
			} else {
				seenLower[lowerID] = slashRel
			}

			g, parseIssue, ioErr := parseGuideFileTolerant(cleanRoot, path)
			if ioErr != nil {
				res.ParseIssues = append(res.ParseIssues, ValidationIssueDTO{
					Severity: "error",
					Code:     "guide_frontmatter_parse",
					GuideID:  id,
					Field:    "frontmatter",
					Message:  ioErr.Error(),
				})
				return nil
			}
			if parseIssue != nil {
				res.ParseIssues = append(res.ParseIssues, *parseIssue)
			}
			res.Guides[g.ID] = *g
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	for f := range folderSet {
		res.Folders = append(res.Folders, f)
	}
	sort.Strings(res.Folders)

	return res, nil
}

func parseGraphDir(dirPath string) (map[string]GuideDetailDTO, error) {
	scan, err := scanGraphDir(dirPath)
	if err != nil {
		return nil, err
	}
	return scan.Guides, nil
}

// computePrerequisitePath finds all upstream prerequisites in topological order using DFS.
func computePrerequisitePath(targetID string, guides map[string]GuideDetailDTO) ([]string, error) {
	return computePostOrderPath(targetID, guides, func(g GuideDetailDTO) []string {
		return g.Prerequisites
	})
}

// computeSubtreePath collects a guide and all recursive sub-guides bottom-up using DFS.
func computeSubtreePath(rootID string, guides map[string]GuideDetailDTO) ([]string, error) {
	return computePostOrderPath(rootID, guides, func(g GuideDetailDTO) []string {
		ids := make([]string, 0, len(g.SubGuides))
		for _, sg := range g.SubGuides {
			if strings.TrimSpace(sg.Guide) != "" {
				ids = append(ids, sg.Guide)
			}
		}
		return ids
	})
}

func computePostOrderPath(startID string, guides map[string]GuideDetailDTO, nextIDs func(GuideDetailDTO) []string) ([]string, error) {
	if strings.TrimSpace(startID) == "" {
		return []string{}, nil
	}

	visited := make(map[string]bool)
	inStack := make(map[string]bool)
	var order []string

	var dfs func(id string) error
	dfs = func(id string) error {
		if inStack[id] {
			return fmt.Errorf("cycle detected involving %s", id)
		}
		if visited[id] {
			return nil
		}

		inStack[id] = true
		if guide, exists := guides[id]; exists {
			for _, next := range nextIDs(guide) {
				if err := dfs(next); err != nil {
					return err
				}
			}
		}

		inStack[id] = false
		visited[id] = true
		order = append(order, id)
		return nil
	}

	if err := dfs(startID); err != nil {
		return nil, err
	}
	return order, nil
}

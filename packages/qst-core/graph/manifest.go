package graph

import (
	"bytes"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/Carter907/quest/packages/qst-core/internal/atomicfile"
	"github.com/Carter907/quest/packages/qst-core/internal/graphlock"
	"github.com/Carter907/quest/packages/qst-core/revision"

	"gopkg.in/yaml.v3"
)

const DefaultManifestFilename = "manifest.yaml"

// defaultManifestIndent is how many spaces new manifests are indented with.
const defaultManifestIndent = 2

type ManifestInputDTO struct {
	Title            string      `json:"title"`
	Description      string      `json:"description"`
	Subjects         []string    `json:"subjects,omitempty"` // nil keeps the saved subjects
	Authors          []string    `json:"authors,omitempty"`  // nil keeps the saved authors
	License          *string     `json:"license,omitempty"`  // nil keeps the saved license
	Sources          []SourceDTO `json:"sources,omitempty"`  // nil keeps the saved sources
	Scopes           []string    `json:"scopes"`
	RelaxedSubguides bool        `json:"relaxed_subguides"`
	StrictCoverage   bool        `json:"strict_coverage"`
	RequireSubguides bool        `json:"require_subguides"`
	Tours            []TourDTO   `json:"tours"`
	BaseRevision     string      `json:"base_revision,omitempty"` // the ManifestRevision this edit started from
}

type GraphMutationResultDTO struct {
	Saved      bool                `json:"saved"`
	DirPath    string              `json:"dir_path,omitempty"`
	Validation ValidationResultDTO `json:"validation"`
	Graph      *GraphDTO           `json:"graph,omitempty"`
	Guide      *GuideDetailDTO     `json:"guide,omitempty"`
	Stats      *GraphStatsDTO      `json:"stats,omitempty"`
}

// DefaultManifestInput returns standard qst 4-tier manifest defaults.
func DefaultManifestInput(title string, description string) ManifestInputDTO {
	return ManifestInputDTO{
		Title:            title,
		Description:      description,
		Scopes:           []string{"definition", "description", "explanation", "lesson"},
		RelaxedSubguides: false,
		StrictCoverage:   false,
		RequireSubguides: true,
		Tours:            []TourDTO{},
	}
}

type manifestFileDoc struct {
	Format           int         `yaml:"format,omitempty"`
	Title            string      `yaml:"title"`
	Description      string      `yaml:"description"`
	Subjects         []string    `yaml:"subjects,omitempty,flow"`
	Authors          []string    `yaml:"authors,omitempty,flow"`
	License          string      `yaml:"license,omitempty"`
	Sources          []SourceDTO `yaml:"sources,omitempty"`
	Scopes           []string    `yaml:"scopes"`
	RelaxedSubguides bool        `yaml:"relaxed_subguides"`
	StrictCoverage   bool        `yaml:"strict_coverage"`
	RequireSubguides bool        `yaml:"require_subguides"`
	Tours            []TourDTO   `yaml:"tours"`
}

func serializeManifest(m *GraphDTO) ([]byte, error) {
	tours := m.Tours
	if tours == nil {
		tours = []TourDTO{}
	}
	for i := range tours {
		if tours[i].Guides == nil {
			tours[i].Guides = []string{}
		}
	}
	scopes := m.Scopes
	if scopes == nil {
		scopes = []string{}
	}

	doc := manifestFileDoc{
		Format:           m.Format,
		Title:            m.Title,
		Description:      m.Description,
		Subjects:         m.Subjects,
		Authors:          m.Authors,
		License:          m.License,
		Sources:          m.Sources,
		Scopes:           scopes,
		RelaxedSubguides: m.RelaxedSubguides,
		StrictCoverage:   m.StrictCoverage,
		RequireSubguides: m.RequireSubguides,
		Tours:            tours,
	}

	return encodeYAML(&doc, defaultManifestIndent)
}

func encodeYAML(value any, indent int) ([]byte, error) {
	var buf bytes.Buffer
	enc := yaml.NewEncoder(&buf)
	enc.SetIndent(indent)
	if err := enc.Encode(value); err != nil {
		_ = enc.Close()
		return nil, err
	}
	if err := enc.Close(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

// writeManifestFile saves data, which holds the settings of m.
func writeManifestFile(dirPath string, m *GraphDTO, data []byte) error {
	if err := atomicfile.Write(filepath.Join(dirPath, m.ManifestFile), data); err != nil {
		return err
	}
	m.ManifestRevision = revision.Of(data)
	return nil
}

func manifestFromInput(input ManifestInputDTO, manifestFile string) GraphDTO {
	scopes := make([]string, 0, len(input.Scopes))
	for _, s := range input.Scopes {
		scopes = append(scopes, strings.TrimSpace(s))
	}
	tours := make([]TourDTO, 0, len(input.Tours))
	for _, t := range input.Tours {
		guides := make([]string, 0, len(t.Guides))
		for _, g := range t.Guides {
			if trimmed := strings.TrimSpace(g); trimmed != "" {
				guides = append(guides, trimmed)
			}
		}
		tours = append(tours, TourDTO{
			Name:   strings.TrimSpace(t.Name),
			Guides: guides,
		})
	}

	subjects := make([]string, 0, len(input.Subjects))
	for _, s := range input.Subjects {
		subjects = append(subjects, strings.TrimSpace(s))
	}
	authors := make([]string, 0, len(input.Authors))
	for _, a := range input.Authors {
		authors = append(authors, strings.TrimSpace(a))
	}
	license := ""
	if input.License != nil {
		license = strings.TrimSpace(*input.License)
	}

	return GraphDTO{
		Title:            strings.TrimSpace(input.Title),
		Description:      strings.TrimSpace(input.Description),
		Subjects:         subjects,
		Authors:          authors,
		License:          license,
		Sources:          trimSources(input.Sources),
		Scopes:           scopes,
		RelaxedSubguides: input.RelaxedSubguides,
		StrictCoverage:   input.StrictCoverage,
		RequireSubguides: input.RequireSubguides,
		ManifestFile:     manifestFile,
		Guides:           []GuideSummaryDTO{},
		Tours:            tours,
	}
}

// keepSpaces returns the current text if the new text, which is trimmed, says the same. A description written over
// several lines ends with a line break, and isn't an edit.
func keepSpaces(current string, text string) string {
	if text != "" && strings.TrimSpace(current) == text {
		return current
	}
	return text
}

// CreateWorkspace initializes a new Quest knowledge graph directory with manifest.yaml.
func CreateWorkspace(parentDir string, folderName string, input ManifestInputDTO) (*GraphMutationResultDTO, error) {
	cleanParent := strings.TrimSpace(parentDir)
	if cleanParent == "" {
		return nil, fmt.Errorf("parent directory is required")
	}
	fi, err := os.Stat(cleanParent)
	if err != nil || !fi.IsDir() {
		return nil, fmt.Errorf("parent directory %q does not exist or is not a directory", cleanParent)
	}

	cleanFolder := strings.TrimSpace(folderName)
	if err := ValidateGuideID(cleanFolder); err != nil {
		val := finalizeValidation([]ValidationIssueDTO{{
			Severity: "error",
			Code:     "invalid_workspace_folder",
			Field:    "folder_name",
			Message:  fmt.Sprintf("Invalid workspace folder name: %s", err.Error()),
		}})
		return &GraphMutationResultDTO{Saved: false, Validation: val}, nil
	}

	targetDir := filepath.Join(cleanParent, cleanFolder)
	if _, statErr := os.Stat(targetDir); statErr == nil {
		val := finalizeValidation([]ValidationIssueDTO{{
			Severity: "error",
			Code:     "workspace_already_exists",
			Field:    "folder_name",
			Message:  fmt.Sprintf("Directory %q already exists", targetDir),
		}})
		return &GraphMutationResultDTO{Saved: false, Validation: val}, nil
	}

	proposed := manifestFromInput(input, DefaultManifestFilename)
	proposed.Format = newGraphFormat
	raiseFormat(&proposed)
	emptyGuides := make(map[string]GuideDetailDTO)
	val := ValidateSnapshot(&proposed, emptyGuides, nil)
	if !val.Valid {
		return &GraphMutationResultDTO{Saved: false, Validation: val}, nil
	}

	data, err := serializeManifest(&proposed)
	if err != nil {
		return nil, fmt.Errorf("failed to write manifest.yaml: %w", err)
	}
	if err := os.MkdirAll(targetDir, 0755); err != nil {
		return nil, fmt.Errorf("failed to create workspace directory: %w", err)
	}
	if err := writeManifestFile(targetDir, &proposed, data); err != nil {
		return nil, fmt.Errorf("failed to write manifest.yaml: %w", err)
	}

	stats := ComputeStats(&proposed, emptyGuides)
	return &GraphMutationResultDTO{
		Saved:      true,
		DirPath:    targetDir,
		Validation: val,
		Graph:      &proposed,
		Stats:      &stats,
	}, nil
}

// UpdateManifest validates and atomically updates the workspace manifest, keeping its filename and comments. It returns
// revision.ErrChanged if BaseRevision is set and the manifest has changed since.
func UpdateManifest(dirPath string, input ManifestInputDTO) (*GraphMutationResultDTO, error) {
	unlock, err := graphlock.Lock(dirPath)
	if err != nil {
		return nil, err
	}
	defer unlock()

	currentManifest, content, err := readManifest(dirPath)
	if err != nil {
		return nil, err
	}
	manifestFile := currentManifest.ManifestFile
	scan, err := scanGraphDir(dirPath)
	if err != nil {
		return nil, err
	}

	if err := revision.Check(input.BaseRevision, currentManifest.ManifestRevision); err != nil {
		return nil, fmt.Errorf("%s %w", manifestFile, err)
	}

	proposed := manifestFromInput(input, manifestFile)
	proposed.Format = currentManifest.Format
	proposed.Title = keepSpaces(currentManifest.Title, proposed.Title)
	proposed.Description = keepSpaces(currentManifest.Description, proposed.Description)
	if input.Subjects == nil {
		proposed.Subjects = currentManifest.Subjects
	}
	if input.Authors == nil {
		proposed.Authors = currentManifest.Authors
	}
	if input.License == nil {
		proposed.License = currentManifest.License
	}
	if input.Sources == nil {
		proposed.Sources = currentManifest.Sources
	}
	raiseFormat(&proposed)
	extra := scanExtraIssues(scan)
	beforeVal := ValidateSnapshot(currentManifest, scan.Guides, extra)
	afterVal := ValidateSnapshot(&proposed, scan.Guides, extra)
	if blocking := filterBlockingErrors(beforeVal, afterVal, ""); len(blocking) > 0 {
		return &GraphMutationResultDTO{Saved: false, Validation: finalizeValidation(blocking)}, nil
	}

	data, err := editManifest(content, &proposed)
	if err != nil {
		return nil, fmt.Errorf("failed to save %s: %w", manifestFile, err)
	}
	if err := writeManifestFile(dirPath, &proposed, data); err != nil {
		return nil, fmt.Errorf("failed to save %s: %w", manifestFile, err)
	}

	proposed.Guides = buildGuideSummaries(scan.Guides)
	stats := ComputeStats(&proposed, scan.Guides)
	return &GraphMutationResultDTO{
		Saved:      true,
		DirPath:    dirPath,
		Validation: AddQuestionIssues(dirPath, scan.Guides, afterVal),
		Graph:      &proposed,
		Stats:      &stats,
	}, nil
}

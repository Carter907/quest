package graph

import (
	"bytes"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"gopkg.in/yaml.v3"
)

const DefaultManifestFilename = "manifest.yaml"

type ManifestInputDTO struct {
	Title            string    `json:"title"`
	Description      string    `json:"description"`
	Authors          []string  `json:"authors,omitempty"` // nil keeps the saved authors
	License          *string   `json:"license,omitempty"` // nil keeps the saved license
	Scopes           []string  `json:"scopes"`
	RelaxedSubguides bool      `json:"relaxed_subguides"`
	StrictCoverage   bool      `json:"strict_coverage"`
	RequireSubguides bool      `json:"require_subguides"`
	Tours            []TourDTO `json:"tours"`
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
	Format           int       `yaml:"format,omitempty"`
	Title            string    `yaml:"title"`
	Description      string    `yaml:"description"`
	Authors          []string  `yaml:"authors,omitempty,flow"`
	License          string    `yaml:"license,omitempty"`
	Scopes           []string  `yaml:"scopes"`
	RelaxedSubguides bool      `yaml:"relaxed_subguides"`
	StrictCoverage   bool      `yaml:"strict_coverage"`
	RequireSubguides bool      `yaml:"require_subguides"`
	Tours            []TourDTO `yaml:"tours"`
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
		Authors:          m.Authors,
		License:          m.License,
		Scopes:           scopes,
		RelaxedSubguides: m.RelaxedSubguides,
		StrictCoverage:   m.StrictCoverage,
		RequireSubguides: m.RequireSubguides,
		Tours:            tours,
	}

	var buf bytes.Buffer
	enc := yaml.NewEncoder(&buf)
	enc.SetIndent(2)
	if err := enc.Encode(&doc); err != nil {
		_ = enc.Close()
		return nil, err
	}
	if err := enc.Close(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func writeFileAtomic(path string, data []byte) error {
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, ".qst-tmp-*")
	if err != nil {
		return err
	}
	tmpPath := tmp.Name()
	if _, err := tmp.Write(data); err != nil {
		_ = tmp.Close()
		_ = os.Remove(tmpPath)
		return err
	}
	if err := tmp.Close(); err != nil {
		_ = os.Remove(tmpPath)
		return err
	}
	if err := os.Chmod(tmpPath, 0644); err != nil {
		_ = os.Remove(tmpPath)
		return err
	}
	if err := os.Rename(tmpPath, path); err != nil {
		_ = os.Remove(tmpPath)
		return err
	}
	return nil
}

func writeManifestFile(dirPath string, filename string, m *GraphDTO) error {
	if filename == "" {
		filename = DefaultManifestFilename
	}
	data, err := serializeManifest(m)
	if err != nil {
		return err
	}
	return writeFileAtomic(filepath.Join(dirPath, filename), data)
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
		Authors:          authors,
		License:          license,
		Scopes:           scopes,
		RelaxedSubguides: input.RelaxedSubguides,
		StrictCoverage:   input.StrictCoverage,
		RequireSubguides: input.RequireSubguides,
		ManifestFile:     manifestFile,
		Guides:           []GuideSummaryDTO{},
		Tours:            tours,
	}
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

	if err := os.MkdirAll(targetDir, 0755); err != nil {
		return nil, fmt.Errorf("failed to create workspace directory: %w", err)
	}
	if err := writeManifestFile(targetDir, DefaultManifestFilename, &proposed); err != nil {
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

// UpdateManifest validates and atomically updates the workspace manifest (preserving its filename).
func UpdateManifest(dirPath string, input ManifestInputDTO) (*GraphMutationResultDTO, error) {
	currentManifest, manifestFile, err := parseManifestWithFilename(dirPath)
	if err != nil {
		return nil, err
	}
	scan, err := scanGraphDir(dirPath)
	if err != nil {
		return nil, err
	}

	proposed := manifestFromInput(input, manifestFile)
	proposed.Format = currentManifest.Format
	if input.Authors == nil {
		proposed.Authors = currentManifest.Authors
	}
	if input.License == nil {
		proposed.License = currentManifest.License
	}
	raiseFormat(&proposed)
	extra := scanExtraIssues(scan)
	beforeVal := ValidateSnapshot(currentManifest, scan.Guides, extra)
	afterVal := ValidateSnapshot(&proposed, scan.Guides, extra)
	if blocking := filterBlockingErrors(beforeVal, afterVal, ""); len(blocking) > 0 {
		return &GraphMutationResultDTO{Saved: false, Validation: finalizeValidation(blocking)}, nil
	}

	if err := writeManifestFile(dirPath, manifestFile, &proposed); err != nil {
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

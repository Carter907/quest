package graph

import (
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"gopkg.in/yaml.v3"
)

type SubGuideDTO struct {
	Guide     string `json:"guide" yaml:"guide"`
	Adherence string `json:"adherence" yaml:"adherence"`
	Segment   string `json:"segment" yaml:"segment"`
}

type GuideSummaryDTO struct {
	ID            string        `json:"id"`
	Scope         string        `json:"scope"`
	FolderPath    string        `json:"folder_path"`
	LineCount     int           `json:"line_count"`
	Prerequisites []string      `json:"prerequisites"`
	SubGuides     []SubGuideDTO `json:"sub_guides"`
}

type TourDTO struct {
	Name   string   `json:"name" yaml:"name"`
	Guides []string `json:"guides" yaml:"guides"`
}

type GraphDTO struct {
	Title            string            `json:"title" yaml:"title"`
	Description      string            `json:"description" yaml:"description"`
	Scopes           []string          `json:"scopes" yaml:"scopes"`
	Adherences       []string          `json:"adherences" yaml:"adherences"`
	RelaxedSubguides bool              `json:"relaxed_subguides" yaml:"relaxed_subguides"`
	StrictCoverage   bool              `json:"strict_coverage" yaml:"strict_coverage"`
	RequireSubguides bool              `json:"require_subguides" yaml:"require_subguides"`
	Guides           []GuideSummaryDTO `json:"guides" yaml:"-"`
	Tours            []TourDTO         `json:"tours" yaml:"tours"`
}

type GuideDetailDTO struct {
	ID            string        `json:"id" yaml:"-"`
	Scope         string        `json:"scope" yaml:"scope"`
	Path          string        `json:"-" yaml:"-"`
	FolderPath    string        `json:"folder_path" yaml:"-"`
	Body          string        `json:"body" yaml:"-"`
	LineCount     int           `json:"line_count" yaml:"-"`
	Prerequisites []string      `json:"prerequisites" yaml:"prerequisites"`
	SubGuides     []SubGuideDTO `json:"sub_guides" yaml:"sub_guides"`
	Tags          []string      `json:"tags" yaml:"tags"`
}

// LoadedWorkspace holds the parsed manifest and all guide details from a qst directory.
type LoadedWorkspace struct {
	Graph  *GraphDTO
	Guides map[string]GuideDetailDTO
}

// LoadFull parses the manifest and all markdown guides in a single pass.
// Guides in Graph.Guides are deterministically sorted by ID.
func LoadFull(dirPath string) (*LoadedWorkspace, error) {
	g, err := parseManifest(dirPath)
	if err != nil {
		return nil, fmt.Errorf("failed to parse manifest: %w", err)
	}

	guidesMap, err := parseGraphDir(dirPath)
	if err != nil {
		return nil, fmt.Errorf("failed to parse graph guides: %w", err)
	}

	summaries := make([]GuideSummaryDTO, 0, len(guidesMap))
	for _, gd := range guidesMap {
		summaries = append(summaries, GuideSummaryDTO{
			ID:            gd.ID,
			Scope:         gd.Scope,
			FolderPath:    gd.FolderPath,
			LineCount:     gd.LineCount,
			Prerequisites: gd.Prerequisites,
			SubGuides:     gd.SubGuides,
		})
	}
	sort.Slice(summaries, func(i, j int) bool {
		return summaries[i].ID < summaries[j].ID
	})
	g.Guides = summaries

	return &LoadedWorkspace{
		Graph:  g,
		Guides: guidesMap,
	}, nil
}

// Load parses and returns the graph structure from a directory.
func Load(dirPath string) (*GraphDTO, error) {
	ws, err := LoadFull(dirPath)
	if err != nil {
		return nil, err
	}
	return ws.Graph, nil
}

func parseManifest(dirPath string) (*GraphDTO, error) {
	manifestCandidates := []string{"qst.yaml", "manifest.yaml", "quest.yaml"}
	var data []byte
	var err error
	for _, cand := range manifestCandidates {
		data, err = os.ReadFile(filepath.Join(dirPath, cand))
		if err == nil {
			break
		}
	}
	if err != nil {
		return nil, fmt.Errorf("no qst.yaml, manifest.yaml, or quest.yaml found in %s", dirPath)
	}

	var g GraphDTO
	if err := yaml.Unmarshal(data, &g); err != nil {
		return nil, fmt.Errorf("failed to parse manifest: %w", err)
	}
	if g.Scopes == nil {
		g.Scopes = []string{}
	}
	if g.Adherences == nil {
		g.Adherences = []string{}
	}
	if g.Tours == nil {
		g.Tours = []TourDTO{}
	}
	for i := range g.Tours {
		if g.Tours[i].Guides == nil {
			g.Tours[i].Guides = []string{}
		}
	}
	return &g, nil
}

func parseGuideFile(filePath string) (*GuideDetailDTO, error) {
	content, err := os.ReadFile(filePath)
	if err != nil {
		return nil, err
	}

	contentStr := strings.ReplaceAll(string(content), "\r\n", "\n")
	lines := strings.Split(contentStr, "\n")

	inFrontmatter := false
	var frontmatterLines []string
	bodyStart := -1

	for i, line := range lines {
		if strings.TrimSpace(line) == "---" {
			if !inFrontmatter {
				inFrontmatter = true
				continue
			}
			bodyStart = i + 1
			break
		}
		if inFrontmatter {
			frontmatterLines = append(frontmatterLines, line)
		}
	}

	var guide GuideDetailDTO
	if len(frontmatterLines) > 0 {
		fmRaw := strings.Join(frontmatterLines, "\n")
		if err := yaml.Unmarshal([]byte(fmRaw), &guide); err != nil {
			return nil, fmt.Errorf("invalid frontmatter in %s: %w", filePath, err)
		}
	}

	var bodyLines []string
	if bodyStart != -1 && bodyStart < len(lines) {
		bodyLines = lines[bodyStart:]
	}
	if guide.Prerequisites == nil {
		guide.Prerequisites = []string{}
	}
	if guide.SubGuides == nil {
		guide.SubGuides = []SubGuideDTO{}
	}
	if guide.Tags == nil {
		guide.Tags = []string{}
	}

	guide.ID = strings.TrimSuffix(filepath.Base(filePath), filepath.Ext(filePath))
	guide.Path = filePath
	guide.LineCount = len(bodyLines)
	guide.Body = strings.Join(bodyLines, "\n")
	return &guide, nil
}

func parseGraphDir(dirPath string) (map[string]GuideDetailDTO, error) {
	guides := make(map[string]GuideDetailDTO)

	err := filepath.Walk(dirPath, func(path string, info os.FileInfo, err error) error {
		if err != nil {
			return err
		}
		if info.IsDir() {
			name := info.Name()
			if path != dirPath && (strings.HasPrefix(name, ".") || name == "public" || name == "node_modules" || name == "dist") {
				return filepath.SkipDir
			}
			return nil
		}

		if strings.HasSuffix(strings.ToLower(info.Name()), ".md") {
			g, err := parseGuideFile(path)
			if err != nil {
				return err
			}
			if rel, relErr := filepath.Rel(dirPath, filepath.Dir(path)); relErr == nil && rel != "." {
				g.FolderPath = filepath.ToSlash(rel)
			}
			if prev, exists := guides[g.ID]; exists {
				return fmt.Errorf("duplicate guide id %q in %s and %s", g.ID, prev.Path, g.Path)
			}
			guides[g.ID] = *g
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return guides, nil
}

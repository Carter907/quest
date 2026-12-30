// Package bundle compiles a graph into the files that the web viewer reads.
package bundle

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"mime"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
	"unicode"

	"github.com/Carter907/quest/packages/qst-core/curriculum"
	"github.com/Carter907/quest/packages/qst-core/graph"
	"github.com/Carter907/quest/packages/qst-core/quiz"
	"github.com/Carter907/quest/packages/qst-core/quizzes"
)

const SchemaVersion = 3

var allowedMaterialExtensions = map[string]bool{
	".json":  true,
	".png":   true,
	".jpg":   true,
	".jpeg":  true,
	".gif":   true,
	".svg":   true,
	".webp":  true,
	".avif":  true,
	".pdf":   true,
	".mp3":   true,
	".wav":   true,
	".ogg":   true,
	".mp4":   true,
	".webm":  true,
	".woff":  true,
	".woff2": true,
	".txt":   true,
}

// bundleGuideDetail is the web-safe serialized guide JSON (omits local paths, raw_content, modified_at).
type bundleGuideDetail struct {
	ID            string              `json:"id"`
	Scope         string              `json:"scope"`
	FolderPath    string              `json:"folder_path"`
	Body          string              `json:"body"`
	LineCount     int                 `json:"line_count"`
	Prerequisites []string            `json:"prerequisites"`
	SubGuides     []graph.SubGuideDTO `json:"sub_guides"`
	Tags          []string            `json:"tags"`
}

// bundleStandaloneQuizDetail is the web-safe serialized standalone quiz JSON (omits local file_path).
type bundleStandaloneQuizDetail struct {
	ID            string             `json:"id"`
	Title         string             `json:"title"`
	Description   string             `json:"description"`
	FolderPath    string             `json:"folder_path"`
	Tags          []string           `json:"tags"`
	RelatedGuides []string           `json:"related_guides"`
	Items         []quiz.QuizItemDTO `json:"items"`
}

// bundleCurriculumDetail is the web-safe serialized curriculum JSON (omits local file_path).
type bundleCurriculumDetail struct {
	ID               string                                  `json:"id"`
	Title            string                                  `json:"title"`
	Subtitle         string                                  `json:"subtitle"`
	Description      string                                  `json:"description"`
	Profile          string                                  `json:"profile"`
	TargetOutcome    string                                  `json:"target_outcome"`
	Timeline         string                                  `json:"timeline"`
	FolderPath       string                                  `json:"folder_path"`
	Tags             []string                                `json:"tags"`
	Resources        curriculum.CurriculumResourcesDTO       `json:"resources"`
	Units            []curriculum.CurriculumUnitDTO          `json:"units"`
	SignoffChecklist []curriculum.CurriculumCriterionDTO     `json:"signoff_checklist"`
	Progress         curriculum.CurriculumProgressSummaryDTO `json:"progress"`
}

// ManifestGuideSummary extends graph.GuideSummaryDTO with the compiled relative data path.
type ManifestGuideSummary struct {
	ID            string              `json:"id"`
	Scope         string              `json:"scope"`
	FolderPath    string              `json:"folder_path"`
	LineCount     int                 `json:"line_count"`
	Prerequisites []string            `json:"prerequisites"`
	SubGuides     []graph.SubGuideDTO `json:"sub_guides"`
	DataPath      string              `json:"data_path"`
}

// ManifestGraph represents the graph section inside manifest.json.
type ManifestGraph struct {
	Title            string                 `json:"title"`
	Description      string                 `json:"description"`
	Subjects         []string               `json:"subjects,omitempty"`
	Authors          []string               `json:"authors,omitempty"`
	License          *ManifestLicense       `json:"license,omitempty"`
	Sources          []graph.SourceDTO      `json:"sources,omitempty"`
	Scopes           []string               `json:"scopes"`
	RelaxedSubguides bool                   `json:"relaxed_subguides"`
	StrictCoverage   bool                   `json:"strict_coverage"`
	RequireSubguides bool                   `json:"require_subguides"`
	Tours            []graph.TourDTO        `json:"tours"`
	Guides           []ManifestGuideSummary `json:"guides"`
}

// ManifestLicense is the graph's license, ready to show. URL is empty for a license without a known link.
type ManifestLicense struct {
	Name string `json:"name"`
	URL  string `json:"url,omitempty"`
}

// ManifestStandaloneQuizSummary extends StandaloneQuizSummaryDTO with data_path.
type ManifestStandaloneQuizSummary struct {
	ID            string   `json:"id"`
	Title         string   `json:"title"`
	Description   string   `json:"description"`
	FolderPath    string   `json:"folder_path"`
	Tags          []string `json:"tags"`
	RelatedGuides []string `json:"related_guides"`
	ItemCount     int      `json:"item_count"`
	ItemIDs       []string `json:"item_ids"`
	DataPath      string   `json:"data_path"`
}

// ManifestCurriculumSummary extends curriculum metadata with the compiled data_path.
type ManifestCurriculumSummary struct {
	ID            string   `json:"id"`
	Title         string   `json:"title"`
	Subtitle      string   `json:"subtitle"`
	Description   string   `json:"description"`
	Profile       string   `json:"profile"`
	TargetOutcome string   `json:"target_outcome"`
	Timeline      string   `json:"timeline"`
	FolderPath    string   `json:"folder_path"`
	Tags          []string `json:"tags"`
	UnitCount     int      `json:"unit_count"`
	DataPath      string   `json:"data_path"`
}

// Manifest is the top-level manifest.json written into every release.
type Manifest struct {
	SchemaVersion     int                             `json:"schema_version"`
	ReleaseHash       string                          `json:"release_hash"`
	BuiltAt           string                          `json:"built_at"`
	Graph             ManifestGraph                   `json:"graph"`
	StandaloneQuizzes []ManifestStandaloneQuizSummary `json:"standalone_quizzes"`
	Curriculums       []ManifestCurriculumSummary     `json:"curriculums"`
	ItemCountsByGuide map[string]int                  `json:"item_counts_by_guide"`
}

// CompiledFile represents a single output file in a release bundle.
type CompiledFile struct {
	Path        string // Forward-slash relative path inside the release (e.g. "manifest.json", "guides/pointers.json")
	Data        []byte
	ContentType string
	Size        int64
	SHA256      string
}

// CompiledBundle holds the complete compiled output of a qst workspace.
type CompiledBundle struct {
	ReleaseHash string
	Manifest    Manifest
	Files       map[string]CompiledFile // keyed by CompiledFile.Path
	Materials   []Material              // every usable course file that a curriculum lists, even if left out
	Warnings    []string
}

// Material is a course file that a curriculum lists, such as a PDF.
type Material struct {
	Path  string // Forward-slash path in the graph's folder (e.g. ".materials/week-1.pdf")
	Title string // From the first curriculum that lists it
	Size  int64
}

// SortedFiles returns all compiled files in deterministic lexicographical path order.
func (b *CompiledBundle) SortedFiles() []CompiledFile {
	keys := make([]string, 0, len(b.Files))
	for k := range b.Files {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	out := make([]CompiledFile, 0, len(keys))
	for _, k := range keys {
		out = append(out, b.Files[k])
	}
	return out
}

// TotalSize returns the aggregate byte size of all files in the bundle.
func (b *CompiledBundle) TotalSize() int64 {
	var total int64
	for _, f := range b.Files {
		total += f.Size
	}
	return total
}

// CompileOptions configures workspace compilation.
type CompileOptions struct {
	// Now overrides the manifest built_at timestamp (defaults to time.Now().UTC()).
	Now func() time.Time
	// IncludeMaterial reports whether to include a course file, by its Material.Path. Nil includes them all.
	IncludeMaterial func(path string) bool
}

// Compile reads a qst workspace directory and builds a deterministic split-JSON CompiledBundle.
func Compile(workspaceDir string, opts CompileOptions) (*CompiledBundle, error) {
	absRoot, err := filepath.Abs(workspaceDir)
	if err != nil {
		return nil, fmt.Errorf("resolve workspace dir: %w", err)
	}
	info, err := os.Stat(absRoot)
	if err != nil {
		return nil, fmt.Errorf("workspace dir %q: %w", absRoot, err)
	}
	if !info.IsDir() {
		return nil, fmt.Errorf("workspace path %q is not a directory", absRoot)
	}

	ws, err := graph.LoadFullStrict(absRoot)
	if err != nil {
		return nil, err
	}

	items, err := quiz.GetItems(absRoot, "")
	if err != nil {
		return nil, err
	}

	standaloneList, err := quizzes.LoadAll(absRoot)
	if err != nil {
		return nil, err
	}

	media := newMediaCollector(absRoot)
	files := make(map[string]CompiledFile)

	// 1. Compile guides into guides/<slug>.json
	guideIDs := make([]string, 0, len(ws.Graph.Guides))
	for _, gs := range ws.Graph.Guides {
		guideIDs = append(guideIDs, gs.ID)
	}
	guideSlugs := assignUniqueSlugs(guideIDs)

	manifestGuides := make([]ManifestGuideSummary, 0, len(ws.Graph.Guides))
	for _, gs := range ws.Graph.Guides {
		detail := ws.Guides[gs.ID]
		rewrittenBody := media.rewriteMarkdownMedia(detail.Body, filepath.Dir(detail.Path), fmt.Sprintf("guide %q", gs.ID))

		webDetail := bundleGuideDetail{
			ID:            detail.ID,
			Scope:         detail.Scope,
			FolderPath:    detail.FolderPath,
			Body:          rewrittenBody,
			LineCount:     detail.LineCount,
			Prerequisites: nonNilStrings(detail.Prerequisites),
			SubGuides:     nonNilSubGuides(detail.SubGuides),
			Tags:          nonNilStrings(detail.Tags),
		}

		dataPath := "guides/" + guideSlugs[gs.ID] + ".json"
		raw, err := marshalCanonicalJSON(webDetail)
		if err != nil {
			return nil, fmt.Errorf("marshal guide %q: %w", gs.ID, err)
		}
		addCompiledFile(files, dataPath, raw)

		manifestGuides = append(manifestGuides, ManifestGuideSummary{
			ID:            gs.ID,
			Scope:         gs.Scope,
			FolderPath:    gs.FolderPath,
			LineCount:     gs.LineCount,
			Prerequisites: nonNilStrings(gs.Prerequisites),
			SubGuides:     nonNilSubGuides(gs.SubGuides),
			DataPath:      dataPath,
		})
	}

	// 2. Rewrite media in items.yaml and compile items.json
	itemCounts := make(map[string]int)
	for i := range items {
		rewriteQuizItemMedia(&items[i], absRoot, fmt.Sprintf("question %q", items[i].ID), media)
		if items[i].GuideID != "" {
			itemCounts[items[i].GuideID]++
		}
	}
	itemsJSON, err := marshalCanonicalJSON(items)
	if err != nil {
		return nil, fmt.Errorf("marshal items.json: %w", err)
	}
	addCompiledFile(files, "items.json", itemsJSON)

	// 3. Compile standalone quizzes into quizzes/<slug>.json
	quizIDs := make([]string, 0, len(standaloneList))
	for _, q := range standaloneList {
		quizIDs = append(quizIDs, q.ID)
	}
	quizSlugs := assignUniqueSlugs(quizIDs)

	manifestQuizzes := make([]ManifestStandaloneQuizSummary, 0, len(standaloneList))
	for i := range standaloneList {
		q := standaloneList[i]
		qDir := filepath.Dir(q.FilePath)
		where := fmt.Sprintf("quiz %q", q.ID)
		q.Description = media.rewriteMarkdownMedia(q.Description, qDir, where)
		for j := range q.Items {
			rewriteQuizItemMedia(&q.Items[j], qDir, where, media)
		}

		webQuiz := bundleStandaloneQuizDetail{
			ID:            q.ID,
			Title:         q.Title,
			Description:   q.Description,
			FolderPath:    q.FolderPath,
			Tags:          nonNilStrings(q.Tags),
			RelatedGuides: nonNilStrings(q.RelatedGuides),
			Items:         q.Items,
		}
		if webQuiz.Items == nil {
			webQuiz.Items = []quiz.QuizItemDTO{}
		}

		dataPath := "quizzes/" + quizSlugs[q.ID] + ".json"
		raw, err := marshalCanonicalJSON(webQuiz)
		if err != nil {
			return nil, fmt.Errorf("marshal standalone quiz %q: %w", q.ID, err)
		}
		addCompiledFile(files, dataPath, raw)

		manifestQuizzes = append(manifestQuizzes, ManifestStandaloneQuizSummary{
			ID:            q.ID,
			Title:         q.Title,
			Description:   q.Description,
			FolderPath:    q.FolderPath,
			Tags:          nonNilStrings(q.Tags),
			RelatedGuides: nonNilStrings(q.RelatedGuides),
			ItemCount:     len(q.Items),
			ItemIDs:       q.ItemIDs(),
			DataPath:      dataPath,
		})
	}

	// 3b. Compile curriculums into curriculums/<slug>.json and bundle safe referenced materials
	curriculumList, err := curriculum.LoadAll(absRoot, ws.Graph, standaloneList, itemCounts)
	if err != nil {
		return nil, err
	}

	// Every source is loaded now, so refuse links out of the workspace before returning any content.
	if err := rejectOutsideSources(absRoot, sourcePaths(absRoot, ws, standaloneList, curriculumList)); err != nil {
		return nil, err
	}

	curriculumIDs := make([]string, 0, len(curriculumList))
	for _, c := range curriculumList {
		curriculumIDs = append(curriculumIDs, c.ID)
	}
	curriculumSlugs := assignUniqueSlugs(curriculumIDs)

	var materials []Material
	seenMaterials := make(map[string]bool)
	manifestCurriculums := make([]ManifestCurriculumSummary, 0, len(curriculumList))
	for i := range curriculumList {
		c := curriculumList[i]
		cDir := filepath.Dir(c.FilePath)
		where := fmt.Sprintf("curriculum %q", c.ID)
		c.Description = media.rewriteMarkdownMedia(c.Description, cDir, where)

		for ui := range c.Units {
			c.Units[ui].Goal = media.rewriteMarkdownMedia(c.Units[ui].Goal, cDir, where)
			for pi := range c.Units[ui].Projects {
				c.Units[ui].Projects[pi].Summary = media.rewriteMarkdownMedia(c.Units[ui].Projects[pi].Summary, cDir, where)
			}
			for mi := range c.Units[ui].Materials {
				m := &c.Units[ui].Materials[mi]
				material, dataPath, warn := bundleCurriculumMaterial(absRoot, m.Path, opts.IncludeMaterial, files)
				if warn != "" {
					media.warnings = append(media.warnings, warn)
				}
				m.Exists = dataPath != ""
				m.DataPath = dataPath
				if material.Path != "" && !seenMaterials[material.Path] {
					seenMaterials[material.Path] = true
					material.Title = m.Title
					materials = append(materials, material)
				}
			}
		}

		webCurr := bundleCurriculumDetail{
			ID:               c.ID,
			Title:            c.Title,
			Subtitle:         c.Subtitle,
			Description:      c.Description,
			Profile:          c.Profile,
			TargetOutcome:    c.TargetOutcome,
			Timeline:         c.Timeline,
			FolderPath:       c.FolderPath,
			Tags:             nonNilStrings(c.Tags),
			Resources:        c.Resources,
			Units:            c.Units,
			SignoffChecklist: c.SignoffChecklist,
			Progress:         c.Progress,
		}

		dataPath := "curriculums/" + curriculumSlugs[c.ID] + ".json"
		raw, err := marshalCanonicalJSON(webCurr)
		if err != nil {
			return nil, fmt.Errorf("marshal curriculum %q: %w", c.ID, err)
		}
		addCompiledFile(files, dataPath, raw)

		manifestCurriculums = append(manifestCurriculums, ManifestCurriculumSummary{
			ID:            c.ID,
			Title:         c.Title,
			Subtitle:      c.Subtitle,
			Description:   c.Description,
			Profile:       c.Profile,
			TargetOutcome: c.TargetOutcome,
			Timeline:      c.Timeline,
			FolderPath:    c.FolderPath,
			Tags:          nonNilStrings(c.Tags),
			UnitCount:     len(c.Units),
			DataPath:      dataPath,
		})
	}

	// 4. Add collected media files
	for relPath, data := range media.files {
		addCompiledFile(files, relPath, data)
	}

	// 5. Build Manifest (excluding release_hash and built_at for deterministic hashing)
	manifest := Manifest{
		SchemaVersion: SchemaVersion,
		Graph: ManifestGraph{
			Title:            ws.Graph.Title,
			Description:      ws.Graph.Description,
			Subjects:         publishedNames(ws.Graph.Subjects),
			Authors:          publishedNames(ws.Graph.Authors),
			License:          publishedLicense(ws.Graph.License),
			Sources:          graph.ShownSources(ws.Graph.Sources),
			Scopes:           nonNilStrings(ws.Graph.Scopes),
			RelaxedSubguides: ws.Graph.RelaxedSubguides,
			StrictCoverage:   ws.Graph.StrictCoverage,
			RequireSubguides: ws.Graph.RequireSubguides,
			Tours:            nonNilTours(ws.Graph.Tours),
			Guides:           manifestGuides,
		},
		StandaloneQuizzes: manifestQuizzes,
		Curriculums:       manifestCurriculums,
		ItemCountsByGuide: itemCounts,
	}

	releaseHash, err := computeReleaseHash(manifest, files)
	if err != nil {
		return nil, fmt.Errorf("compute release hash: %w", err)
	}
	nowFn := opts.Now
	if nowFn == nil {
		nowFn = func() time.Time { return time.Now().UTC() }
	}
	manifest.ReleaseHash = releaseHash
	manifest.BuiltAt = nowFn().UTC().Format(time.RFC3339)

	manifestJSON, err := marshalCanonicalJSON(manifest)
	if err != nil {
		return nil, fmt.Errorf("marshal manifest.json: %w", err)
	}
	addCompiledFile(files, "manifest.json", manifestJSON)

	return &CompiledBundle{
		ReleaseHash: releaseHash,
		Manifest:    manifest,
		Files:       files,
		Materials:   materials,
		Warnings:    media.warnings,
	}, nil
}

// WriteOptions controls how a CompiledBundle is emitted to disk.
type WriteOptions struct {
	// Standalone writes a website that works in any folder, as WriteZip does.
	Standalone bool
	// ViewerDir is the path to the viewer's export build (required when Standalone is true).
	ViewerDir string
	// Clean removes outDir before writing when true.
	Clean bool
}

// WriteToDir writes the compiled bundle to outDir.
// In data-only mode (Standalone == false), files are written directly under outDir (manifest.json, guides/*, ...).
// In standalone mode (Standalone == true), ViewerDir is copied to outDir and data files are written under outDir/data/.
// Search engines are asked not to list it.
func (b *CompiledBundle) WriteToDir(outDir string, opts WriteOptions) error {
	var site SiteOptions
	if opts.Standalone {
		if strings.TrimSpace(opts.ViewerDir) == "" {
			return fmt.Errorf("standalone export requires the viewer's export build (--viewer-dir)")
		}
		site = SiteOptions{Viewer: os.DirFS(opts.ViewerDir)}
		if _, err := siteIndex(site); err != nil {
			return fmt.Errorf("viewer directory %q: %w", opts.ViewerDir, err)
		}
	}

	if opts.Clean {
		if err := os.RemoveAll(outDir); err != nil {
			return fmt.Errorf("clean output dir: %w", err)
		}
	}
	if err := os.MkdirAll(outDir, 0755); err != nil {
		return fmt.Errorf("create output dir: %w", err)
	}

	write := func(name string, data []byte) error {
		dest := filepath.Join(outDir, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(dest), 0755); err != nil {
			return err
		}
		return os.WriteFile(dest, data, 0644)
	}
	if opts.Standalone {
		return b.eachSiteFile(site, write)
	}
	for _, f := range b.SortedFiles() {
		if err := write(f.Path, f.Data); err != nil {
			return fmt.Errorf("write %s: %w", f.Path, err)
		}
	}
	return nil
}

func rewriteQuizItemMedia(item *quiz.QuizItemDTO, baseDir string, where string, media *mediaCollector) {
	item.Prompt = media.rewriteMarkdownMedia(item.Prompt, baseDir, where)
	item.Feedback = media.rewriteMarkdownMedia(item.Feedback, baseDir, where)
	item.Solution = media.rewriteMarkdownMedia(item.Solution, baseDir, where)
	for i := range item.Choices {
		item.Choices[i].Text = media.rewriteMarkdownMedia(item.Choices[i].Text, baseDir, where)
		item.Choices[i].Feedback = media.rewriteMarkdownMedia(item.Choices[i].Feedback, baseDir, where)
	}
}

func computeReleaseHash(manifestWithoutMeta Manifest, files map[string]CompiledFile) (string, error) {
	h := sha256.New()

	manifestBase, err := marshalCanonicalJSON(manifestWithoutMeta)
	if err != nil {
		return "", err
	}
	h.Write([]byte("manifest-base\n"))
	h.Write(manifestBase)
	h.Write([]byte("\n"))

	paths := make([]string, 0, len(files))
	for p := range files {
		paths = append(paths, p)
	}
	sort.Strings(paths)

	for _, p := range paths {
		f := files[p]
		h.Write([]byte(p))
		h.Write([]byte{0})
		h.Write([]byte(f.SHA256))
		h.Write([]byte{'\n'})
	}

	sum := hex.EncodeToString(h.Sum(nil))
	return sum[:16], nil
}

func addCompiledFile(files map[string]CompiledFile, relPath string, data []byte) {
	sum := sha256.Sum256(data)
	files[relPath] = CompiledFile{
		Path:        relPath,
		Data:        data,
		ContentType: detectContentType(relPath),
		Size:        int64(len(data)),
		SHA256:      hex.EncodeToString(sum[:]),
	}
}

func detectContentType(relPath string) string {
	ext := strings.ToLower(filepath.Ext(relPath))
	switch ext {
	case ".json":
		return "application/json; charset=utf-8"
	case ".html":
		return "text/html; charset=utf-8"
	case ".css":
		return "text/css; charset=utf-8"
	case ".js", ".mjs":
		return "application/javascript; charset=utf-8"
	case ".svg":
		return "image/svg+xml"
	case ".png":
		return "image/png"
	case ".jpg", ".jpeg":
		return "image/jpeg"
	case ".gif":
		return "image/gif"
	case ".webp":
		return "image/webp"
	case ".woff2":
		return "font/woff2"
	case ".woff":
		return "font/woff"
	case ".pdf":
		return "application/pdf"
	}
	if detected := mime.TypeByExtension(ext); detected != "" {
		return detected
	}
	return "application/octet-stream"
}

func marshalCanonicalJSON(v any) ([]byte, error) {
	data, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return nil, err
	}
	return append(data, '\n'), nil
}

// assignUniqueSlugs maps each ID to a deterministic, URL-safe, collision-free filename stem.
func assignUniqueSlugs(ids []string) map[string]string {
	sortedIDs := append([]string(nil), ids...)
	sort.Strings(sortedIDs)

	rawCounts := make(map[string]int, len(sortedIDs))
	rawSlugs := make(map[string]string, len(sortedIDs))
	for _, id := range sortedIDs {
		s := sanitizeSlug(id)
		rawSlugs[id] = s
		rawCounts[s]++
	}

	result := make(map[string]string, len(sortedIDs))
	used := make(map[string]bool, len(sortedIDs))
	for _, id := range sortedIDs {
		base := rawSlugs[id]
		slug := base
		if rawCounts[base] > 1 || used[slug] {
			sum := sha256.Sum256([]byte(id))
			slug = fmt.Sprintf("%s-%s", base, hex.EncodeToString(sum[:])[:8])
		}
		used[slug] = true
		result[id] = slug
	}
	return result
}

func sanitizeSlug(id string) string {
	var b strings.Builder
	prevDash := false
	for _, r := range strings.TrimSpace(id) {
		if r == '/' || r == '\\' {
			b.WriteString("__")
			prevDash = false
			continue
		}
		lr := unicode.ToLower(r)
		if (lr >= 'a' && lr <= 'z') || (lr >= '0' && lr <= '9') || lr == '_' {
			b.WriteRune(lr)
			prevDash = false
		} else if !prevDash {
			b.WriteRune('-')
			prevDash = true
		}
	}
	s := strings.Trim(b.String(), "-")
	if s == "" {
		sum := sha256.Sum256([]byte(id))
		return "item-" + hex.EncodeToString(sum[:])[:8]
	}
	return s
}

// publishedNames drops blank names, because compiling doesn't enforce the graph rules.
func publishedNames(names []string) []string {
	var published []string
	for _, name := range names {
		if name = strings.TrimSpace(name); name != "" {
			published = append(published, name)
		}
	}
	return published
}

func publishedLicense(text string) *ManifestLicense {
	license := graph.ResolveLicense(text)
	if license.Name == "" {
		return nil
	}
	return &ManifestLicense{Name: license.Name, URL: license.URL}
}

func nonNilStrings(s []string) []string {
	if s == nil {
		return []string{}
	}
	return s
}

func nonNilSubGuides(s []graph.SubGuideDTO) []graph.SubGuideDTO {
	if s == nil {
		return []graph.SubGuideDTO{}
	}
	return s
}

func nonNilTours(s []graph.TourDTO) []graph.TourDTO {
	if s == nil {
		return []graph.TourDTO{}
	}
	return s
}

// bundleCurriculumMaterial finds a course file and adds it to files if include allows it. The returned material has no
// path if the file can't be used. The data path is empty if the file was left out.
func bundleCurriculumMaterial(
	absRoot string,
	rawPath string,
	include func(path string) bool,
	files map[string]CompiledFile,
) (material Material, dataPath string, warning string) {
	trimmed := strings.TrimSpace(rawPath)
	if trimmed == "" {
		return Material{}, "", ""
	}

	targetReal, err := curriculum.ValidateMaterialPathWithExts(absRoot, trimmed, allowedMaterialExtensions)
	if err != nil {
		return Material{}, "", fmt.Sprintf("curriculum material %q skipped: %v", rawPath, err)
	}

	info, err := os.Stat(targetReal)
	if err != nil {
		return Material{}, "", fmt.Sprintf("curriculum material %q unreadable: %v", rawPath, err)
	}

	rootReal, err := filepath.EvalSymlinks(filepath.Clean(absRoot))
	if err != nil {
		return Material{}, "", fmt.Sprintf("curriculum material %q failed to resolve workspace root: %v", rawPath, err)
	}
	rel, err := filepath.Rel(rootReal, targetReal)
	if err != nil {
		return Material{}, "", fmt.Sprintf("curriculum material %q failed to compute relative path: %v", rawPath, err)
	}

	relSlash := filepath.ToSlash(rel)
	material = Material{Path: relSlash, Size: info.Size()}
	if include != nil && !include(relSlash) {
		return material, "", ""
	}

	data, err := os.ReadFile(targetReal)
	if err != nil {
		return Material{}, "", fmt.Sprintf("curriculum material %q unreadable: %v", rawPath, err)
	}

	// Strip leading dot from directory segments like ".materials/" or ".references/" so R2/data paths stay clean.
	if strings.HasPrefix(relSlash, ".materials/") {
		relSlash = strings.TrimPrefix(relSlash, ".materials/")
	} else if strings.HasPrefix(relSlash, ".references/") {
		relSlash = "references/" + strings.TrimPrefix(relSlash, ".references/")
	}
	dataPath = "materials/" + visiblePath(relSlash)
	if _, exists := files[dataPath]; !exists {
		addCompiledFile(files, dataPath, data)
	}
	return material, dataPath, ""
}

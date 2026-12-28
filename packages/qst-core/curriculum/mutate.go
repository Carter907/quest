package curriculum

import (
	"bytes"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"unicode"

	"github.com/Carter907/quest/packages/qst-core/internal/atomicfile"
	"github.com/Carter907/quest/packages/qst-core/internal/graphlock"
	"github.com/Carter907/quest/packages/qst-core/practice"
	"github.com/Carter907/quest/packages/qst-core/revision"

	"gopkg.in/yaml.v3"
)

// --- Mutation Input & Result DTOs ---

type GuideRefInputDTO struct {
	ID            string `json:"id"`
	Title         string `json:"title"`
	SuggestedPath string `json:"suggested_path"`
	Optional      bool   `json:"optional"`
}

type QuizRefInputDTO struct {
	ID               string  `json:"id"`
	Title            string  `json:"title"`
	SuggestedPath    string  `json:"suggested_path"`
	MasteryThreshold float64 `json:"mastery_threshold"`
	Optional         bool    `json:"optional"`
}

type ReadingInputDTO struct {
	ID       string `json:"id"`
	Title    string `json:"title"`
	URL      string `json:"url"`
	Source   string `json:"source"`
	Optional bool   `json:"optional"`
}

type ProjectInputDTO struct {
	ID       string            `json:"id"`
	Title    string            `json:"title"`
	Summary  string            `json:"summary"`
	Path     string            `json:"path"`
	Commands map[string]string `json:"commands"`
	Optional bool              `json:"optional"`
}

type MaterialInputDTO struct {
	Title string `json:"title"`
	Path  string `json:"path"`
}

type CriterionInputDTO struct {
	ID   string `json:"id"`
	Text string `json:"text"`
}

type UnitInputDTO struct {
	ID           string              `json:"id"`
	Title        string              `json:"title"`
	Goal         string              `json:"goal"`
	TimeBudget   string              `json:"time_budget"`
	Topics       []string            `json:"topics"`
	Guides       []GuideRefInputDTO  `json:"guides"`
	Quizzes      []QuizRefInputDTO   `json:"quizzes"`
	Readings     []ReadingInputDTO   `json:"readings"`
	Projects     []ProjectInputDTO   `json:"projects"`
	Materials    []MaterialInputDTO  `json:"materials"`
	DoneCriteria []CriterionInputDTO `json:"done_criteria"`
}

type CurriculumInputDTO struct {
	ID               string                 `json:"id"`
	Title            string                 `json:"title"`
	Subtitle         string                 `json:"subtitle"`
	Description      string                 `json:"description"`
	Profile          string                 `json:"profile"`
	TargetOutcome    string                 `json:"target_outcome"`
	Timeline         string                 `json:"timeline"`
	Tags             []string               `json:"tags"`
	Resources        CurriculumResourcesDTO `json:"resources"`
	Units            []UnitInputDTO         `json:"units"`
	SignoffChecklist []CriterionInputDTO    `json:"signoff_checklist"`
	BaseRevision     string                 `json:"base_revision,omitempty"` // the Revision this edit started from, used by Save
}

type CreateCurriculumRequest struct {
	FolderPath string             `json:"folder_path"`
	Curriculum CurriculumInputDTO `json:"curriculum"`
}

type RenameCurriculumResultDTO struct {
	NewID          string `json:"new_id"`
	NewFilePath    string `json:"new_file_path"`
	MigratedChecks int    `json:"migrated_checks"`
}

type DeleteCurriculumResultDTO struct {
	DeletedFilePath string `json:"deleted_file_path"`
	ClearedChecks   int    `json:"cleared_checks"`
}

// --- Canonical YAML Serialization Structs ---

type yamlGuideRef struct {
	ID            string `yaml:"id"`
	Title         string `yaml:"title,omitempty"`
	SuggestedPath string `yaml:"suggested_path,omitempty"`
	Optional      bool   `yaml:"optional,omitempty"`
}

func (g yamlGuideRef) MarshalYAML() (interface{}, error) {
	if g.Title == "" && g.SuggestedPath == "" && !g.Optional {
		return g.ID, nil
	}
	type plain yamlGuideRef
	return plain(g), nil
}

type yamlQuizRef struct {
	ID               string  `yaml:"id"`
	Title            string  `yaml:"title,omitempty"`
	SuggestedPath    string  `yaml:"suggested_path,omitempty"`
	MasteryThreshold float64 `yaml:"mastery_threshold,omitempty"`
	Optional         bool    `yaml:"optional,omitempty"`
}

func (q yamlQuizRef) MarshalYAML() (interface{}, error) {
	hasCustomThreshold := q.MasteryThreshold > 0 && q.MasteryThreshold != DefaultQuizMasteryThreshold
	if q.Title == "" && q.SuggestedPath == "" && !hasCustomThreshold && !q.Optional {
		return q.ID, nil
	}
	type plain yamlQuizRef
	out := plain(q)
	if !hasCustomThreshold {
		out.MasteryThreshold = 0
	}
	return out, nil
}

type yamlCriterion struct {
	ID   string `yaml:"id,omitempty"`
	Text string `yaml:"text"`
}

type yamlReading struct {
	ID       string `yaml:"id,omitempty"`
	Title    string `yaml:"title"`
	URL      string `yaml:"url,omitempty"`
	Source   string `yaml:"source,omitempty"`
	Optional bool   `yaml:"optional,omitempty"`
}

type yamlProject struct {
	ID       string            `yaml:"id,omitempty"`
	Title    string            `yaml:"title"`
	Summary  string            `yaml:"summary,omitempty"`
	Path     string            `yaml:"path,omitempty"`
	Commands map[string]string `yaml:"commands,omitempty"`
	Optional bool              `yaml:"optional,omitempty"`
}

type yamlMaterial struct {
	Title string `yaml:"title,omitempty"`
	Path  string `yaml:"path"`
}

type yamlResourceLink struct {
	Title string `yaml:"title"`
	URL   string `yaml:"url,omitempty"`
	Note  string `yaml:"note,omitempty"`
}

type yamlTriageRow struct {
	Priority string `yaml:"priority"`
	Section  string `yaml:"section"`
	Note     string `yaml:"note,omitempty"`
}

type yamlResourceTriage struct {
	Source string          `yaml:"source"`
	Path   string          `yaml:"path,omitempty"`
	Rows   []yamlTriageRow `yaml:"rows,omitempty"`
}

type yamlResources struct {
	PrimarySpine []yamlResourceLink   `yaml:"primary_spine,omitempty"`
	Triage       []yamlResourceTriage `yaml:"triage,omitempty"`
}

type yamlUnit struct {
	ID           string          `yaml:"id"`
	Title        string          `yaml:"title"`
	Goal         string          `yaml:"goal,omitempty"`
	TimeBudget   string          `yaml:"time_budget,omitempty"`
	Topics       []string        `yaml:"topics,omitempty"`
	Guides       []yamlGuideRef  `yaml:"guides,omitempty"`
	Quizzes      []yamlQuizRef   `yaml:"quizzes,omitempty"`
	Readings     []yamlReading   `yaml:"readings,omitempty"`
	Projects     []yamlProject   `yaml:"projects,omitempty"`
	Materials    []yamlMaterial  `yaml:"materials,omitempty"`
	DoneCriteria []yamlCriterion `yaml:"done_criteria,omitempty"`
}

type yamlCurriculumDoc struct {
	ID               string          `yaml:"id"`
	Title            string          `yaml:"title"`
	Subtitle         string          `yaml:"subtitle,omitempty"`
	Description      string          `yaml:"description,omitempty"`
	Profile          string          `yaml:"profile,omitempty"`
	TargetOutcome    string          `yaml:"target_outcome,omitempty"`
	Timeline         string          `yaml:"timeline,omitempty"`
	Tags             []string        `yaml:"tags,omitempty"`
	Resources        *yamlResources  `yaml:"resources,omitempty"`
	Units            []yamlUnit      `yaml:"units"`
	SignoffChecklist []yamlCriterion `yaml:"signoff_checklist,omitempty"`
}

// --- Validation & Path Helpers ---

func validateCurriculumID(raw string) (string, error) {
	id := strings.TrimSpace(raw)
	if id == "" {
		return "", fmt.Errorf("curriculum id cannot be empty")
	}
	if strings.Contains(id, "::") {
		return "", fmt.Errorf("curriculum id cannot contain '::'")
	}
	if strings.ContainsAny(id, `/\:*?"<>|`) {
		return "", fmt.Errorf("curriculum id contains invalid filename characters")
	}
	if id == "." || id == ".." || strings.HasPrefix(id, ".") {
		return "", fmt.Errorf("curriculum id cannot start with '.'")
	}
	for _, r := range id {
		if unicode.IsControl(r) {
			return "", fmt.Errorf("curriculum id contains control characters")
		}
	}
	return id, nil
}

func normalizeFolderPath(raw string) (string, error) {
	trimmed := strings.TrimSpace(strings.ReplaceAll(raw, `\`, `/`))
	trimmed = strings.Trim(trimmed, "/")
	if trimmed == "" {
		return "", nil
	}
	parts := strings.Split(trimmed, "/")
	cleanParts := make([]string, 0, len(parts))
	for _, seg := range parts {
		s := strings.TrimSpace(seg)
		if s == "" {
			continue
		}
		if s == "." || s == ".." || strings.HasPrefix(s, ".") {
			return "", fmt.Errorf("invalid folder segment %q", seg)
		}
		if strings.ContainsAny(s, `:*?"<>|`) {
			return "", fmt.Errorf("folder segment %q contains invalid characters", seg)
		}
		cleanParts = append(cleanParts, s)
	}
	return strings.Join(cleanParts, "/"), nil
}

func targetCurriculumPath(dirPath string, folderPath string, id string) (string, error) {
	cleanID, err := validateCurriculumID(id)
	if err != nil {
		return "", err
	}
	cleanFolder, err := normalizeFolderPath(folderPath)
	if err != nil {
		return "", err
	}

	cDir := filepath.Clean(curriculumsDir(dirPath))
	var full string
	if cleanFolder == "" {
		full = filepath.Join(cDir, cleanID+".yaml")
	} else {
		full = filepath.Join(cDir, filepath.FromSlash(cleanFolder), cleanID+".yaml")
	}
	cleanFull := filepath.Clean(full)
	rel, err := filepath.Rel(cDir, cleanFull)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return "", fmt.Errorf("target path escapes curriculums directory")
	}
	return cleanFull, nil
}

func pruneEmptyDirs(dirPath string, stopAt string) {
	stopClean := filepath.Clean(stopAt)
	cur := filepath.Clean(dirPath)
	for cur != stopClean && strings.HasPrefix(cur, stopClean+string(filepath.Separator)) {
		entries, err := os.ReadDir(cur)
		if err != nil || len(entries) > 0 {
			return
		}
		if err := os.Remove(cur); err != nil {
			return
		}
		cur = filepath.Dir(cur)
	}
}

func buildYAMLDoc(id string, input CurriculumInputDTO) (*yamlCurriculumDoc, error) {
	title := strings.TrimSpace(input.Title)
	if title == "" {
		return nil, fmt.Errorf("curriculum title cannot be empty")
	}

	tags := make([]string, 0, len(input.Tags))
	for _, t := range input.Tags {
		if s := strings.TrimSpace(t); s != "" {
			tags = append(tags, s)
		}
	}

	// Resources
	var resPtr *yamlResources
	spine := make([]yamlResourceLink, 0, len(input.Resources.PrimarySpine))
	for _, r := range input.Resources.PrimarySpine {
		if strings.TrimSpace(r.Title) == "" && strings.TrimSpace(r.URL) == "" {
			continue
		}
		spine = append(spine, yamlResourceLink{
			Title: strings.TrimSpace(r.Title),
			URL:   strings.TrimSpace(r.URL),
			Note:  strings.TrimSpace(r.Note),
		})
	}
	triage := make([]yamlResourceTriage, 0, len(input.Resources.Triage))
	for _, tr := range input.Resources.Triage {
		src := strings.TrimSpace(tr.Source)
		if src == "" && len(tr.Rows) == 0 {
			continue
		}
		rows := make([]yamlTriageRow, 0, len(tr.Rows))
		for _, row := range tr.Rows {
			if strings.TrimSpace(row.Section) == "" && strings.TrimSpace(row.Note) == "" {
				continue
			}
			prio := strings.TrimSpace(row.Priority)
			if prio == "" {
				prio = "use"
			}
			rows = append(rows, yamlTriageRow{
				Priority: prio,
				Section:  strings.TrimSpace(row.Section),
				Note:     strings.TrimSpace(row.Note),
			})
		}
		triage = append(triage, yamlResourceTriage{
			Source: src,
			Path:   strings.TrimSpace(tr.Path),
			Rows:   rows,
		})
	}
	if len(spine) > 0 || len(triage) > 0 {
		resPtr = &yamlResources{
			PrimarySpine: spine,
			Triage:       triage,
		}
	}

	// Units
	seenUnitIDs := make(map[string]bool, len(input.Units))
	units := make([]yamlUnit, 0, len(input.Units))
	for ui, u := range input.Units {
		uid := strings.TrimSpace(u.ID)
		if uid == "" {
			uid = fmt.Sprintf("unit-%d", ui+1)
		}
		if strings.Contains(uid, "::") {
			return nil, fmt.Errorf("unit id %q cannot contain '::'", uid)
		}
		if seenUnitIDs[uid] {
			return nil, fmt.Errorf("duplicate unit id %q", uid)
		}
		seenUnitIDs[uid] = true

		uTitle := strings.TrimSpace(u.Title)
		if uTitle == "" {
			uTitle = uid
		}

		topics := make([]string, 0, len(u.Topics))
		for _, tp := range u.Topics {
			if s := strings.TrimSpace(tp); s != "" {
				topics = append(topics, s)
			}
		}

		guides := make([]yamlGuideRef, 0, len(u.Guides))
		for _, g := range u.Guides {
			gid := strings.TrimSpace(g.ID)
			if gid == "" {
				continue
			}
			gTitle := strings.TrimSpace(g.Title)
			if gTitle == gid {
				gTitle = ""
			}
			guides = append(guides, yamlGuideRef{
				ID:            gid,
				Title:         gTitle,
				SuggestedPath: strings.TrimSpace(g.SuggestedPath),
				Optional:      g.Optional,
			})
		}

		quizzesOut := make([]yamlQuizRef, 0, len(u.Quizzes))
		for _, q := range u.Quizzes {
			qid := strings.TrimSpace(q.ID)
			if qid == "" {
				continue
			}
			qTitle := strings.TrimSpace(q.Title)
			if qTitle == qid {
				qTitle = ""
			}
			threshold := q.MasteryThreshold
			if threshold < 0 || threshold > 1 {
				return nil, fmt.Errorf("quiz %q mastery_threshold must be between 0 and 1", qid)
			}
			quizzesOut = append(quizzesOut, yamlQuizRef{
				ID:               qid,
				Title:            qTitle,
				SuggestedPath:    strings.TrimSpace(q.SuggestedPath),
				MasteryThreshold: threshold,
				Optional:         q.Optional,
			})
		}

		readings := make([]yamlReading, 0, len(u.Readings))
		for ri, r := range u.Readings {
			rTitle := strings.TrimSpace(r.Title)
			if rTitle == "" {
				continue
			}
			rid := strings.TrimSpace(r.ID)
			if rid == "" {
				rid = fmt.Sprintf("reading_%d", ri+1)
			}
			readings = append(readings, yamlReading{
				ID:       rid,
				Title:    rTitle,
				URL:      strings.TrimSpace(r.URL),
				Source:   strings.TrimSpace(r.Source),
				Optional: r.Optional,
			})
		}

		projects := make([]yamlProject, 0, len(u.Projects))
		for pi, p := range u.Projects {
			pTitle := strings.TrimSpace(p.Title)
			if pTitle == "" {
				continue
			}
			pid := strings.TrimSpace(p.ID)
			if pid == "" {
				pid = fmt.Sprintf("project_%d", pi+1)
			}
			cmds := make(map[string]string)
			for k, v := range p.Commands {
				kt := strings.TrimSpace(k)
				vt := strings.TrimSpace(v)
				if kt != "" && vt != "" {
					cmds[kt] = vt
				}
			}
			if len(cmds) == 0 {
				cmds = nil
			}
			projects = append(projects, yamlProject{
				ID:       pid,
				Title:    pTitle,
				Summary:  strings.TrimSpace(p.Summary),
				Path:     strings.TrimSpace(p.Path),
				Commands: cmds,
				Optional: p.Optional,
			})
		}

		materials := make([]yamlMaterial, 0, len(u.Materials))
		for _, m := range u.Materials {
			mPath := strings.TrimSpace(m.Path)
			if mPath == "" {
				continue
			}
			materials = append(materials, yamlMaterial{
				Title: strings.TrimSpace(m.Title),
				Path:  mPath,
			})
		}

		criteria := make([]yamlCriterion, 0, len(u.DoneCriteria))
		for ci, c := range u.DoneCriteria {
			cText := strings.TrimSpace(c.Text)
			if cText == "" {
				continue
			}
			cid := strings.TrimSpace(c.ID)
			if cid == "" {
				cid = fmt.Sprintf("item_%d", ci+1)
			}
			criteria = append(criteria, yamlCriterion{
				ID:   cid,
				Text: cText,
			})
		}

		units = append(units, yamlUnit{
			ID:           uid,
			Title:        uTitle,
			Goal:         strings.TrimSpace(u.Goal),
			TimeBudget:   strings.TrimSpace(u.TimeBudget),
			Topics:       topics,
			Guides:       guides,
			Quizzes:      quizzesOut,
			Readings:     readings,
			Projects:     projects,
			Materials:    materials,
			DoneCriteria: criteria,
		})
	}

	signoff := make([]yamlCriterion, 0, len(input.SignoffChecklist))
	for si, s := range input.SignoffChecklist {
		sText := strings.TrimSpace(s.Text)
		if sText == "" {
			continue
		}
		sid := strings.TrimSpace(s.ID)
		if sid == "" {
			sid = fmt.Sprintf("item_%d", si+1)
		}
		signoff = append(signoff, yamlCriterion{
			ID:   sid,
			Text: sText,
		})
	}

	return &yamlCurriculumDoc{
		ID:               id,
		Title:            title,
		Subtitle:         strings.TrimSpace(input.Subtitle),
		Description:      strings.TrimSpace(input.Description),
		Profile:          strings.TrimSpace(input.Profile),
		TargetOutcome:    strings.TrimSpace(input.TargetOutcome),
		Timeline:         strings.TrimSpace(input.Timeline),
		Tags:             tags,
		Resources:        resPtr,
		Units:            units,
		SignoffChecklist: signoff,
	}, nil
}

func encodeCurriculumDoc(doc *yamlCurriculumDoc) ([]byte, error) {
	var buf bytes.Buffer
	enc := yaml.NewEncoder(&buf)
	enc.SetIndent(2)
	if err := enc.Encode(doc); err != nil {
		_ = enc.Close()
		return nil, err
	}
	if err := enc.Close(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func rawToInput(p parsedCurriculum) CurriculumInputDTO {
	raw := p.raw
	units := make([]UnitInputDTO, 0, len(raw.Units))
	for ui, ru := range raw.Units {
		uid := strings.TrimSpace(ru.ID)
		if uid == "" {
			uid = fmt.Sprintf("unit-%d", ui+1)
		}
		guides := make([]GuideRefInputDTO, 0, len(ru.Guides))
		for _, rg := range ru.Guides {
			guides = append(guides, GuideRefInputDTO{
				ID:            rg.ID,
				Title:         rg.Title,
				SuggestedPath: rg.SuggestedPath,
				Optional:      rg.Optional,
			})
		}
		quizzesOut := make([]QuizRefInputDTO, 0, len(ru.Quizzes))
		for _, rq := range ru.Quizzes {
			quizzesOut = append(quizzesOut, QuizRefInputDTO{
				ID:               rq.ID,
				Title:            rq.Title,
				SuggestedPath:    rq.SuggestedPath,
				MasteryThreshold: rq.MasteryThreshold,
				Optional:         rq.Optional,
			})
		}
		readings := make([]ReadingInputDTO, 0, len(ru.Readings))
		for _, rr := range ru.Readings {
			readings = append(readings, ReadingInputDTO{
				ID:       rr.ID,
				Title:    rr.Title,
				URL:      rr.URL,
				Source:   rr.Source,
				Optional: rr.Optional,
			})
		}
		projects := make([]ProjectInputDTO, 0, len(ru.Projects))
		for _, rp := range ru.Projects {
			projects = append(projects, ProjectInputDTO{
				ID:       rp.ID,
				Title:    rp.Title,
				Summary:  rp.Summary,
				Path:     rp.Path,
				Commands: rp.Commands,
				Optional: rp.Optional,
			})
		}
		materials := make([]MaterialInputDTO, 0, len(ru.Materials))
		for _, rm := range ru.Materials {
			materials = append(materials, MaterialInputDTO{
				Title: rm.Title,
				Path:  rm.Path,
			})
		}
		criteria := make([]CriterionInputDTO, 0, len(ru.DoneCriteria))
		for _, rc := range ru.DoneCriteria {
			criteria = append(criteria, CriterionInputDTO{
				ID:   rc.ID,
				Text: rc.Text,
			})
		}
		units = append(units, UnitInputDTO{
			ID:           uid,
			Title:        ru.Title,
			Goal:         ru.Goal,
			TimeBudget:   ru.TimeBudget,
			Topics:       ru.Topics,
			Guides:       guides,
			Quizzes:      quizzesOut,
			Readings:     readings,
			Projects:     projects,
			Materials:    materials,
			DoneCriteria: criteria,
		})
	}
	signoff := make([]CriterionInputDTO, 0, len(raw.SignoffChecklist))
	for _, rs := range raw.SignoffChecklist {
		signoff = append(signoff, CriterionInputDTO{
			ID:   rs.ID,
			Text: rs.Text,
		})
	}
	return CurriculumInputDTO{
		ID:               p.id,
		Title:            raw.Title,
		Subtitle:         raw.Subtitle,
		Description:      raw.Description,
		Profile:          raw.Profile,
		TargetOutcome:    raw.TargetOutcome,
		Timeline:         raw.Timeline,
		Tags:             raw.Tags,
		Resources:        raw.Resources,
		Units:            units,
		SignoffChecklist: signoff,
	}
}

func findParsedByID(all []parsedCurriculum, id string) (*parsedCurriculum, error) {
	for i := range all {
		if all[i].id == id {
			return &all[i], nil
		}
	}
	return nil, fmt.Errorf("curriculum %q not found", id)
}

// --- Exported Curriculum Lifecycle Operations ---

// Create validates and writes a new curriculum YAML file under <dirPath>/curriculums/.
func Create(dirPath string, req CreateCurriculumRequest) (*CurriculumDetailDTO, error) {
	unlock, err := graphlock.Lock(dirPath)
	if err != nil {
		return nil, err
	}
	defer unlock()

	cleanID, err := validateCurriculumID(req.Curriculum.ID)
	if err != nil {
		return nil, err
	}

	all, err := loadAllParsed(dirPath)
	if err != nil {
		return nil, err
	}
	for _, p := range all {
		if strings.EqualFold(p.id, cleanID) {
			return nil, fmt.Errorf("a curriculum with id %q already exists", p.id)
		}
	}

	targetPath, err := targetCurriculumPath(dirPath, req.FolderPath, cleanID)
	if err != nil {
		return nil, err
	}
	if _, err := os.Stat(targetPath); err == nil {
		return nil, fmt.Errorf("file %s already exists", filepath.Base(targetPath))
	}

	doc, err := buildYAMLDoc(cleanID, req.Curriculum)
	if err != nil {
		return nil, err
	}
	data, err := encodeCurriculumDoc(doc)
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		return nil, err
	}
	if err := atomicfile.Write(targetPath, data); err != nil {
		return nil, err
	}
	return Get(dirPath, cleanID)
}

// Save updates an existing curriculum's structured content in-place (preserving its ID and file path).
// It returns revision.ErrChanged if BaseRevision is set and the curriculum has changed since.
func Save(dirPath string, curriculumID string, input CurriculumInputDTO) (*CurriculumDetailDTO, error) {
	unlock, err := graphlock.Lock(dirPath)
	if err != nil {
		return nil, err
	}
	defer unlock()

	all, err := loadAllParsed(dirPath)
	if err != nil {
		return nil, err
	}
	existing, err := findParsedByID(all, curriculumID)
	if err != nil {
		return nil, err
	}

	if err := revision.Check(input.BaseRevision, existing.revision); err != nil {
		return nil, fmt.Errorf("curriculum %q %w", existing.id, err)
	}

	doc, err := buildYAMLDoc(existing.id, input)
	if err != nil {
		return nil, err
	}
	data, err := encodeCurriculumDoc(doc)
	if err != nil {
		return nil, err
	}
	if err := atomicfile.Write(existing.filePath, data); err != nil {
		return nil, err
	}
	return Get(dirPath, existing.id)
}

// Rename updates a curriculum's YAML id, renames its file to <folder>/<newID>.yaml,
// and migrates saved progress checkmarks in .practice_history.json.
func Rename(dirPath string, oldID string, newID string) (*RenameCurriculumResultDTO, error) {
	unlock, err := graphlock.Lock(dirPath)
	if err != nil {
		return nil, err
	}
	defer unlock()

	cleanNewID, err := validateCurriculumID(newID)
	if err != nil {
		return nil, err
	}
	if oldID == cleanNewID {
		return nil, fmt.Errorf("new id must be different from current id")
	}

	all, err := loadAllParsed(dirPath)
	if err != nil {
		return nil, err
	}
	existing, err := findParsedByID(all, oldID)
	if err != nil {
		return nil, err
	}
	for _, p := range all {
		if p.id != oldID && strings.EqualFold(p.id, cleanNewID) {
			return nil, fmt.Errorf("a curriculum with id %q already exists", p.id)
		}
	}

	newPath, err := targetCurriculumPath(dirPath, existing.folderPath, cleanNewID)
	if err != nil {
		return nil, err
	}
	if newPath != existing.filePath {
		if _, err := os.Stat(newPath); err == nil {
			return nil, fmt.Errorf("target file %s already exists", filepath.Base(newPath))
		}
	}

	input := rawToInput(*existing)
	doc, err := buildYAMLDoc(cleanNewID, input)
	if err != nil {
		return nil, err
	}
	data, err := encodeCurriculumDoc(doc)
	if err != nil {
		return nil, err
	}

	if err := atomicfile.Write(newPath, data); err != nil {
		return nil, err
	}
	if newPath != existing.filePath {
		if err := os.Remove(existing.filePath); err != nil && !os.IsNotExist(err) {
			return nil, err
		}
	}

	migrated, err := practice.RenameCurriculumRefs(dirPath, oldID, cleanNewID)
	if err != nil {
		return nil, err
	}

	return &RenameCurriculumResultDTO{
		NewID:          cleanNewID,
		NewFilePath:    newPath,
		MigratedChecks: migrated,
	}, nil
}

// Move relocates a curriculum YAML file to another subfolder under <dirPath>/curriculums/
// without changing its ID or progress history.
func Move(dirPath string, curriculumID string, targetFolder string) (*CurriculumDetailDTO, error) {
	unlock, err := graphlock.Lock(dirPath)
	if err != nil {
		return nil, err
	}
	defer unlock()

	all, err := loadAllParsed(dirPath)
	if err != nil {
		return nil, err
	}
	existing, err := findParsedByID(all, curriculumID)
	if err != nil {
		return nil, err
	}

	cleanFolder, err := normalizeFolderPath(targetFolder)
	if err != nil {
		return nil, err
	}
	if cleanFolder == existing.folderPath {
		return Get(dirPath, existing.id)
	}

	cDir := filepath.Clean(curriculumsDir(dirPath))
	baseName := filepath.Base(existing.filePath)
	var destPath string
	if cleanFolder == "" {
		destPath = filepath.Join(cDir, baseName)
	} else {
		destPath = filepath.Join(cDir, filepath.FromSlash(cleanFolder), baseName)
	}
	destPath = filepath.Clean(destPath)
	rel, err := filepath.Rel(cDir, destPath)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return nil, fmt.Errorf("target path escapes curriculums directory")
	}
	if _, err := os.Stat(destPath); err == nil {
		return nil, fmt.Errorf("a file named %s already exists in %q", baseName, cleanFolder)
	}

	if err := os.MkdirAll(filepath.Dir(destPath), 0o755); err != nil {
		return nil, err
	}
	if err := os.Rename(existing.filePath, destPath); err != nil {
		return nil, err
	}
	pruneEmptyDirs(filepath.Dir(existing.filePath), cDir)

	return Get(dirPath, existing.id)
}

// Duplicate clones an existing curriculum to a new ID, title, and folder with fresh 0% progress.
func Duplicate(dirPath string, sourceID string, newID string, newTitle string, targetFolder string) (*CurriculumDetailDTO, error) {
	all, err := loadAllParsed(dirPath)
	if err != nil {
		return nil, err
	}
	existing, err := findParsedByID(all, sourceID)
	if err != nil {
		return nil, err
	}

	input := rawToInput(*existing)
	input.ID = newID
	if strings.TrimSpace(newTitle) != "" {
		input.Title = strings.TrimSpace(newTitle)
	} else {
		input.Title = strings.TrimSpace(existing.raw.Title) + " (Copy)"
	}

	return Create(dirPath, CreateCurriculumRequest{
		FolderPath: targetFolder,
		Curriculum: input,
	})
}

// Delete removes a curriculum YAML file from disk and cleans up its saved checkmarks in .practice_history.json.
func Delete(dirPath string, curriculumID string) (*DeleteCurriculumResultDTO, error) {
	unlock, err := graphlock.Lock(dirPath)
	if err != nil {
		return nil, err
	}
	defer unlock()

	all, err := loadAllParsed(dirPath)
	if err != nil {
		return nil, err
	}
	existing, err := findParsedByID(all, curriculumID)
	if err != nil {
		return nil, err
	}

	if err := os.Remove(existing.filePath); err != nil && !os.IsNotExist(err) {
		return nil, err
	}
	pruneEmptyDirs(filepath.Dir(existing.filePath), curriculumsDir(dirPath))

	cleared, err := practice.DeleteCurriculumChecksLocked(dirPath, existing.id)
	if err != nil {
		return nil, err
	}

	return &DeleteCurriculumResultDTO{
		DeletedFilePath: existing.filePath,
		ClearedChecks:   cleared,
	}, nil
}

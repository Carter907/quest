package curriculum

import (
	"fmt"
	"io/fs"
	"math"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"qst-studio/internal/graph"
	"qst-studio/internal/practice"
	"qst-studio/internal/quiz"
	"qst-studio/internal/quizzes"

	"gopkg.in/yaml.v3"
)

const DefaultQuizMasteryThreshold = 0.80

// --- DTOs returned to Wails frontend ---

type ResourceLinkDTO struct {
	Title string `json:"title" yaml:"title"`
	URL   string `json:"url" yaml:"url"`
	Note  string `json:"note" yaml:"note"`
}

type TriageRowDTO struct {
	Priority string `json:"priority" yaml:"priority"`
	Section  string `json:"section" yaml:"section"`
	Note     string `json:"note" yaml:"note"`
}

type ResourceTriageDTO struct {
	Source string         `json:"source" yaml:"source"`
	Path   string         `json:"path" yaml:"path"`
	Rows   []TriageRowDTO `json:"rows" yaml:"rows"`
}

type CurriculumResourcesDTO struct {
	PrimarySpine []ResourceLinkDTO   `json:"primary_spine" yaml:"primary_spine"`
	Triage       []ResourceTriageDTO `json:"triage" yaml:"triage"`
}

type CurriculumGuideRefDTO struct {
	ID             string `json:"id"`
	Title          string `json:"title"`
	SuggestedPath  string `json:"suggested_path"`
	Optional       bool   `json:"optional"`
	Status         string `json:"status"` // "available" | "planned"
	Scope          string `json:"scope"`
	LineCount      int    `json:"line_count"`
	ItemCount      int    `json:"item_count"`
	MasteredCount  int    `json:"mastered_count"`
	AttemptedCount int    `json:"attempted_count"`
	CheckKey       string `json:"check_key"`
	Completed      bool   `json:"completed"`
}

type CurriculumQuizRefDTO struct {
	ID               string  `json:"id"`
	Title            string  `json:"title"`
	SuggestedPath    string  `json:"suggested_path"`
	MasteryThreshold float64 `json:"mastery_threshold"`
	Optional         bool    `json:"optional"`
	Status           string  `json:"status"` // "available" | "planned"
	ItemCount        int     `json:"item_count"`
	MasteredCount    int     `json:"mastered_count"`
	AttemptedCount   int     `json:"attempted_count"`
	MasteryRatio     float64 `json:"mastery_ratio"`
	AutoCompleted    bool    `json:"auto_completed"`
	ManualCompleted  bool    `json:"manual_completed"`
	Completed        bool    `json:"completed"`
	CheckKey         string  `json:"check_key"`
}

type CurriculumReadingDTO struct {
	ID        string `json:"id"`
	Title     string `json:"title"`
	URL       string `json:"url"`
	Source    string `json:"source"`
	Optional  bool   `json:"optional"`
	CheckKey  string `json:"check_key"`
	Completed bool   `json:"completed"`
}

type CurriculumProjectDTO struct {
	ID        string            `json:"id"`
	Title     string            `json:"title"`
	Summary   string            `json:"summary"`
	Path      string            `json:"path"`
	Exists    bool              `json:"exists"`
	Commands  map[string]string `json:"commands"`
	Optional  bool              `json:"optional"`
	CheckKey  string            `json:"check_key"`
	Completed bool              `json:"completed"`
}

type CurriculumMaterialDTO struct {
	Title  string `json:"title"`
	Path   string `json:"path"`
	Exists bool   `json:"exists"`
}

type CurriculumCriterionDTO struct {
	ID        string `json:"id"`
	Text      string `json:"text"`
	CheckKey  string `json:"check_key"`
	Completed bool   `json:"completed"`
}

type UnitProgressDTO struct {
	Completed         int `json:"completed"`
	Total             int `json:"total"`
	Percent           int `json:"percent"`
	ReadingsCompleted int `json:"readings_completed"`
	ReadingsTotal     int `json:"readings_total"`
	ProjectsCompleted int `json:"projects_completed"`
	ProjectsTotal     int `json:"projects_total"`
	CriteriaCompleted int `json:"criteria_completed"`
	CriteriaTotal     int `json:"criteria_total"`
	QuizzesCompleted  int `json:"quizzes_completed"`
	QuizzesTotal      int `json:"quizzes_total"`
	GuidesAvailable   int `json:"guides_available"`
	GuidesPlanned     int `json:"guides_planned"`
	QuizzesAvailable  int `json:"quizzes_available"`
	QuizzesPlanned    int `json:"quizzes_planned"`
}

type CurriculumUnitDTO struct {
	ID           string                   `json:"id"`
	Title        string                   `json:"title"`
	Goal         string                   `json:"goal"`
	TimeBudget   string                   `json:"time_budget"`
	Topics       []string                 `json:"topics"`
	Guides       []CurriculumGuideRefDTO  `json:"guides"`
	Quizzes      []CurriculumQuizRefDTO   `json:"quizzes"`
	Readings     []CurriculumReadingDTO   `json:"readings"`
	Projects     []CurriculumProjectDTO   `json:"projects"`
	Materials    []CurriculumMaterialDTO  `json:"materials"`
	DoneCriteria []CurriculumCriterionDTO `json:"done_criteria"`
	Progress     UnitProgressDTO          `json:"progress"`
}

type CurriculumProgressSummaryDTO struct {
	Completed        int `json:"completed"`
	Total            int `json:"total"`
	Percent          int `json:"percent"`
	SignoffCompleted int `json:"signoff_completed"`
	SignoffTotal     int `json:"signoff_total"`
	PlannedGuides    int `json:"planned_guides"`
	PlannedQuizzes   int `json:"planned_quizzes"`
}

type CurriculumSummaryDTO struct {
	ID            string                       `json:"id"`
	Title         string                       `json:"title"`
	Subtitle      string                       `json:"subtitle"`
	Description   string                       `json:"description"`
	Profile       string                       `json:"profile"`
	TargetOutcome string                       `json:"target_outcome"`
	Timeline      string                       `json:"timeline"`
	FilePath      string                       `json:"file_path"`
	FolderPath    string                       `json:"folder_path"`
	Tags          []string                     `json:"tags"`
	UnitCount     int                          `json:"unit_count"`
	Progress      CurriculumProgressSummaryDTO `json:"progress"`
}

type CurriculumDetailDTO struct {
	ID               string                       `json:"id"`
	Title            string                       `json:"title"`
	Subtitle         string                       `json:"subtitle"`
	Description      string                       `json:"description"`
	Profile          string                       `json:"profile"`
	TargetOutcome    string                       `json:"target_outcome"`
	Timeline         string                       `json:"timeline"`
	FilePath         string                       `json:"file_path"`
	FolderPath       string                       `json:"folder_path"`
	Tags             []string                     `json:"tags"`
	Resources        CurriculumResourcesDTO       `json:"resources"`
	Units            []CurriculumUnitDTO          `json:"units"`
	SignoffChecklist []CurriculumCriterionDTO     `json:"signoff_checklist"`
	Progress         CurriculumProgressSummaryDTO `json:"progress"`
}

// --- Raw YAML structs with shorthand string|mapping support ---

type rawGuideRef struct {
	ID            string `yaml:"id"`
	Title         string `yaml:"title"`
	SuggestedPath string `yaml:"suggested_path"`
	Optional      bool   `yaml:"optional"`
}

func (r *rawGuideRef) UnmarshalYAML(value *yaml.Node) error {
	if value.Kind == yaml.ScalarNode {
		var s string
		if err := value.Decode(&s); err != nil {
			return err
		}
		r.ID = strings.TrimSpace(s)
		return nil
	}
	type plain rawGuideRef
	var p plain
	if err := value.Decode(&p); err != nil {
		return err
	}
	*r = rawGuideRef(p)
	return nil
}

type rawQuizRef struct {
	ID               string  `yaml:"id"`
	Title            string  `yaml:"title"`
	SuggestedPath    string  `yaml:"suggested_path"`
	MasteryThreshold float64 `yaml:"mastery_threshold"`
	Optional         bool    `yaml:"optional"`
}

func (r *rawQuizRef) UnmarshalYAML(value *yaml.Node) error {
	if value.Kind == yaml.ScalarNode {
		var s string
		if err := value.Decode(&s); err != nil {
			return err
		}
		r.ID = strings.TrimSpace(s)
		return nil
	}
	type plain rawQuizRef
	var p plain
	if err := value.Decode(&p); err != nil {
		return err
	}
	*r = rawQuizRef(p)
	return nil
}

type rawCriterion struct {
	ID   string `yaml:"id"`
	Text string `yaml:"text"`
}

func (r *rawCriterion) UnmarshalYAML(value *yaml.Node) error {
	if value.Kind == yaml.ScalarNode {
		var s string
		if err := value.Decode(&s); err != nil {
			return err
		}
		r.Text = strings.TrimSpace(s)
		return nil
	}
	type plain rawCriterion
	var p plain
	if err := value.Decode(&p); err != nil {
		return err
	}
	*r = rawCriterion(p)
	return nil
}

type rawReading struct {
	ID       string `yaml:"id"`
	Title    string `yaml:"title"`
	URL      string `yaml:"url"`
	Source   string `yaml:"source"`
	Optional bool   `yaml:"optional"`
}

type rawProject struct {
	ID       string            `yaml:"id"`
	Title    string            `yaml:"title"`
	Summary  string            `yaml:"summary"`
	Path     string            `yaml:"path"`
	Commands map[string]string `yaml:"commands"`
	Optional bool              `yaml:"optional"`
}

type rawMaterial struct {
	Title string `yaml:"title"`
	Path  string `yaml:"path"`
}

type rawUnit struct {
	ID           string         `yaml:"id"`
	Title        string         `yaml:"title"`
	Goal         string         `yaml:"goal"`
	TimeBudget   string         `yaml:"time_budget"`
	Topics       []string       `yaml:"topics"`
	Guides       []rawGuideRef  `yaml:"guides"`
	Quizzes      []rawQuizRef   `yaml:"quizzes"`
	Readings     []rawReading   `yaml:"readings"`
	Projects     []rawProject   `yaml:"projects"`
	Materials    []rawMaterial  `yaml:"materials"`
	DoneCriteria []rawCriterion `yaml:"done_criteria"`
}

type rawCurriculumFile struct {
	ID               string                 `yaml:"id"`
	Title            string                 `yaml:"title"`
	Subtitle         string                 `yaml:"subtitle"`
	Description      string                 `yaml:"description"`
	Profile          string                 `yaml:"profile"`
	TargetOutcome    string                 `yaml:"target_outcome"`
	Timeline         string                 `yaml:"timeline"`
	Tags             []string               `yaml:"tags"`
	Resources        CurriculumResourcesDTO `yaml:"resources"`
	Units            []rawUnit              `yaml:"units"`
	SignoffChecklist []rawCriterion         `yaml:"signoff_checklist"`
}

type parsedCurriculum struct {
	id         string
	filePath   string
	folderPath string
	raw        rawCurriculumFile
}

type workspaceSnapshot struct {
	guidesByID         map[string]graph.GuideSummaryDTO
	guideItemsByGuide  map[string][]quiz.QuizItemDTO
	practiceHistory    map[string]practice.PracticeRecordDTO
	quizzesByID        map[string]quizzes.StandaloneQuizSummaryDTO
	quizHistory        map[string]practice.QuizPracticeRecordDTO
	curriculumProgress map[string]practice.CurriculumCheckDTO
}

func curriculumsDir(dirPath string) string {
	return filepath.Join(dirPath, "curriculums")
}

func loadWorkspaceSnapshot(dirPath string) *workspaceSnapshot {
	snap := &workspaceSnapshot{
		guidesByID:         make(map[string]graph.GuideSummaryDTO),
		guideItemsByGuide:  make(map[string][]quiz.QuizItemDTO),
		practiceHistory:    make(map[string]practice.PracticeRecordDTO),
		quizzesByID:        make(map[string]quizzes.StandaloneQuizSummaryDTO),
		quizHistory:        make(map[string]practice.QuizPracticeRecordDTO),
		curriculumProgress: make(map[string]practice.CurriculumCheckDTO),
	}

	if g, err := graph.Load(dirPath); err == nil && g != nil {
		for _, gd := range g.Guides {
			snap.guidesByID[gd.ID] = gd
		}
	}

	if items, err := quiz.GetItems(dirPath, ""); err == nil {
		for _, it := range items {
			if it.GuideID != "" {
				snap.guideItemsByGuide[it.GuideID] = append(snap.guideItemsByGuide[it.GuideID], it)
			}
		}
	}

	if ph, err := practice.GetHistory(dirPath); err == nil && ph != nil {
		snap.practiceHistory = ph
	}

	if qList, err := quizzes.List(dirPath); err == nil {
		for _, qs := range qList {
			snap.quizzesByID[qs.ID] = qs
		}
	}

	if qh, err := practice.GetQuizHistory(dirPath); err == nil && qh != nil {
		snap.quizHistory = qh
	}

	if cp, err := practice.GetCurriculumProgress(dirPath); err == nil && cp != nil {
		snap.curriculumProgress = cp
	}

	return snap
}

func loadCurriculumFile(rootDir string, filePath string) (*parsedCurriculum, error) {
	data, err := os.ReadFile(filePath)
	if err != nil {
		return nil, err
	}

	var raw rawCurriculumFile
	if err := yaml.Unmarshal(data, &raw); err != nil {
		return nil, fmt.Errorf("failed to parse curriculum %s: %w", filePath, err)
	}

	relPath, err := filepath.Rel(rootDir, filePath)
	if err != nil {
		relPath = filepath.Base(filePath)
	}
	slashRel := filepath.ToSlash(relPath)
	stem := strings.TrimSuffix(slashRel, filepath.Ext(slashRel))

	folderPath := filepath.ToSlash(filepath.Dir(relPath))
	if folderPath == "." || folderPath == "/" {
		folderPath = ""
	}

	currID := strings.TrimSpace(raw.ID)
	if currID == "" {
		currID = stem
	}
	if strings.TrimSpace(raw.Title) == "" {
		raw.Title = currID
	}

	return &parsedCurriculum{
		id:         currID,
		filePath:   filePath,
		folderPath: folderPath,
		raw:        raw,
	}, nil
}

func loadAllParsed(dirPath string) ([]parsedCurriculum, error) {
	cDir := curriculumsDir(dirPath)
	info, err := os.Stat(cDir)
	if os.IsNotExist(err) || (err == nil && !info.IsDir()) {
		return []parsedCurriculum{}, nil
	} else if err != nil {
		return nil, err
	}

	results := make([]parsedCurriculum, 0)
	seenIDs := make(map[string]string)

	err = filepath.WalkDir(cDir, func(path string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		name := d.Name()
		if d.IsDir() {
			if path != cDir && strings.HasPrefix(name, ".") {
				return filepath.SkipDir
			}
			return nil
		}
		if strings.HasPrefix(name, ".") {
			return nil
		}
		ext := strings.ToLower(filepath.Ext(name))
		if ext != ".yaml" && ext != ".yml" {
			return nil
		}

		parsed, loadErr := loadCurriculumFile(cDir, path)
		if loadErr != nil {
			return loadErr
		}
		if prevPath, exists := seenIDs[parsed.id]; exists {
			return fmt.Errorf("duplicate curriculum id %q in %s and %s", parsed.id, prevPath, path)
		}
		seenIDs[parsed.id] = path
		results = append(results, *parsed)
		return nil
	})
	if err != nil {
		return nil, err
	}

	sort.Slice(results, func(i, j int) bool {
		li := strings.ToLower(results[i].raw.Title)
		lj := strings.ToLower(results[j].raw.Title)
		if li != lj {
			return li < lj
		}
		return results[i].id < results[j].id
	})

	return results, nil
}

func computePercent(completed, total int) int {
	if total <= 0 {
		return 0
	}
	return int(math.Round(float64(completed) * 100.0 / float64(total)))
}

func resolveCurriculum(dirPath string, p parsedCurriculum, snap *workspaceSnapshot) CurriculumDetailDTO {
	raw := p.raw

	tags := raw.Tags
	if tags == nil {
		tags = []string{}
	}

	resources := raw.Resources
	if resources.PrimarySpine == nil {
		resources.PrimarySpine = []ResourceLinkDTO{}
	}
	if resources.Triage == nil {
		resources.Triage = []ResourceTriageDTO{}
	}
	for i := range resources.Triage {
		if resources.Triage[i].Rows == nil {
			resources.Triage[i].Rows = []TriageRowDTO{}
		}
	}

	units := make([]CurriculumUnitDTO, 0, len(raw.Units))
	var trackCompleted, trackTotal, plannedGuidesTotal, plannedQuizzesTotal int

	for ui, ru := range raw.Units {
		unitID := strings.TrimSpace(ru.ID)
		if unitID == "" {
			unitID = fmt.Sprintf("unit-%d", ui+1)
		}
		unitTitle := strings.TrimSpace(ru.Title)
		if unitTitle == "" {
			unitTitle = unitID
		}

		topics := ru.Topics
		if topics == nil {
			topics = []string{}
		}

		var up UnitProgressDTO

		// 1. Guides
		guidesOut := make([]CurriculumGuideRefDTO, 0, len(ru.Guides))
		for _, rg := range ru.Guides {
			gid := strings.TrimSpace(rg.ID)
			if gid == "" {
				continue
			}
			checkKey := practice.CurriculumUnitItemKey(p.id, unitID, "guide", gid)
			manualDone := snap.curriculumProgress[checkKey].Completed

			gDTO := CurriculumGuideRefDTO{
				ID:            gid,
				Title:         strings.TrimSpace(rg.Title),
				SuggestedPath: strings.TrimSpace(rg.SuggestedPath),
				Optional:      rg.Optional,
				Status:        "planned",
				CheckKey:      checkKey,
				Completed:     manualDone,
			}
			if gDTO.Title == "" {
				gDTO.Title = gid
			}

			if gd, exists := snap.guidesByID[gid]; exists {
				gDTO.Status = "available"
				gDTO.Scope = gd.Scope
				gDTO.LineCount = gd.LineCount
				up.GuidesAvailable++

				if gItems := snap.guideItemsByGuide[gid]; len(gItems) > 0 {
					gDTO.ItemCount = len(gItems)
					for _, it := range gItems {
						if rec, ok := snap.practiceHistory[it.ID]; ok {
							if rec.Attempts > 0 {
								gDTO.AttemptedCount++
							}
							if rec.LastCorrect {
								gDTO.MasteredCount++
							}
						}
					}
				}
			} else {
				up.GuidesPlanned++
				plannedGuidesTotal++
			}
			guidesOut = append(guidesOut, gDTO)
		}

		// 2. Quizzes
		quizzesOut := make([]CurriculumQuizRefDTO, 0, len(ru.Quizzes))
		for _, rq := range ru.Quizzes {
			qid := strings.TrimSpace(rq.ID)
			if qid == "" {
				continue
			}
			threshold := rq.MasteryThreshold
			if threshold <= 0 || threshold > 1 {
				threshold = DefaultQuizMasteryThreshold
			}
			checkKey := practice.CurriculumUnitItemKey(p.id, unitID, "quiz", qid)
			manualDone := snap.curriculumProgress[checkKey].Completed

			qDTO := CurriculumQuizRefDTO{
				ID:               qid,
				Title:            strings.TrimSpace(rq.Title),
				SuggestedPath:    strings.TrimSpace(rq.SuggestedPath),
				MasteryThreshold: threshold,
				Optional:         rq.Optional,
				Status:           "planned",
				ManualCompleted:  manualDone,
				CheckKey:         checkKey,
			}

			if qs, exists := snap.quizzesByID[qid]; exists {
				qDTO.Status = "available"
				if qDTO.Title == "" {
					qDTO.Title = qs.Title
				}
				qDTO.ItemCount = qs.ItemCount
				up.QuizzesAvailable++

				prefix := practice.QuizRecordKey(qid, "")
				for _, rec := range snap.quizHistory {
					if strings.HasPrefix(rec.Key, prefix) || rec.QuizID == qid {
						if rec.Attempts > 0 {
							qDTO.AttemptedCount++
						}
						if rec.LastCorrect {
							qDTO.MasteredCount++
						}
					}
				}
				if qDTO.ItemCount > 0 {
					qDTO.MasteryRatio = float64(qDTO.MasteredCount) / float64(qDTO.ItemCount)
					if qDTO.MasteryRatio >= threshold {
						qDTO.AutoCompleted = true
					}
				}
				qDTO.Completed = qDTO.AutoCompleted || qDTO.ManualCompleted

				if !qDTO.Optional {
					up.QuizzesTotal++
					up.Total++
					if qDTO.Completed {
						up.QuizzesCompleted++
						up.Completed++
					}
				}
			} else {
				if qDTO.Title == "" {
					qDTO.Title = qid
				}
				up.QuizzesPlanned++
				plannedQuizzesTotal++
			}
			quizzesOut = append(quizzesOut, qDTO)
		}

		// 3. Readings
		readingsOut := make([]CurriculumReadingDTO, 0, len(ru.Readings))
		for ri, rr := range ru.Readings {
			rid := strings.TrimSpace(rr.ID)
			if rid == "" {
				rid = fmt.Sprintf("reading_%d", ri+1)
			}
			checkKey := practice.CurriculumUnitItemKey(p.id, unitID, "reading", rid)
			done := snap.curriculumProgress[checkKey].Completed

			rDTO := CurriculumReadingDTO{
				ID:        rid,
				Title:     strings.TrimSpace(rr.Title),
				URL:       strings.TrimSpace(rr.URL),
				Source:    strings.TrimSpace(rr.Source),
				Optional:  rr.Optional,
				CheckKey:  checkKey,
				Completed: done,
			}
			if !rDTO.Optional {
				up.ReadingsTotal++
				up.Total++
				if done {
					up.ReadingsCompleted++
					up.Completed++
				}
			}
			readingsOut = append(readingsOut, rDTO)
		}

		// 4. Projects
		projectsOut := make([]CurriculumProjectDTO, 0, len(ru.Projects))
		for pi, rp := range ru.Projects {
			pid := strings.TrimSpace(rp.ID)
			if pid == "" {
				pid = fmt.Sprintf("project_%d", pi+1)
			}
			checkKey := practice.CurriculumUnitItemKey(p.id, unitID, "project", pid)
			done := snap.curriculumProgress[checkKey].Completed

			relPath := strings.TrimSpace(rp.Path)
			exists := false
			if relPath != "" {
				if _, err := resolveWorkspacePath(dirPath, relPath); err == nil {
					exists = true
				}
			}
			cmds := rp.Commands
			if cmds == nil {
				cmds = map[string]string{}
			}

			pDTO := CurriculumProjectDTO{
				ID:        pid,
				Title:     strings.TrimSpace(rp.Title),
				Summary:   strings.TrimSpace(rp.Summary),
				Path:      relPath,
				Exists:    exists,
				Commands:  cmds,
				Optional:  rp.Optional,
				CheckKey:  checkKey,
				Completed: done,
			}
			if !pDTO.Optional {
				up.ProjectsTotal++
				up.Total++
				if done {
					up.ProjectsCompleted++
					up.Completed++
				}
			}
			projectsOut = append(projectsOut, pDTO)
		}

		// 5. Materials
		materialsOut := make([]CurriculumMaterialDTO, 0, len(ru.Materials))
		for _, rm := range ru.Materials {
			mPath := strings.TrimSpace(rm.Path)
			exists := false
			if mPath != "" {
				if _, err := ValidateMaterialPath(dirPath, mPath); err == nil {
					exists = true
				}
			}
			title := strings.TrimSpace(rm.Title)
			if title == "" {
				title = filepath.Base(mPath)
			}
			materialsOut = append(materialsOut, CurriculumMaterialDTO{
				Title:  title,
				Path:   mPath,
				Exists: exists,
			})
		}

		// 6. Done Criteria
		criteriaOut := make([]CurriculumCriterionDTO, 0, len(ru.DoneCriteria))
		for ci, rc := range ru.DoneCriteria {
			cid := strings.TrimSpace(rc.ID)
			if cid == "" {
				cid = fmt.Sprintf("item_%d", ci+1)
			}
			checkKey := practice.CurriculumUnitItemKey(p.id, unitID, "criterion", cid)
			done := snap.curriculumProgress[checkKey].Completed

			criteriaOut = append(criteriaOut, CurriculumCriterionDTO{
				ID:        cid,
				Text:      strings.TrimSpace(rc.Text),
				CheckKey:  checkKey,
				Completed: done,
			})
			up.CriteriaTotal++
			up.Total++
			if done {
				up.CriteriaCompleted++
				up.Completed++
			}
		}

		up.Percent = computePercent(up.Completed, up.Total)
		trackCompleted += up.Completed
		trackTotal += up.Total

		units = append(units, CurriculumUnitDTO{
			ID:           unitID,
			Title:        unitTitle,
			Goal:         strings.TrimSpace(ru.Goal),
			TimeBudget:   strings.TrimSpace(ru.TimeBudget),
			Topics:       topics,
			Guides:       guidesOut,
			Quizzes:      quizzesOut,
			Readings:     readingsOut,
			Projects:     projectsOut,
			Materials:    materialsOut,
			DoneCriteria: criteriaOut,
			Progress:     up,
		})
	}

	// Track-level Signoff Checklist
	signoffOut := make([]CurriculumCriterionDTO, 0, len(raw.SignoffChecklist))
	signoffCompleted := 0
	for si, rs := range raw.SignoffChecklist {
		sid := strings.TrimSpace(rs.ID)
		if sid == "" {
			sid = fmt.Sprintf("item_%d", si+1)
		}
		checkKey := practice.CurriculumSignoffKey(p.id, sid)
		done := snap.curriculumProgress[checkKey].Completed
		if done {
			signoffCompleted++
		}
		signoffOut = append(signoffOut, CurriculumCriterionDTO{
			ID:        sid,
			Text:      strings.TrimSpace(rs.Text),
			CheckKey:  checkKey,
			Completed: done,
		})
	}

	trackCompleted += signoffCompleted
	trackTotal += len(signoffOut)

	return CurriculumDetailDTO{
		ID:            p.id,
		Title:         strings.TrimSpace(raw.Title),
		Subtitle:      strings.TrimSpace(raw.Subtitle),
		Description:   strings.TrimSpace(raw.Description),
		Profile:       strings.TrimSpace(raw.Profile),
		TargetOutcome: strings.TrimSpace(raw.TargetOutcome),
		Timeline:      strings.TrimSpace(raw.Timeline),
		FilePath:      p.filePath,
		FolderPath:    p.folderPath,
		Tags:          tags,
		Resources:     resources,
		Units:         units,
		SignoffChecklist: signoffOut,
		Progress: CurriculumProgressSummaryDTO{
			Completed:        trackCompleted,
			Total:            trackTotal,
			Percent:          computePercent(trackCompleted, trackTotal),
			SignoffCompleted: signoffCompleted,
			SignoffTotal:     len(signoffOut),
			PlannedGuides:    plannedGuidesTotal,
			PlannedQuizzes:   plannedQuizzesTotal,
		},
	}
}

// List returns summaries with live progress rollups for all curriculums in <dirPath>/curriculums/.
func List(dirPath string) ([]CurriculumSummaryDTO, error) {
	all, err := loadAllParsed(dirPath)
	if err != nil {
		return nil, err
	}
	if len(all) == 0 {
		return []CurriculumSummaryDTO{}, nil
	}

	snap := loadWorkspaceSnapshot(dirPath)
	summaries := make([]CurriculumSummaryDTO, 0, len(all))
	for _, p := range all {
		detail := resolveCurriculum(dirPath, p, snap)
		summaries = append(summaries, CurriculumSummaryDTO{
			ID:            detail.ID,
			Title:         detail.Title,
			Subtitle:      detail.Subtitle,
			Description:   detail.Description,
			Profile:       detail.Profile,
			TargetOutcome: detail.TargetOutcome,
			Timeline:      detail.Timeline,
			FilePath:      detail.FilePath,
			FolderPath:    detail.FolderPath,
			Tags:          detail.Tags,
			UnitCount:     len(detail.Units),
			Progress:      detail.Progress,
		})
	}
	return summaries, nil
}

// Get loads and resolves a single curriculum by ID from <dirPath>/curriculums/.
func Get(dirPath string, curriculumID string) (*CurriculumDetailDTO, error) {
	all, err := loadAllParsed(dirPath)
	if err != nil {
		return nil, err
	}
	snap := loadWorkspaceSnapshot(dirPath)
	for _, p := range all {
		if p.id == curriculumID {
			detail := resolveCurriculum(dirPath, p, snap)
			return &detail, nil
		}
	}
	return nil, fmt.Errorf("curriculum %q not found", curriculumID)
}

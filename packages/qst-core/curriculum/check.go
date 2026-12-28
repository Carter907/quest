package curriculum

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/Carter907/quest/packages/qst-core/graph"
	"github.com/Carter907/quest/packages/qst-core/internal/studyfile"

	"gopkg.in/yaml.v3"
)

var triagePriorities = []string{"skip", "skim", "selective", "use"}

// checker collects the problems in one curriculum file.
type checker struct {
	dirPath string
	rel     string
	guides  map[string]graph.GuideDetailDTO
	quizIDs map[string]bool
	issues  []graph.ValidationIssueDTO
}

func (c *checker) add(severity string, code string, format string, args ...any) {
	c.issues = append(c.issues, graph.ValidationIssueDTO{
		Severity: severity, Code: code, Field: "curriculums",
		Message: c.rel + ": " + fmt.Sprintf(format, args...),
	})
}

// Check looks for problems in every curriculum file. Unlike loading, it doesn't stop at the first problem.
func Check(dirPath string, guides map[string]graph.GuideDetailDTO, quizIDs map[string]bool) ([]graph.ValidationIssueDTO, error) {
	rootDir := curriculumsDir(dirPath)
	files, markdown, err := studyfile.Files(rootDir)
	if err != nil {
		return nil, err
	}

	c := &checker{dirPath: dirPath, guides: guides, quizIDs: quizIDs}
	open := func(path string) {
		c.rel = path
		if rel, err := filepath.Rel(dirPath, path); err == nil {
			c.rel = filepath.ToSlash(rel)
		}
	}
	for _, path := range markdown {
		open(path)
		c.add("error", "curriculum_stray_markdown", "move Markdown files out of curriculums/")
	}
	seen := make(map[string]bool, len(files))
	for _, path := range files {
		open(path)
		data, err := os.ReadFile(path)
		if err != nil {
			return nil, err
		}
		var raw rawCurriculumFile
		if err := yaml.Unmarshal(data, &raw); err != nil {
			c.add("error", "curriculum_unreadable", "%v", err)
			continue
		}
		if studyfile.HasSecondDocument(data) {
			c.add("error", "curriculum_second_document", "a second YAML document is ignored, so remove the --- that starts it")
		}
		for _, line := range studyfile.EmptyEntries(data) {
			c.add("error", "curriculum_empty_entry", "the list entry on line %d is empty", line)
		}
		id := strings.TrimSpace(raw.ID)
		if id == "" {
			id = studyfile.DefaultID(rootDir, path)
		}
		if seen[id] {
			c.add("error", "curriculum_duplicate_id", "curriculum ID %q is already used by another file", id)
		}
		seen[id] = true
		c.checkFile(raw)
	}
	return c.issues, nil
}

func (c *checker) checkFile(raw rawCurriculumFile) {
	if strings.TrimSpace(raw.Title) == "" {
		c.add("error", "curriculum_missing_field", "missing title")
	}
	for _, source := range raw.Resources.Triage {
		for _, row := range source.Rows {
			if !slices.Contains(triagePriorities, strings.ToLower(strings.TrimSpace(row.Priority))) {
				c.add("error", "curriculum_invalid_priority", "triage priority %q must be one of: %s",
					row.Priority, strings.Join(triagePriorities, ", "))
			}
		}
	}
	if len(raw.Units) == 0 {
		c.add("error", "curriculum_empty", "needs at least one unit")
	}

	units := make([]entry, len(raw.Units))
	firstUnit := make(map[string]int) // guide ID -> number of the first unit that assigns it
	assigned := []string{}
	for i, unit := range raw.Units {
		units[i] = entry{unit.ID, unit.Title}
		label := fmt.Sprintf("unit %d", i+1)
		if id := strings.TrimSpace(unit.ID); id != "" {
			label = fmt.Sprintf("unit %q", id)
		}
		c.checkUnit(label, unit)
		for _, g := range unit.Guides {
			id := strings.TrimSpace(g.ID)
			if _, ok := firstUnit[id]; !ok {
				firstUnit[id] = i + 1
				assigned = append(assigned, id)
			}
		}
	}
	c.checkEntries("unit", "title", units)
	c.checkEntries("sign-off", "text", criterionEntries(raw.SignoffChecklist))

	for _, id := range assigned {
		for _, needed := range c.guides[id].Prerequisites {
			if firstUnit[needed] > firstUnit[id] {
				c.add("warning", "curriculum_guide_order", "guide %q in unit %d needs %q, which comes later in unit %d",
					id, firstUnit[id], needed, firstUnit[needed])
			}
		}
	}
}

func (c *checker) checkUnit(label string, unit rawUnit) {
	guideIDs := make([]string, len(unit.Guides))
	for i, g := range unit.Guides {
		guideIDs[i] = g.ID
	}
	c.checkRefs(label, "guide", guideIDs, func(id string) bool { _, ok := c.guides[id]; return ok })

	quizIDs := make([]string, len(unit.Quizzes))
	for i, q := range unit.Quizzes {
		quizIDs[i] = q.ID
		// Written so that NaN fails too.
		if t := q.MasteryThreshold; t != nil && !(*t > 0 && *t <= 1) {
			c.add("error", "curriculum_invalid_threshold", "%s: quiz %q mastery_threshold must be above 0 and at most 1", label, q.ID)
		}
	}
	c.checkRefs(label, "quiz", quizIDs, func(id string) bool { return c.quizIDs[id] })

	readings := make([]entry, len(unit.Readings))
	for i, r := range unit.Readings {
		readings[i] = entry{r.ID, r.Title}
	}
	c.checkEntries(label+" reading", "title", readings)

	projects := make([]entry, len(unit.Projects))
	for i, p := range unit.Projects {
		projects[i] = entry{p.ID, p.Title}
		if strings.TrimSpace(p.Path) == "" {
			continue
		}
		if _, err := resolveWorkspacePath(c.dirPath, p.Path); err != nil {
			c.add("warning", "curriculum_missing_project", "%s: project folder %q %s", label, p.Path, pathProblem(err))
		}
	}
	c.checkEntries(label+" project", "title", projects)
	c.checkEntries(label+" criterion", "text", criterionEntries(unit.DoneCriteria))

	for i, m := range unit.Materials {
		if strings.TrimSpace(m.Path) == "" {
			c.add("error", "curriculum_missing_field", "%s material %d: missing path", label, i+1)
		} else if _, err := ValidateMaterialPath(c.dirPath, m.Path); err != nil {
			c.add("error", "curriculum_invalid_material", "%s: material %q %s", label, m.Path, pathProblem(err))
		}
	}
}

// checkRefs checks a unit's list of guides or quizzes. Ones that don't exist yet are allowed, and show as planned.
func (c *checker) checkRefs(label string, kind string, ids []string, exists func(id string) bool) {
	seen := make(map[string]bool, len(ids))
	for i, id := range ids {
		id = strings.TrimSpace(id)
		if id == "" {
			c.add("error", "curriculum_missing_id", "%s %s %d: missing id", label, kind, i+1)
			continue
		}
		if seen[id] {
			c.add("warning", "curriculum_repeated_"+kind, "%s: %s %q is listed twice", label, kind, id)
		}
		seen[id] = true
		if !exists(id) {
			c.add("warning", "curriculum_planned_"+kind, "%s: %s %q doesn't exist, so it shows as planned", label, kind, id)
		}
	}
}

// entry is something a learner can check off, and the text shown for it.
type entry struct{ id, text string }

func criterionEntries(criteria []rawCriterion) []entry {
	entries := make([]entry, len(criteria))
	for i, cr := range criteria {
		entries[i] = entry{cr.ID, cr.Text}
	}
	return entries
}

// checkEntries checks that each entry has text and its own ID, because progress is saved under the ID.
func (c *checker) checkEntries(label string, textField string, entries []entry) {
	seen := make(map[string]bool, len(entries))
	for i, e := range entries {
		id := strings.TrimSpace(e.id)
		if id == "" {
			c.add("error", "curriculum_missing_id", "%s %d: missing id, which progress is saved under", label, i+1)
		} else if seen[id] {
			c.add("error", "curriculum_duplicate_id", "%s %d: duplicate id %q", label, i+1, id)
		}
		seen[id] = true
		if strings.TrimSpace(e.text) == "" {
			c.add("error", "curriculum_missing_field", "%s %d: missing %s", label, i+1, textField)
		}
	}
}

// pathProblem describes a path error without showing where the graph is on this computer.
func pathProblem(err error) string {
	var pathErr *fs.PathError
	if errors.Is(err, fs.ErrNotExist) {
		return "doesn't exist"
	} else if errors.As(err, &pathErr) {
		return "can't be read: " + pathErr.Err.Error()
	}
	return "can't be used: " + err.Error()
}

// CheckInput looks for the same problems in a curriculum that isn't saved yet. Saving would leave out entries without a
// title or text, and make up missing IDs, so check first.
func CheckInput(dirPath string, input CurriculumInputDTO, guides map[string]graph.GuideDetailDTO, quizIDs map[string]bool) ([]graph.ValidationIssueDTO, error) {
	// The input has the same field names as the file, and JSON is also YAML.
	data, err := json.Marshal(input)
	if err != nil {
		return nil, err
	}
	var raw rawCurriculumFile
	if err := yaml.Unmarshal(data, &raw); err != nil {
		return nil, err
	}
	for _, unit := range raw.Units {
		for i, q := range unit.Quizzes {
			if q.threshold() == 0 {
				unit.Quizzes[i].MasteryThreshold = nil // the input can't tell 0 from unset
			}
		}
	}
	c := &checker{dirPath: dirPath, rel: fmt.Sprintf("curriculum %q", input.ID), guides: guides, quizIDs: quizIDs}
	c.checkFile(raw)
	return c.issues, nil
}

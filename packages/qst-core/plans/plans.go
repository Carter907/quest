// Package plans keeps a graph's plans, and which new guides the user has approved.
//
// A plan is a Markdown note in the graph's .plans folder. Its frontmatter lists the new guides, and the ones approved. Approval belongs to those names rather than to the text, so ticking off progress doesn't cancel it.
package plans

import (
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/Carter907/quest/packages/qst-core/graph"
	"github.com/Carter907/quest/packages/qst-core/notes"

	"gopkg.in/yaml.v3"
)

// StyleGuideName is the note in the same folder that holds the graph's own style guide. It isn't a plan.
const StyleGuideName = "style-guide"

const kind = "plan"

// ErrNotApproved means that no approved plan names a guide.
var ErrNotApproved = errors.New("not in an approved plan")

// Summary describes a plan without its text.
type Summary struct {
	Name          string   `json:"name"`
	Description   string   `json:"description,omitempty"`
	Style         string   `json:"style,omitempty" jsonschema:"the shared teaching style this plan uses"`
	NeedsApproval []string `json:"needs_approval,omitempty" jsonschema:"guides in the plan that the user hasn't approved"`
	Problem       string   `json:"problem,omitempty" jsonschema:"why the plan can't be read"`
}

// Plan is a plan with its text.
type Plan struct {
	Summary
	Guides     []string `json:"guides" jsonschema:"every new guide in the plan, including finished ones"`
	Approved   []string `json:"approved_guides" jsonschema:"the guides the user has approved"`
	ApprovedOn string   `json:"approved_on,omitempty" jsonschema:"the date of the latest approval"`
	Text       string   `json:"text" jsonschema:"Markdown"`
	Revision   string   `json:"revision" jsonschema:"identifies this version of the plan"`
}

// Input is the content of a plan to save.
type Input struct {
	Name         string
	Description  string
	Style        string
	Guides       []string
	Text         string
	BaseRevision string // as in notes.Input
}

type header struct {
	Style      string   `yaml:"style"`
	Guides     []string `yaml:"guides"`
	Approved   []string `yaml:"approved_guides"`
	ApprovedOn string   `yaml:"approved_on"`
}

func parseHeader(text string) (header, error) {
	var h header
	err := yaml.Unmarshal([]byte(text), &h)
	// Names taken out of the plan by hand lose their approval too.
	h.Approved = onlyIn(h.Approved, h.Guides)
	return h, err
}

// onlyIn returns the names that are also in allowed.
func onlyIn(names []string, allowed []string) []string {
	return slices.DeleteFunc(slices.Clone(names), func(n string) bool { return !slices.Contains(allowed, n) })
}

func fromNote(note *notes.Note) (*Plan, error) {
	h, err := parseHeader(note.Header)
	if err != nil {
		return nil, fmt.Errorf("%s.md: %w", note.Name, err)
	}
	plan := &Plan{
		Summary: Summary{Name: note.Name, Description: note.Description, Style: strings.TrimSpace(h.Style)},
		Guides:  append([]string{}, h.Guides...), Approved: append([]string{}, h.Approved...),
		ApprovedOn: h.ApprovedOn, Text: note.Text, Revision: note.Revision,
	}
	for _, id := range plan.Guides {
		if !slices.Contains(plan.Approved, id) {
			plan.NeedsApproval = append(plan.NeedsApproval, id)
		}
	}
	return plan, nil
}

// List describes every plan in dirPath, the graph's .plans folder.
func List(dirPath string) ([]Summary, error) {
	list, err := notes.List(dirPath)
	if err != nil {
		return nil, err
	}
	summaries := []Summary{}
	for _, n := range list {
		if isStyleGuide(n.Name) {
			continue
		}
		if plan, err := Read(dirPath, n.Name); err != nil {
			summaries = append(summaries, Summary{Name: n.Name, Problem: err.Error()})
		} else {
			summaries = append(summaries, plan.Summary)
		}
	}
	return summaries, nil
}

func isStyleGuide(name string) bool {
	return strings.EqualFold(strings.TrimSpace(name), StyleGuideName)
}

// Read returns one plan.
func Read(dirPath string, name string) (*Plan, error) {
	if isStyleGuide(name) {
		return nil, fmt.Errorf("%s holds the graph's style guide, not a plan", StyleGuideName)
	}
	note, err := notes.Read(dirPath, kind, name)
	if err != nil {
		return nil, err
	}
	return fromNote(note)
}

// Save creates or edits a plan, with the same rules as notes.Save. Guides that were approved stay approved while the
// plan lists them, and new ones start without approval.
func Save(dirPath string, input Input) (*Plan, error) {
	if isStyleGuide(input.Name) {
		return nil, fmt.Errorf("a plan can't be named %s, which holds the graph's style guide", StyleGuideName)
	}
	guides, err := cleanGuides(input.Guides)
	if err != nil {
		return nil, err
	}
	note, err := notes.SaveFields(dirPath, kind, notes.Input{
		Name: input.Name, Description: input.Description, Text: input.Text, BaseRevision: input.BaseRevision,
	}, func(text string) ([]notes.Field, error) {
		old, err := parseHeader(text)
		if err != nil {
			return nil, err
		}
		approved := onlyIn(old.Approved, guides)
		fields := []notes.Field{
			{Name: "style", Value: orNil(strings.TrimSpace(input.Style))},
			{Name: "guides", Value: listOrNil(guides)},
			{Name: "approved_guides", Value: listOrNil(approved)},
		}
		if len(approved) == 0 {
			fields = append(fields, notes.Field{Name: "approved_on"})
		}
		return fields, nil
	})
	if err != nil {
		return nil, err
	}
	return fromNote(note)
}

// Approve records that the user approved every guide in the version of the plan that revision identifies.
func Approve(dirPath string, name string, planRevision string) (*Plan, error) {
	if planRevision == "" {
		return nil, errors.New("approving a plan needs the revision that the user saw")
	}
	plan, err := Read(dirPath, name)
	if err != nil {
		return nil, err
	}
	// Saving fails if the plan isn't at planRevision, so what was read above is what gets approved.
	note, err := notes.SaveFields(dirPath, kind, notes.Input{
		Name: name, Description: plan.Description, Text: plan.Text, BaseRevision: planRevision,
	}, func(text string) ([]notes.Field, error) {
		current, err := parseHeader(text)
		if err != nil {
			return nil, err
		}
		if len(current.Guides) == 0 {
			return nil, fmt.Errorf("plan %q lists no guides to approve", name)
		}
		return []notes.Field{
			{Name: "approved_guides", Value: current.Guides},
			{Name: "approved_on", Value: time.Now().Format(time.DateOnly)},
		}, nil
	})
	if err != nil {
		return nil, err
	}
	return fromNote(note)
}

// RenameGuide renames a guide in every plan that lists it, along with its approval. The text of the plan stays.
func RenameGuide(dirPath string, oldID string, newID string) error {
	list, err := List(dirPath)
	if err != nil {
		return err
	}
	rename := func(names []string) []string {
		var out []string
		for _, name := range names {
			if name == oldID {
				name = newID
			}
			if !slices.Contains(out, name) {
				out = append(out, name)
			}
		}
		return out
	}
	for _, summary := range list {
		plan, err := Read(dirPath, summary.Name)
		if err != nil || !slices.Contains(plan.Guides, oldID) {
			continue // a plan that can't be read approves nothing
		}
		_, err = notes.SaveFields(dirPath, kind, notes.Input{
			Name: plan.Name, Description: plan.Description, Text: plan.Text, BaseRevision: plan.Revision,
		}, func(string) ([]notes.Field, error) {
			return []notes.Field{
				{Name: "guides", Value: listOrNil(rename(plan.Guides))},
				{Name: "approved_guides", Value: listOrNil(rename(plan.Approved))},
			}, nil
		})
		if err != nil {
			return err
		}
	}
	return nil
}

// CheckApproved returns ErrNotApproved unless one of the graph's plans has approval for a guide. Call it before creating
// a guide on the user's behalf. Plans that can't be read don't count.
func CheckApproved(dirPath string, guideID string) error {
	list, err := List(dirPath)
	if err != nil {
		return err
	}
	waiting := ""
	for _, summary := range list {
		plan, err := Read(dirPath, summary.Name)
		if err != nil {
			continue
		}
		if slices.Contains(plan.Approved, guideID) {
			return nil
		}
		if slices.Contains(plan.Guides, guideID) {
			waiting = plan.Name
		}
	}
	if waiting != "" {
		return fmt.Errorf("guide %q is %w: plan %q lists it, but the user hasn't approved it", guideID, ErrNotApproved, waiting)
	}
	return fmt.Errorf("guide %q is %w", guideID, ErrNotApproved)
}

// cleanGuides trims guide names, and checks that each could be a guide and appears once.
func cleanGuides(names []string) ([]string, error) {
	guides := make([]string, 0, len(names))
	seen := make(map[string]bool, len(names))
	for _, name := range names {
		name = strings.TrimSpace(name)
		if err := graph.ValidateGuideID(name); err != nil {
			return nil, fmt.Errorf("guide %q: %w", name, err)
		}
		if seen[strings.ToLower(name)] {
			return nil, fmt.Errorf("guide %q is listed twice", name)
		}
		seen[strings.ToLower(name)] = true
		guides = append(guides, name)
	}
	return guides, nil
}

func orNil(s string) any {
	if s == "" {
		return nil
	}
	return s
}

func listOrNil(list []string) any {
	if len(list) == 0 {
		return nil
	}
	return list
}

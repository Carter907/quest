package workspace

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/Carter907/quest/packages/qst-core/curriculum"
	"github.com/Carter907/quest/packages/qst-core/graph"
	"github.com/Carter907/quest/packages/qst-core/internal/atomicfile"
	"github.com/Carter907/quest/packages/qst-core/internal/graphlock"
	"github.com/Carter907/quest/packages/qst-core/journal"
	"github.com/Carter907/quest/packages/qst-core/plans"
	"github.com/Carter907/quest/packages/qst-core/practice"
	"github.com/Carter907/quest/packages/qst-core/quiz"
	"github.com/Carter907/quest/packages/qst-core/quizzes"
	"github.com/Carter907/quest/packages/qst-core/revision"
)

// ErrOutdatedPreview means that a token doesn't belong to this change, or that the graph has changed since the preview.
var ErrOutdatedPreview = errors.New("this isn't the change that was previewed, or the graph has changed since, so nothing was done")

// Change is a rename or a delete. Questions can't be renamed, because progress is saved under their IDs.
type Change struct {
	Action  string   `json:"action"` // "rename" or "delete"
	Kind    string   `json:"kind"`   // "guide", "question", "quiz" or "curriculum"
	Names   []string `json:"names"`  // what to delete, or the one thing to rename
	NewName string   `json:"new_name"`
}

// ChangePreview says what a change does.
type ChangePreview struct {
	Files       []string // every file that is renamed, changed or deleted
	Effects     []string // what happens to links, questions and progress, and what is left to fix by hand
	NewProblems []string // problems that Check finds afterwards but not before
	Token       string   // allows ApplyChange to make this change, until the graph's files, progress or notes change
}

// PreviewChange reports what a change would do, and changes nothing. It returns an error if the change can't be made.
func PreviewChange(dirPath string, change Change) (*ChangePreview, error) {
	plan, unlock, err := planChange(dirPath, change)
	if err != nil {
		return nil, err
	}
	unlock()
	return &plan.preview, nil
}

// ApplyChange makes a change that was previewed. It returns ErrOutdatedPreview unless token came from a preview of the
// same change to the same files.
func ApplyChange(dirPath string, change Change, token string) (*ChangePreview, error) {
	plan, unlock, err := planChange(dirPath, change)
	if err != nil {
		return nil, err
	}
	defer unlock()
	if token != plan.preview.Token {
		return nil, ErrOutdatedPreview
	}
	return &plan.preview, plan.write()
}

// changePlan holds a graph's files before and after a change, by slash-separated path.
type changePlan struct {
	root          string
	before, after map[string]textFile
	renamedFrom   string // the old path of the one file that a rename moves
	renamedTo     string
	preview       ChangePreview
}

type textFile struct {
	data []byte
	link bool
}

// planChange makes the change in a temporary copy of the graph's text files, and compares the two. That way a preview
// shows exactly what will happen, and a change that fails partway leaves the graph alone. The graph stays locked until
// the caller calls unlock.
func planChange(dirPath string, change Change) (plan *changePlan, unlock func(), err error) {
	if change, err = change.clean(); err != nil {
		return nil, nil, err
	}
	root, err := filepath.EvalSymlinks(dirPath)
	if err != nil {
		return nil, nil, err
	}
	release, err := lockWithPlans(root)
	if err != nil {
		return nil, nil, err
	}
	defer func() {
		if err != nil {
			release()
		}
	}()

	plan = &changePlan{root: root}
	if plan.before, err = readTextFiles(root); err != nil {
		return nil, nil, err
	}

	temp, err := os.MkdirTemp("", "quest-change-*")
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = os.RemoveAll(temp) }()
	if temp, err = filepath.EvalSymlinks(temp); err != nil {
		return nil, nil, err
	}
	for name, file := range plan.before {
		path := filepath.Join(temp, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
			return nil, nil, err
		}
		if err := os.WriteFile(path, file.data, 0o600); err != nil {
			return nil, nil, err
		}
	}
	defer graphlock.Forget(temp)
	defer graphlock.Forget(filepath.Join(temp, ".plans"))

	was, err := readFacts(temp)
	if err == nil {
		err = change.run(temp)
	}
	if err != nil {
		return nil, nil, errors.New(withoutFolder(err.Error(), temp))
	}
	now, err := readFacts(temp)
	if err != nil {
		return nil, nil, errors.New(withoutFolder(err.Error(), temp))
	}
	if plan.after, err = readTextFiles(temp); err != nil {
		return nil, nil, err
	}

	if err := plan.compareFiles(); err != nil {
		return nil, nil, err
	}
	plan.preview.Effects = change.effects(was, now)
	plan.preview.NewProblems = change.newProblems(was, now, temp)
	if plan.preview.Token, err = change.token(plan.before); err != nil {
		return nil, nil, err
	}
	return plan, release, nil
}

// lockWithPlans locks a graph and its plans, which have a lock of their own.
func lockWithPlans(root string) (unlock func(), err error) {
	unlockGraph, err := graphlock.Lock(root)
	if err != nil {
		return nil, err
	}
	plansDir := filepath.Join(root, ".plans")
	if info, err := os.Lstat(plansDir); err != nil || !info.IsDir() {
		return unlockGraph, nil
	}
	unlockPlans, err := graphlock.Lock(plansDir)
	if err != nil {
		unlockGraph()
		return nil, err
	}
	return func() { unlockPlans(); unlockGraph() }, nil
}

// readTextFiles reads every file that a change could read or write: guides, YAML files, plans, progress and notes.
func readTextFiles(root string) (map[string]textFile, error) {
	files := make(map[string]textFile)
	err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		name, err := filepath.Rel(root, path)
		if err != nil {
			return err
		}
		name = filepath.ToSlash(name)
		hidden := strings.HasPrefix(entry.Name(), ".")
		if entry.IsDir() {
			if name != "." && name != ".plans" && (hidden || entry.Name() == "node_modules") {
				return filepath.SkipDir
			}
			return nil
		}
		switch ext := strings.ToLower(filepath.Ext(name)); {
		case name == ".practice_history.json" || name == journal.FileName:
		case hidden || ext != ".md" && ext != ".yaml" && ext != ".yml":
			return nil
		}
		link := entry.Type()&fs.ModeSymlink != 0
		if info, err := os.Stat(path); link && (err != nil || !info.Mode().IsRegular()) {
			return nil // a broken link, or one to a folder, which loading a graph doesn't follow
		}
		data, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		files[name] = textFile{data, link}
		return nil
	})
	return files, err
}

func (c Change) clean() (Change, error) {
	names := make([]string, 0, len(c.Names))
	for _, name := range c.Names {
		if name = strings.TrimSpace(name); name != "" && !slices.Contains(names, name) {
			names = append(names, name)
		}
	}
	c.Names, c.NewName = names, strings.TrimSpace(c.NewName)

	if !slices.Contains([]string{"guide", "question", "quiz", "curriculum"}, c.Kind) {
		return c, fmt.Errorf("unknown kind %q: use guide, question, quiz or curriculum", c.Kind)
	}
	if len(c.Names) == 0 {
		return c, fmt.Errorf("the %s needs a name", c.Kind)
	}
	switch c.Action {
	case "delete":
		if c.NewName != "" {
			return c, errors.New("a delete doesn't take a new name")
		}
	case "rename":
		if c.Kind == "question" {
			return c, errors.New("a question's id can't be changed, because progress is saved under it")
		}
		if len(c.Names) != 1 || c.NewName == "" {
			return c, errors.New("a rename needs one name and a new name")
		}
	default:
		return c, fmt.Errorf("unknown action %q: use rename or delete", c.Action)
	}
	return c, nil
}

// token identifies the change and the files it starts from.
func (c Change) token(files map[string]textFile) (string, error) {
	hashes := make(map[string]string, len(files))
	for name, file := range files {
		hashes[name] = revision.Of(file.data)
	}
	data, err := json.Marshal([]any{c, hashes}) // sorts the names
	return revision.Of(data), err
}

// --- Making the change ---

func (c Change) run(dir string) error {
	if c.Action == "rename" {
		return c.rename(dir, c.Names[0])
	}
	// A guide can't be deleted while it is the only sub-guide of another, so try again after deleting that one.
	for left := c.Names; len(left) > 0; {
		var blocked []string
		var problems []error
		for _, name := range left {
			if err := c.delete(dir, name); err != nil {
				blocked = append(blocked, name)
				problems = append(problems, err)
			}
		}
		if len(blocked) == len(left) {
			return errors.Join(problems...)
		}
		left = blocked
	}
	return nil
}

func (c Change) rename(dir string, name string) error {
	switch c.Kind {
	case "guide":
		if err := mutationError(RenameGuide(dir, name, c.NewName)); err != nil {
			return err
		}
		return plans.RenameGuide(filepath.Join(dir, ".plans"), name, c.NewName)
	case "quiz":
		if err := quizzes.Rename(dir, name, c.NewName); err != nil {
			return err
		}
		if _, err := curriculum.RenameQuizRefs(dir, name, c.NewName); err != nil {
			return err
		}
		return practice.RenameQuizRefs(dir, name, c.NewName)
	default:
		_, err := curriculum.Rename(dir, name, c.NewName)
		return err
	}
}

func (c Change) delete(dir string, name string) error {
	switch c.Kind {
	case "guide":
		return mutationError(DeleteGuide(dir, name, DeleteGuideOptions{UnlinkReferences: true, ItemAction: "delete"}))
	case "question":
		items, err := quiz.GetItems(dir, "")
		if err != nil {
			return err
		}
		if !slices.ContainsFunc(items, func(item quiz.QuizItemDTO) bool { return item.ID == name }) {
			return fmt.Errorf("question %q not found in items.yaml", name)
		}
		if err := quiz.DeleteItem(dir, name); err != nil {
			return err
		}
		return practice.DeleteRecord(dir, name)
	case "quiz":
		if err := quizzes.Delete(dir, name); err != nil {
			return err
		}
		files, err := curriculum.PlanQuizRemoval(dir, name)
		if err != nil {
			return err
		}
		for path, data := range files {
			if err := atomicfile.Write(path, data); err != nil {
				return err
			}
		}
		return practice.DeleteQuizRecords(dir, name)
	default:
		_, err := curriculum.Delete(dir, name)
		return err
	}
}

func mutationError(res *graph.GraphMutationResultDTO, err error) error {
	if err != nil || res.Saved {
		return err
	}
	_, err = split(res.Validation.Issues)
	return err
}

// --- Describing it ---

// facts are the parts of a graph that a rename or delete can affect.
type facts struct {
	owners    map[string]bool // everything that can hold a link
	links     []link
	questions map[string]string // the guide of each question in items.yaml, by ID
	progress  int               // saved answers and checkmarks
	notes     map[string]int    // how many notes the reader has on each guide
	problems  []string
	guides    map[string]graph.GuideDetailDTO
	plans     []plans.Plan
}

type link struct{ owner, text string }

func readFacts(dir string) (*facts, error) {
	f := &facts{owners: make(map[string]bool), questions: make(map[string]string)}
	add := func(owner string, format string, args ...any) {
		f.links = append(f.links, link{owner, fmt.Sprintf(format, args...)})
	}

	snap, err := graph.LoadSnapshot(dir)
	if err != nil {
		return nil, err
	}
	f.guides = snap.Guides
	for _, id := range slices.Sorted(maps.Keys(snap.Guides)) {
		owner := fmt.Sprintf("guide %q", id)
		f.owners[owner] = true
		for _, name := range snap.Guides[id].Prerequisites {
			add(owner, "prerequisite %q", name)
		}
		for _, sub := range snap.Guides[id].SubGuides {
			add(owner, "sub-guide %q for %q", sub.Guide, sub.Segment)
		}
	}
	for _, tour := range snap.Manifest.Tours {
		owner := fmt.Sprintf("tour %q", tour.Name)
		f.owners[owner] = true
		for _, name := range tour.Guides {
			add(owner, "guide %q", name)
		}
	}

	items, err := quiz.GetItems(dir, "")
	if err != nil {
		return nil, err
	}
	for _, item := range items {
		f.questions[item.ID] = item.GuideID
	}
	allQuizzes, err := quizzes.LoadAll(dir)
	if err != nil {
		return nil, err
	}
	for _, q := range allQuizzes {
		owner := fmt.Sprintf("quiz %q", q.ID)
		f.owners[owner] = true
		for _, name := range q.RelatedGuides {
			add(owner, "related guide %q", name)
		}
		for _, item := range q.Items {
			if item.GuideID != "" {
				add(owner, "guide %q of question %q", item.GuideID, item.ID)
			}
		}
	}

	curriculums, err := curriculum.List(dir)
	if err != nil {
		return nil, err
	}
	for _, summary := range curriculums {
		owner := fmt.Sprintf("curriculum %q", summary.ID)
		f.owners[owner] = true
		input, err := curriculum.GetInput(dir, summary.ID)
		if err != nil {
			return nil, err
		}
		for _, unit := range input.Units {
			for _, ref := range unit.Guides {
				add(owner, "guide %q in unit %q", ref.ID, unit.ID)
			}
			for _, ref := range unit.Quizzes {
				add(owner, "quiz %q in unit %q", ref.ID, unit.ID)
			}
		}
	}

	if f.progress, err = countProgress(dir); err != nil {
		return nil, err
	}
	if f.notes, err = journal.CountByGuide(dir); err != nil {
		return nil, err
	}
	check, err := Check(dir)
	if err != nil {
		return nil, err
	}
	for _, issue := range check.Issues {
		f.problems = append(f.problems, issue.Message)
	}

	summaries, err := plans.List(filepath.Join(dir, ".plans"))
	if err != nil {
		return nil, err
	}
	for _, summary := range summaries {
		if plan, err := plans.Read(filepath.Join(dir, ".plans"), summary.Name); err == nil {
			f.plans = append(f.plans, *plan)
		}
	}
	return f, nil
}

func countProgress(dir string) (int, error) {
	answers, err := practice.GetHistory(dir)
	if err != nil {
		return 0, err
	}
	quizAnswers, err := practice.GetQuizHistory(dir)
	if err != nil {
		return 0, err
	}
	checks, err := practice.GetCurriculumProgress(dir)
	return len(answers) + len(quizAnswers) + len(checks), err
}

func (c Change) effects(was *facts, now *facts) []string {
	effects := []string{}
	add := func(format string, args ...any) { effects = append(effects, fmt.Sprintf(format, args...)) }

	verb := "removes a link"
	if c.Action == "rename" {
		verb = "updates a link"
	}
	for _, l := range missing(was.links, now.links) {
		if now.owners[l.owner] { // otherwise the link goes with its owner
			add("%s: %s, %s", verb, l.owner, l.text)
		}
	}

	var deleted, moved []string
	for _, id := range slices.Sorted(maps.Keys(was.questions)) {
		if guide, ok := now.questions[id]; !ok {
			deleted = append(deleted, id)
		} else if guide != was.questions[id] {
			moved = append(moved, id)
		}
	}
	if len(deleted) > 0 {
		add("deletes practice questions (%d): %s", len(deleted), strings.Join(deleted, ", "))
	}
	if len(moved) > 0 {
		add("updates the guide of practice questions (%d): %s", len(moved), strings.Join(moved, ", "))
	}
	if lost := was.progress - now.progress; lost > 0 {
		add("deletes saved progress (%d answered questions or checkmarks)", lost)
	}

	if c.Kind == "guide" {
		notes := 0
		for _, name := range c.Names {
			notes += was.notes[name]
		}
		if notes > 0 && c.Action == "rename" {
			add("updates the guide of the reader's notes (%d)", notes)
		} else if notes > 0 {
			add("keeps the reader's notes (%d), without their guide", notes)
		}

		// Text isn't changed, so say where to look.
		for _, name := range c.Names {
			if guide, ok := now.guides[c.NewName]; ok && c.Action == "rename" && strings.Contains(guide.Body, name) {
				add("leaves %q in the guide's own text, which may need an edit", name)
			}
			for _, plan := range now.plans {
				if slices.Contains(plan.Guides, name) || strings.Contains(plan.Text, name) {
					add("leaves %q in plan %q, which may need an edit", name, plan.Name)
				}
			}
		}
	}
	return effects
}

func (c Change) newProblems(was *facts, now *facts, temp string) []string {
	// A rename also changes the name in messages about problems that were already there.
	sameName := func(problems []string) []string {
		out := make([]string, len(problems))
		for i, problem := range problems {
			out[i] = withoutFolder(problem, temp)
			if c.Action == "rename" {
				out[i] = strings.ReplaceAll(out[i], c.Names[0], c.NewName)
			}
		}
		return out
	}
	return append([]string{}, missing(sameName(now.problems), sameName(was.problems))...)
}

// missing returns what is in list but not in other, counting repeats.
func missing[T comparable](list []T, other []T) []T {
	counts := make(map[T]int, len(other))
	for _, v := range other {
		counts[v]++
	}
	var out []T
	for _, v := range list {
		if counts[v] > 0 {
			counts[v]--
		} else {
			out = append(out, v)
		}
	}
	return out
}

// withoutFolder makes the paths in a message relative to dir.
func withoutFolder(message string, dir string) string {
	dir += string(filepath.Separator)
	quoted := strings.ReplaceAll(dir, `\`, `\\`) // as in %q
	return strings.ReplaceAll(strings.ReplaceAll(message, quoted, ""), dir, "")
}

// --- Writing it ---

// compareFiles describes the files that differ, and checks that they can be changed.
func (p *changePlan) compareFiles() error {
	var created, changed, deleted []string
	for _, name := range slices.Sorted(maps.Keys(p.after)) {
		if old, ok := p.before[name]; !ok {
			created = append(created, name)
		} else if !bytes.Equal(old.data, p.after[name].data) {
			changed = append(changed, name)
		}
	}
	for _, name := range slices.Sorted(maps.Keys(p.before)) {
		if _, ok := p.after[name]; !ok {
			deleted = append(deleted, name)
		}
	}
	for _, name := range append(changed, deleted...) {
		if p.before[name].link {
			return fmt.Errorf("%s is a link to another file, so change it by hand", name)
		}
	}

	// Only a rename creates a file, and it always replaces exactly one.
	if len(created) == 1 && len(deleted) == 1 {
		p.renamedFrom, p.renamedTo = deleted[0], created[0]
		// The copy doesn't hold every file, so look in the graph too. It can be the same file if only the case differs.
		if target, err := os.Lstat(p.path(p.renamedTo)); err == nil {
			if source, err := os.Lstat(p.path(p.renamedFrom)); err != nil || !os.SameFile(source, target) {
				return fmt.Errorf("%s already exists", p.renamedTo)
			}
		}
		p.preview.Files = append(p.preview.Files, fmt.Sprintf("rename %s to %s", p.renamedFrom, p.renamedTo))
	} else if len(created) > 0 {
		return fmt.Errorf("unexpected new files: %s", strings.Join(created, ", "))
	} else {
		for _, name := range deleted {
			p.preview.Files = append(p.preview.Files, "delete "+name)
		}
	}
	for _, name := range changed {
		p.preview.Files = append(p.preview.Files, "change "+name)
	}
	return nil
}

func (p *changePlan) path(name string) string {
	return filepath.Join(p.root, filepath.FromSlash(name))
}

// write makes the graph's files match p.after. If a file can't be written, it puts back the ones before it.
func (p *changePlan) write() (err error) {
	var undo []func() error
	defer func() {
		if err == nil {
			return
		}
		for _, step := range slices.Backward(undo) {
			if undoErr := step(); undoErr != nil {
				err = fmt.Errorf("%w. Some files were changed and couldn't be put back: %w", err, undoErr)
				return
			}
		}
		err = fmt.Errorf("nothing was changed: %w", err)
	}()

	if p.renamedTo != "" {
		from, to := p.path(p.renamedFrom), p.path(p.renamedTo)
		if err := os.Rename(from, to); err != nil {
			return err
		}
		undo = append(undo, func() error { return os.Rename(to, from) })
	}
	for _, name := range slices.Sorted(maps.Keys(p.after)) {
		old := p.before[name]
		if name == p.renamedTo {
			old = p.before[p.renamedFrom]
		}
		if bytes.Equal(old.data, p.after[name].data) {
			continue
		}
		if err := atomicfile.Write(p.path(name), p.after[name].data); err != nil {
			return err
		}
		undo = append(undo, func() error { return atomicfile.Write(p.path(name), old.data) })
	}
	// Delete last, so that nothing is gone until everything else has worked.
	for _, name := range slices.Sorted(maps.Keys(p.before)) {
		if _, ok := p.after[name]; ok || name == p.renamedFrom {
			continue
		}
		if err := os.Remove(p.path(name)); err != nil {
			return err
		}
		undo = append(undo, func() error { return atomicfile.Write(p.path(name), p.before[name].data) })
	}
	return nil
}

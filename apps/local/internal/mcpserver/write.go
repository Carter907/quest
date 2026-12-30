package mcpserver

import (
	"errors"
	"fmt"
	"path/filepath"
	"slices"
	"strings"

	"github.com/Carter907/quest/apps/local/internal/library"
	"github.com/Carter907/quest/packages/qst-core/curriculum"
	"github.com/Carter907/quest/packages/qst-core/graph"
	"github.com/Carter907/quest/packages/qst-core/plans"
	"github.com/Carter907/quest/packages/qst-core/quiz"
	"github.com/Carter907/quest/packages/qst-core/quizzes"
	"github.com/Carter907/quest/packages/qst-core/workspace"

	"github.com/google/jsonschema-go/jsonschema"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

func (s *server) addWritingTools(m *mcp.Server) {
	addWriteTool(m, "create_graph", "Create a graph", "Create an empty graph in the library. Save its plan next, because new guides need an approved one.", s.createGraph)
	addWriteTool(m, "update_graph", "Change a graph's settings or tours", "Change a graph's title, description, subjects, sources, rules or tours. Anything you leave out stays as it is.", s.updateGraph)
	addWriteTool(m, "save_guide", "Save a guide",
		"Create a guide that the user has approved in a plan, or edit one by passing its revision. In an edit, anything you leave out stays as it is. The result lists problems with the guide that you should fix.", s.saveGuide)
	addReadTool(m, "read_questions", "Read a guide's questions", "Get the practice questions about one guide, with the revision of each.", s.readQuestions)
	addContentTool(m, "save_questions", "Save questions",
		"Create practice questions about guides, or edit ones by passing their revisions. If one has a mistake, none are saved. An edit replaces the whole question.", s.saveQuestions)
	addReadTool(m, "read_quiz", "Read a quiz", "Get a standalone quiz with all of its questions.", s.readQuiz)
	addContentTool(m, "save_quiz", "Save a quiz", "Create a standalone quiz, or edit one by passing its revision. An edit replaces the whole quiz, so include every question.", s.saveQuiz)
	addReadTool(m, "read_curriculum", "Read a curriculum", "Get a curriculum with all of its units.", s.readCurriculum)
	addContentTool(m, "save_curriculum", "Save a curriculum",
		"Create a curriculum, or edit one by passing its revision. An edit replaces the whole curriculum, so include every unit. Leave out anything about a learner.", s.saveCurriculum)
	addReadTool(m, "preview_change", "Preview a rename or delete",
		"See what renaming or deleting something would do, without doing it. Show the user every file and effect it lists, and ask if they agree.", s.previewChange)
	addWriteTool(m, "confirm_change", "Rename or delete",
		"Make a change from preview_change. Call it only after the user has seen the preview and clearly said yes. The token stops working if the graph, its saved progress or the reader's notes change.", s.confirmChange)
	addReadTool(m, "check_graph", "Check a graph", "Find problems in a graph's guides, links, questions, quizzes and curriculums. It can't tell whether an answer is right.", s.checkGraph)
}

// addContentTool adds a write tool whose input holds a question, quiz or curriculum. Their Go types mark every field that
// is always written to a file as required, even ones that few entries need, such as a unit's readings. Only the tool's
// own inputs stay required here, and saving explains what else is missing.
func addContentTool[In, Out any](m *mcp.Server, name string, title string, description string, run func(In) (Out, error)) {
	schema, err := jsonschema.For[In](nil)
	if err != nil {
		panic(fmt.Sprintf("input of %s: %v", name, err)) // depends only on the type, so tests would catch it
	}
	for _, property := range schema.Properties {
		makeOptional(property)
	}
	addToolWithSchema(m, name, title, description, writeHints(), schema, run)
}

func makeOptional(s *jsonschema.Schema) {
	if s == nil {
		return
	}
	s.Required = nil
	// The tools take revisions as inputs of their own.
	delete(s.Properties, "base_revision")
	s.PropertyOrder = slices.DeleteFunc(s.PropertyOrder, func(name string) bool { return name == "base_revision" })
	for _, property := range s.Properties {
		makeOptional(property)
	}
	makeOptional(s.Items)
	makeOptional(s.AdditionalProperties)
}

// graphDir returns a graph's folder, after checking that the files about to be used in it don't lead outside.
func (s *server) graphDir(name string, files ...string) (string, error) {
	dir, err := s.library.GraphDir(name)
	if err != nil {
		return "", err
	}
	for _, file := range files {
		if err := library.CheckInside(dir, filepath.Join(dir, filepath.FromSlash(file))); err != nil {
			return "", fmt.Errorf("%w the graph", err)
		}
	}
	return dir, nil
}

// mutationError explains why a graph change was refused, which qst-core reports as issues instead of an error.
func mutationError(res *graph.GraphMutationResultDTO, err error) error {
	if err != nil || res.Saved {
		return err
	}
	messages := make([]string, len(res.Validation.Issues))
	for i, issue := range res.Validation.Issues {
		messages[i] = issue.Message
	}
	return errors.New("nothing was saved:\n- " + strings.Join(messages, "\n- "))
}

// --- Graph settings ---

type createGraphInput struct {
	Graph            string   `json:"graph" jsonschema:"the folder name, such as calculus-foundations. It can't be changed later."`
	Title            string   `json:"title"`
	Description      string   `json:"description" jsonschema:"one sentence on what the graph teaches and to whom"`
	Scopes           []string `json:"scopes,omitempty" jsonschema:"layers from smallest to largest. The default is definition, description, explanation and lesson."`
	RelaxedSubguides bool     `json:"relaxed_subguides,omitempty" jsonschema:"let sub-guides skip scopes. The default is false."`
	RequireSubguides *bool    `json:"require_subguides,omitempty" jsonschema:"every guide above the lowest scope needs a sub-guide. The default is true."`
}

type savedGraphOutput struct {
	Graph            string `json:"graph"`
	ManifestRevision string `json:"manifest_revision" jsonschema:"pass this to update_graph"`
}

func (s *server) createGraph(in createGraphInput) (savedGraphOutput, error) {
	settings := graph.DefaultManifestInput(in.Title, in.Description)
	if len(in.Scopes) > 0 {
		settings.Scopes = in.Scopes
	}
	settings.RelaxedSubguides = in.RelaxedSubguides
	if in.RequireSubguides != nil {
		settings.RequireSubguides = *in.RequireSubguides
	}
	res, err := s.library.CreateGraph(in.Graph, settings)
	if err := mutationError(res, err); err != nil {
		return savedGraphOutput{}, err
	}
	return savedGraphOutput{filepath.Base(res.DirPath), res.Graph.ManifestRevision}, nil
}

type updateGraphInput struct {
	Graph            string             `json:"graph" jsonschema:"a graph from list_graphs"`
	ManifestRevision string             `json:"manifest_revision" jsonschema:"from read_graph"`
	Title            *string            `json:"title,omitempty"`
	Description      *string            `json:"description,omitempty"`
	Subjects         *[]string          `json:"subjects,omitempty" jsonschema:"up to three broad fields, such as Mathematics, main one first. This replaces the current list. Set it only when the user asks or agrees, because anyone who gets the graph can see it."`
	Scopes           []string           `json:"scopes,omitempty" jsonschema:"every layer, from smallest to largest"`
	RelaxedSubguides *bool              `json:"relaxed_subguides,omitempty"`
	RequireSubguides *bool              `json:"require_subguides,omitempty"`
	StrictCoverage   *bool              `json:"strict_coverage,omitempty"`
	Authors          []string           `json:"authors,omitempty" jsonschema:"set only when the user asks, because anyone who gets the graph can see it"`
	License          *string            `json:"license,omitempty" jsonschema:"set only when the user asks"`
	Sources          *[]graph.SourceDTO `json:"sources,omitempty" jsonschema:"every work the graph is based on. This replaces the current list. Set it only after the user has seen and approved the list, because anyone who gets the graph can see it. Each has a title and optionally by (who made it), url (starting with http:// or https://) and note (how the graph uses it)."`
	Tours            *[]graph.TourDTO   `json:"tours,omitempty" jsonschema:"every tour, each with its guides in reading order. This replaces the current tours."`
}

func (s *server) updateGraph(in updateGraphInput) (savedGraphOutput, error) {
	if in.ManifestRevision == "" {
		return savedGraphOutput{}, errors.New("manifest_revision is needed: get it from read_graph")
	}
	dir, err := s.graphDir(in.Graph)
	if err != nil {
		return savedGraphOutput{}, err
	}
	g, err := graph.Load(dir)
	if err != nil {
		return savedGraphOutput{}, err
	}
	if _, err := s.graphDir(in.Graph, g.ManifestFile); err != nil {
		return savedGraphOutput{}, err
	}
	// If g is newer than the revision, saving fails, so its values can't be mixed with an outdated edit.
	settings := graph.ManifestInputDTO{
		Title: valueOr(in.Title, g.Title), Description: valueOr(in.Description, g.Description),
		Authors: in.Authors, License: in.License, Scopes: g.Scopes,
		RelaxedSubguides: valueOr(in.RelaxedSubguides, g.RelaxedSubguides),
		StrictCoverage:   valueOr(in.StrictCoverage, g.StrictCoverage),
		RequireSubguides: valueOr(in.RequireSubguides, g.RequireSubguides),
		Subjects:         valueOr(in.Subjects, nil), // nil keeps the saved subjects
		Sources:          valueOr(in.Sources, nil),  // nil keeps the saved sources
		Tours:            valueOr(in.Tours, g.Tours),
		BaseRevision:     in.ManifestRevision,
	}
	if in.Scopes != nil {
		settings.Scopes = in.Scopes
	}
	res, err := graph.UpdateManifest(dir, settings)
	if err := mutationError(res, err); err != nil {
		return savedGraphOutput{}, err
	}
	return savedGraphOutput{in.Graph, res.Graph.ManifestRevision}, nil
}

func valueOr[T any](value *T, fallback T) T {
	if value == nil {
		return fallback
	}
	return *value
}

// --- Guides ---

type saveGuideInput struct {
	Graph         string               `json:"graph" jsonschema:"a graph from list_graphs"`
	Guide         string               `json:"guide" jsonschema:"the guide's name, which is also its file name. It can't be changed here."`
	Folder        string               `json:"folder,omitempty" jsonschema:"for a new guide, the folder to put it in, such as limits. An edit can't move a guide."`
	Scope         *string              `json:"scope,omitempty" jsonschema:"one of the graph's scopes. Needed for a new guide."`
	Prerequisites *[]string            `json:"prerequisites,omitempty" jsonschema:"guides of the same scope to read first"`
	SubGuides     *[]graph.SubGuideDTO `json:"sub_guides,omitempty" jsonschema:"lower guides this one is built from. Each segment is the part of this guide's body that covers it, such as '## Limits'."`
	Tags          *[]string            `json:"tags,omitempty" jsonschema:"the topics it is about, in lowercase with hyphens, such as rates-of-change. Reuse tags from read_graph where they fit."`
	Body          *string              `json:"body,omitempty" jsonschema:"the whole text in Markdown, without frontmatter. Needed for a new guide."`
	Revision      string               `json:"revision,omitempty" jsonschema:"to edit a guide, the revision from read_guides. Leave it out to create one."`
}

type savedGuideOutput struct {
	Guide    string   `json:"guide"`
	Revision string   `json:"revision" jsonschema:"pass this to edit it again"`
	Problems []string `json:"problems" jsonschema:"what is wrong with the guide now that it is saved, including its questions"`
}

func (s *server) saveGuide(in saveGuideInput) (savedGuideOutput, error) {
	var res *graph.GraphMutationResultDTO
	var err error
	if in.Revision == "" {
		res, err = s.createGuide(in)
	} else {
		res, err = s.editGuide(in)
	}
	if err := mutationError(res, err); err != nil {
		return savedGuideOutput{}, err
	}
	out := savedGuideOutput{Guide: res.Guide.ID, Revision: res.Guide.Revision, Problems: []string{}}
	for _, issue := range res.Validation.Issues {
		if issue.GuideID == res.Guide.ID {
			out.Problems = append(out.Problems, issue.Message)
		}
	}
	return out, nil
}

func (s *server) createGuide(in saveGuideInput) (*graph.GraphMutationResultDTO, error) {
	name := strings.TrimSpace(in.Guide)
	dir, err := s.graphDir(in.Graph, filepath.Join(in.Folder, name+".md"))
	if err != nil {
		return nil, err
	}
	g, err := graph.LoadFull(dir)
	if err != nil {
		return nil, err
	}
	if _, exists := g.Guides[name]; exists {
		return nil, fmt.Errorf("guide %q already exists: to edit it, read it first and pass its revision", name)
	}
	plansDir, err := s.library.PlansDir(in.Graph)
	if err != nil {
		return nil, err
	}
	if err := plans.CheckApproved(plansDir, name); errors.Is(err, plans.ErrNotApproved) {
		return nil, fmt.Errorf("%w. Save a plan that lists it, show the plan to the user, and record their approval before you create it", err)
	} else if err != nil {
		return nil, err
	}
	if valueOr(in.Scope, "") == "" || strings.TrimSpace(valueOr(in.Body, "")) == "" {
		return nil, errors.New("a new guide needs a scope and a body")
	}
	return graph.CreateGuide(dir, graph.CreateGuideRequest{
		ID: name, FolderPath: in.Folder, Scope: *in.Scope, Body: *in.Body,
		Prerequisites: valueOr(in.Prerequisites, nil), SubGuides: valueOr(in.SubGuides, nil), Tags: valueOr(in.Tags, nil),
	})
}

func (s *server) editGuide(in saveGuideInput) (*graph.GraphMutationResultDTO, error) {
	dir, err := s.graphDir(in.Graph)
	if err != nil {
		return nil, err
	}
	g, err := graph.LoadFull(dir)
	if err != nil {
		return nil, err
	}
	guide, ok := g.Guides[in.Guide]
	if !ok {
		return nil, fmt.Errorf("guide %q not found", in.Guide)
	}
	if err := library.CheckInside(dir, guide.Path); err != nil {
		return nil, fmt.Errorf("guide %q: %w the graph", in.Guide, err)
	}
	if in.Folder != "" && strings.Trim(in.Folder, "/") != guide.FolderPath {
		return nil, fmt.Errorf("guide %q is in folder %q, and an edit can't move it", in.Guide, guide.FolderPath)
	}
	if guide.ParseError != "" && (in.Scope == nil || in.Prerequisites == nil || in.SubGuides == nil || in.Tags == nil) {
		return nil, fmt.Errorf("the frontmatter of guide %q can't be read, so pass its scope, prerequisites, sub_guides and tags to replace it: %s", in.Guide, guide.ParseError)
	}
	if in.Body != nil && strings.TrimSpace(*in.Body) == "" {
		return nil, errors.New("a guide's body can't be empty")
	}
	// If guide is newer than the revision, saving fails, so its values can't be mixed with an outdated edit.
	return graph.SaveGuide(dir, graph.SaveGuideRequest{
		ID: in.Guide, Scope: valueOr(in.Scope, guide.Scope), Body: valueOr(in.Body, guide.Body),
		Prerequisites: valueOr(in.Prerequisites, guide.Prerequisites), SubGuides: valueOr(in.SubGuides, guide.SubGuides),
		Tags: valueOr(in.Tags, guide.Tags), BaseRevision: in.Revision,
	})
}

// --- Questions ---

type readQuestionsInput struct {
	Graph string `json:"graph" jsonschema:"a graph from list_graphs"`
	Guide string `json:"guide" jsonschema:"a guide from read_graph"`
}

type questionEdit struct {
	Question quiz.QuizItemDTO `json:"question" jsonschema:"the fields each type needs are in the practice topic of get_authoring_instructions"`
	Revision string           `json:"revision,omitempty" jsonschema:"to edit a question, the revision from read_questions. Leave it out to create one."`
}

type questionsOutput struct {
	Questions []questionEdit `json:"questions"`
}

func (s *server) readQuestions(in readQuestionsInput) (questionsOutput, error) {
	dir, err := s.graphDir(in.Graph, "items.yaml")
	if err != nil {
		return questionsOutput{}, err
	}
	items, err := quiz.GetItems(dir, in.Guide)
	if err != nil {
		return questionsOutput{}, err
	}
	out := questionsOutput{Questions: make([]questionEdit, 0, len(items))}
	for _, item := range items {
		revision, err := quiz.ItemRevision(item)
		if err != nil {
			return questionsOutput{}, err
		}
		out.Questions = append(out.Questions, questionEdit{item, revision})
	}
	return out, nil
}

type saveQuestionsInput struct {
	Graph     string         `json:"graph" jsonschema:"a graph from list_graphs"`
	Questions []questionEdit `json:"questions"`
}

type savedQuestionsOutput struct {
	Revisions map[string]string `json:"revisions" jsonschema:"the revision of each saved question, by its id"`
	Warnings  []string          `json:"warnings"`
}

func (s *server) saveQuestions(in saveQuestionsInput) (savedQuestionsOutput, error) {
	if len(in.Questions) == 0 {
		return savedQuestionsOutput{}, errors.New("there are no questions to save")
	}
	dir, err := s.graphDir(in.Graph, "items.yaml")
	if err != nil {
		return savedQuestionsOutput{}, err
	}
	edits := make([]quiz.ItemEdit, len(in.Questions))
	saved := make(map[string]bool, len(in.Questions))
	for i, q := range in.Questions {
		q.Question.ID = strings.TrimSpace(q.Question.ID)
		edits[i] = quiz.ItemEdit{Item: q.Question, BaseRevision: q.Revision}
		saved[q.Question.ID] = true
	}
	warnings, err := workspace.SaveQuestions(dir, edits)
	if err != nil {
		return savedQuestionsOutput{}, err
	}
	items, err := quiz.GetItems(dir, "")
	if err != nil {
		return savedQuestionsOutput{}, err
	}
	out := savedQuestionsOutput{Revisions: make(map[string]string, len(edits)), Warnings: append([]string{}, warnings...)}
	for _, item := range items {
		if saved[item.ID] {
			if out.Revisions[item.ID], err = quiz.ItemRevision(item); err != nil {
				return savedQuestionsOutput{}, err
			}
		}
	}
	return out, nil
}

// --- Quizzes and curriculums ---

type savedFileOutput struct {
	ID       string   `json:"id"`
	Revision string   `json:"revision" jsonschema:"pass this to edit it again"`
	Warnings []string `json:"warnings"`
}

type quizInput struct {
	Graph string `json:"graph" jsonschema:"a graph from list_graphs"`
	Quiz  string `json:"quiz" jsonschema:"a quiz ID from read_graph"`
}

type quizContent struct {
	Title         string             `json:"title"`
	Description   string             `json:"description,omitempty"`
	Tags          []string           `json:"tags,omitempty"`
	RelatedGuides []string           `json:"related_guides,omitempty" jsonschema:"guides the quiz covers"`
	Questions     []quiz.QuizItemDTO `json:"questions" jsonschema:"every question. They don't need a guide_id or segment."`
}

type readQuizOutput struct {
	ID       string      `json:"id"`
	Folder   string      `json:"folder,omitempty"`
	Content  quizContent `json:"content"`
	Revision string      `json:"revision"`
}

func (s *server) readQuiz(in quizInput) (readQuizOutput, error) {
	_, q, err := s.findQuiz(in.Graph, in.Quiz)
	if err != nil {
		return readQuizOutput{}, err
	}
	return readQuizOutput{
		ID: q.ID, Folder: q.FolderPath, Revision: q.Revision,
		Content: quizContent{Title: q.Title, Description: q.Description, Tags: q.Tags, RelatedGuides: q.RelatedGuides, Questions: q.Items},
	}, nil
}

func (s *server) findQuiz(graphName string, id string) (dir string, q *quizzes.StandaloneQuizDetailDTO, err error) {
	if dir, err = s.graphDir(graphName, "quizzes"); err != nil {
		return "", nil, err
	}
	if q, err = quizzes.Get(dir, id); err != nil {
		return "", nil, err
	}
	if err := library.CheckInside(dir, q.FilePath); err != nil {
		return "", nil, fmt.Errorf("%w the graph", err)
	}
	return dir, q, nil
}

type saveQuizInput struct {
	Graph    string      `json:"graph" jsonschema:"a graph from list_graphs"`
	Quiz     string      `json:"quiz" jsonschema:"the quiz ID, such as limits-drill. It can't be changed later, because progress is saved under it."`
	Folder   string      `json:"folder,omitempty" jsonschema:"for a new quiz, an optional folder inside quizzes"`
	Content  quizContent `json:"content"`
	Revision string      `json:"revision,omitempty" jsonschema:"to edit a quiz, the revision from read_quiz. Leave it out to create one."`
}

func (s *server) saveQuiz(in saveQuizInput) (savedFileOutput, error) {
	var dir string
	var err error
	if in.Revision == "" {
		dir, err = s.graphDir(in.Graph, filepath.Join("quizzes", in.Folder, in.Quiz+".yaml"))
	} else {
		dir, _, err = s.findQuiz(in.Graph, in.Quiz)
	}
	if err != nil {
		return savedFileOutput{}, err
	}
	saved, warnings, err := workspace.SaveQuiz(dir, in.Folder, quizzes.QuizInputDTO{
		ID: in.Quiz, Title: in.Content.Title, Description: in.Content.Description, Tags: in.Content.Tags,
		RelatedGuides: in.Content.RelatedGuides, Items: in.Content.Questions, BaseRevision: in.Revision,
	})
	if err != nil {
		return savedFileOutput{}, err
	}
	return savedFileOutput{saved.ID, saved.Revision, append([]string{}, warnings...)}, nil
}

type curriculumInput struct {
	Graph      string `json:"graph" jsonschema:"a graph from list_graphs"`
	Curriculum string `json:"curriculum" jsonschema:"a curriculum ID from read_graph"`
}

type readCurriculumOutput struct {
	Content  curriculum.CurriculumInputDTO `json:"content"`
	Revision string                        `json:"revision"`
}

func (s *server) readCurriculum(in curriculumInput) (readCurriculumOutput, error) {
	_, input, err := s.findCurriculum(in.Graph, in.Curriculum)
	if err != nil {
		return readCurriculumOutput{}, err
	}
	out := readCurriculumOutput{Content: *input, Revision: input.BaseRevision}
	out.Content.BaseRevision = "" // the tool passes it on its own
	return out, nil
}

func (s *server) findCurriculum(graphName string, id string) (dir string, input *curriculum.CurriculumInputDTO, err error) {
	if dir, err = s.graphDir(graphName, "curriculums"); err != nil {
		return "", nil, err
	}
	detail, err := curriculum.Get(dir, id)
	if err != nil {
		return "", nil, err
	}
	if err := library.CheckInside(dir, detail.FilePath); err != nil {
		return "", nil, fmt.Errorf("%w the graph", err)
	}
	input, err = curriculum.GetInput(dir, id)
	return dir, input, err
}

type saveCurriculumInput struct {
	Graph    string                        `json:"graph" jsonschema:"a graph from list_graphs"`
	Folder   string                        `json:"folder,omitempty" jsonschema:"for a new curriculum, an optional folder inside curriculums"`
	Content  curriculum.CurriculumInputDTO `json:"content" jsonschema:"the fields are in the curriculums topic of get_authoring_instructions. Write each guide and quiz as an object with an id."`
	Revision string                        `json:"revision,omitempty" jsonschema:"to edit a curriculum, the revision from read_curriculum. Leave it out to create one."`
}

func (s *server) saveCurriculum(in saveCurriculumInput) (savedFileOutput, error) {
	var dir string
	var err error
	if in.Revision == "" {
		dir, err = s.graphDir(in.Graph, filepath.Join("curriculums", in.Folder, in.Content.ID+".yaml"))
	} else {
		dir, _, err = s.findCurriculum(in.Graph, in.Content.ID)
	}
	if err != nil {
		return savedFileOutput{}, err
	}
	in.Content.BaseRevision = in.Revision
	saved, warnings, err := workspace.SaveCurriculum(dir, in.Folder, in.Content)
	if err != nil {
		return savedFileOutput{}, err
	}
	return savedFileOutput{saved.ID, saved.Revision, append([]string{}, warnings...)}, nil
}

// --- Renaming and deleting ---

type changeInput struct {
	Graph   string   `json:"graph" jsonschema:"a graph from list_graphs"`
	Action  string   `json:"action" jsonschema:"rename or delete"`
	Kind    string   `json:"kind" jsonschema:"guide, question, quiz or curriculum. A question can only be deleted."`
	Names   []string `json:"names" jsonschema:"the names or IDs to delete, or the one to rename"`
	NewName string   `json:"new_name,omitempty" jsonschema:"for a rename"`
}

func (in changeInput) change() workspace.Change {
	return workspace.Change{Action: in.Action, Kind: in.Kind, Names: in.Names, NewName: in.NewName}
}

type changeOutput struct {
	Files       []string `json:"files" jsonschema:"every file that is renamed, changed or deleted"`
	Effects     []string `json:"effects" jsonschema:"what happens to links, questions, saved progress and the reader's notes, and what is left to edit"`
	NewProblems []string `json:"new_problems" jsonschema:"problems that check_graph will report because of this"`
	Token       string   `json:"token,omitempty" jsonschema:"pass this to confirm_change with the same change"`
}

func (s *server) previewChange(in changeInput) (changeOutput, error) {
	dir, err := s.graphDir(in.Graph)
	if err != nil {
		return changeOutput{}, err
	}
	preview, err := workspace.PreviewChange(dir, in.change())
	if err != nil {
		return changeOutput{}, err
	}
	return changeOutput(*preview), nil
}

type confirmChangeInput struct {
	changeInput
	Token string `json:"token" jsonschema:"from preview_change"`
}

func (s *server) confirmChange(in confirmChangeInput) (changeOutput, error) {
	dir, err := s.graphDir(in.Graph)
	if err != nil {
		return changeOutput{}, err
	}
	done, err := workspace.ApplyChange(dir, in.change(), in.Token)
	if errors.Is(err, workspace.ErrOutdatedPreview) {
		return changeOutput{}, fmt.Errorf("%w. Call preview_change again, and ask the user again if it says anything they have not agreed to", err)
	} else if err != nil {
		return changeOutput{}, err
	}
	out := changeOutput(*done)
	out.Token = "" // it has been used
	return out, nil
}

// --- Checking ---

type checkGraphOutput struct {
	Errors   []string `json:"errors" jsonschema:"problems to fix"`
	Warnings []string `json:"warnings" jsonschema:"possible problems to look at"`
}

func (s *server) checkGraph(in graphInput) (checkGraphOutput, error) {
	dir, err := s.graphDir(in.Graph)
	if err != nil {
		return checkGraphOutput{}, err
	}
	res, err := workspace.Check(dir)
	if err != nil {
		return checkGraphOutput{}, err
	}
	out := checkGraphOutput{Errors: []string{}, Warnings: []string{}}
	for _, issue := range res.Issues {
		if issue.Severity == "error" {
			out.Errors = append(out.Errors, issue.Message)
		} else {
			out.Warnings = append(out.Warnings, issue.Message)
		}
	}
	return out, nil
}

// Package mcpserver lets an AI client such as Claude work with a library of graphs through the Model Context Protocol.
package mcpserver

import (
	"context"
	"embed"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/Carter907/quest/apps/local/internal/library"
	"github.com/Carter907/quest/packages/qst-core/curriculum"
	"github.com/Carter907/quest/packages/qst-core/graph"
	"github.com/Carter907/quest/packages/qst-core/notes"
	"github.com/Carter907/quest/packages/qst-core/plans"
	"github.com/Carter907/quest/packages/qst-core/quiz"
	"github.com/Carter907/quest/packages/qst-core/quizzes"

	"github.com/google/jsonschema-go/jsonschema"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

//go:embed instructions/*.md
var instructionFiles embed.FS

// maxGuides keeps one read_guides result small enough for clients that limit the size of a tool result.
const maxGuides = 5

const serverInstructions = `Quest graphs are folders of short Markdown guides joined by prerequisites and sub-guides, with optional practice questions, quizzes and curriculums.

- Before you plan or write any part of a graph, call get_authoring_instructions.
- Before you change a graph, call read_graph. Its own style guide wins wherever it differs from a shared teaching style.
- A learner is who is studying, and a teaching style is how to teach. If the user hasn't said which to use, list them and ask.
- Learner details are private. Never write them into a graph, including its plans and curriculums.
- New guides need a plan the user has approved. Save the plan, show it to the user, and call approve_plan only after they clearly say yes.
- To edit something, pass the revision from when you read it. If it has changed since, read it again and redo your edit on the new version.
- When you finish writing, call check_graph and fix what it reports.
- To rename or delete something, call preview_change, show the user everything it lists, and call confirm_change only after they clearly say yes.
- Don't edit a graph's files in any other way.
- These tools only change files on this computer. Leave committing, pushing and publishing to the user, unless they ask you for it.`

type server struct {
	library     *library.Library
	learnersDir string
}

// New returns a server for one library. Learners are kept in learnersDir, which is private to the user.
func New(lib *library.Library, learnersDir string, version string) *mcp.Server {
	s := &server{library: lib, learnersDir: learnersDir}
	m := mcp.NewServer(
		&mcp.Implementation{Name: "quest", Title: "Quest", Version: version},
		&mcp.ServerOptions{Instructions: serverInstructions},
	)
	addReadTool(m, "list_graphs", "List graphs", "List every graph in the library with its title, subjects and size.", s.listGraphs)
	addReadTool(m, "read_graph", "Read a graph's outline",
		"Get a graph's settings, subjects, sources, style guide, plans, tours, quizzes and curriculums, and how its guides are linked. Use read_guides for the text of guides.", s.readGraph)
	addReadTool(m, "read_guides", "Read guides",
		fmt.Sprintf("Get the full text of up to %d guides from one graph.", maxGuides), s.readGuides)
	addReadTool(m, "read_plan", "Read a plan", "Get the full text of one of a graph's plans, and which of its guides the user has approved.", s.readPlan)
	addWriteTool(m, "save_plan", "Save a plan",
		"Create a plan for a graph, or edit one by passing its revision. Guides that were approved stay approved while the plan lists them, and new ones need approval. Plans are part of the graph, so leave out anything about a learner.", s.savePlan)
	addWriteTool(m, "approve_plan", "Record the user's approval",
		"Record that the user approved the guides in a plan. Call this only after you have shown them this version and they have clearly said yes in chat. Never decide it for them, and never take silence or a different request as approval.", s.approvePlan)
	s.addWritingTools(m)
	addReadTool(m, "list_learners", "List learners", "List the people who study with these graphs. Learners are private to the user.", s.listLearners)
	addReadTool(m, "read_learner", "Read a learner",
		"Get a learner's background, goals, time and preferences. Use these to plan, but never copy them into a graph.", s.readLearner)
	addReadTool(m, "list_teaching_styles", "List teaching styles", "List the teaching styles shared by the graphs in the library.", s.listStyles)
	addReadTool(m, "read_teaching_style", "Read a teaching style", "Get a shared teaching style: tone, guide structure and question mix.", s.readStyle)
	addWriteTool(m, "save_learner", "Save a learner",
		"Create a learner, or edit one by passing its revision. Save only what the user told you or agreed to, and only what matters for teaching them.", s.saveLearner)
	addWriteTool(m, "save_teaching_style", "Save a teaching style",
		"Create a shared teaching style, or edit one by passing its revision. Every graph in the library can use it, so leave out rules for one graph and anything about a learner.", s.saveStyle)
	addReadTool(m, "get_authoring_instructions", "Get authoring instructions",
		"Get the rules for building graphs. Read the graphs topic before planning or writing guides, and the others before adding that kind of material.", s.instructions)
	return m
}

func addReadTool[In, Out any](m *mcp.Server, name string, title string, description string, run func(In) (Out, error)) {
	addTool(m, name, title, description, mcp.ToolAnnotations{ReadOnlyHint: true}, run)
}

func addWriteTool[In, Out any](m *mcp.Server, name string, title string, description string, run func(In) (Out, error)) {
	addTool(m, name, title, description, writeHints(), run)
}

func writeHints() mcp.ToolAnnotations {
	destructive := true // an edit replaces the old content
	return mcp.ToolAnnotations{DestructiveHint: &destructive}
}

func addTool[In, Out any](m *mcp.Server, name string, title string, description string, hints mcp.ToolAnnotations, run func(In) (Out, error)) {
	addToolWithSchema(m, name, title, description, hints, nil, run)
}

// addToolWithSchema adds a tool. A nil schema means the one that In describes.
func addToolWithSchema[In, Out any](m *mcp.Server, name string, title string, description string, hints mcp.ToolAnnotations, schema *jsonschema.Schema, run func(In) (Out, error)) {
	openWorld := false
	hints.OpenWorldHint = &openWorld
	tool := &mcp.Tool{Name: name, Title: title, Description: description, Annotations: &hints}
	if schema != nil {
		tool.InputSchema = schema
	}
	mcp.AddTool(m, tool, func(_ context.Context, _ *mcp.CallToolRequest, in In) (*mcp.CallToolResult, Out, error) {
		out, err := run(in)
		return nil, out, err
	})
}

type noInput struct{}

// --- Graphs ---

type graphSummary struct {
	Graph       string   `json:"graph" jsonschema:"the folder, such as calculus or Maps/PostGIS, which other tools take as their graph input"`
	Title       string   `json:"title,omitempty"`
	Description string   `json:"description,omitempty"`
	Subjects    []string `json:"subjects,omitempty" jsonschema:"the broad fields the graph belongs to, main one first"`
	GuideCount  int      `json:"guide_count"`
	Problem     string   `json:"problem,omitempty" jsonschema:"why the graph can't be opened"`
}

type listGraphsOutput struct {
	Graphs []graphSummary `json:"graphs"`
}

func (s *server) listGraphs(noInput) (listGraphsOutput, error) {
	names, err := s.library.GraphNames()
	if err != nil {
		return listGraphsOutput{}, err
	}
	out := listGraphsOutput{Graphs: make([]graphSummary, 0, len(names))}
	for _, name := range names {
		summary := graphSummary{Graph: name}
		if dir, err := s.library.GraphDir(name); err != nil {
			summary.Problem = err.Error()
		} else if g, err := graph.Load(dir); err != nil {
			summary.Problem = err.Error()
		} else {
			summary.Title, summary.Description, summary.Subjects, summary.GuideCount = g.Title, g.Description, g.Subjects, len(g.Guides)
		}
		out.Graphs = append(out.Graphs, summary)
	}
	return out, nil
}

type graphInput struct {
	Graph string `json:"graph" jsonschema:"a graph from list_graphs"`
}

type guideOutline struct {
	ID            string              `json:"id"`
	Scope         string              `json:"scope"`
	Folder        string              `json:"folder,omitempty"`
	Prerequisites []string            `json:"prerequisites,omitempty"`
	SubGuides     []graph.SubGuideDTO `json:"sub_guides,omitempty" jsonschema:"guides this one is built from, with the part of its text that covers each"`
	Tags          []string            `json:"tags,omitempty" jsonschema:"the topics it is about"`
	QuestionCount int                 `json:"question_count,omitempty"`
	ParseError    string              `json:"parse_error,omitempty"`
}

type studyFile struct {
	ID          string `json:"id"`
	Title       string `json:"title"`
	Description string `json:"description,omitempty"`
}

type readGraphOutput struct {
	Title            string            `json:"title"`
	Description      string            `json:"description,omitempty"`
	Subjects         []string          `json:"subjects,omitempty" jsonschema:"the broad fields the graph belongs to, main one first"`
	Scopes           []string          `json:"scopes" jsonschema:"smallest to largest"`
	RelaxedSubguides bool              `json:"relaxed_subguides"`
	RequireSubguides bool              `json:"require_subguides"`
	StrictCoverage   bool              `json:"strict_coverage"`
	Authors          []string          `json:"authors,omitempty"`
	License          string            `json:"license,omitempty"`
	Sources          []graph.SourceDTO `json:"sources,omitempty" jsonschema:"the works the graph is based on. Work from these when you write guides."`
	ManifestRevision string            `json:"manifest_revision" jsonschema:"identifies this version of the settings and tours"`
	StyleGuide       string            `json:"style_guide,omitempty" jsonschema:"the graph's own rules, which win over a shared teaching style"`
	Guides           []guideOutline    `json:"guides"`
	Plans            []plans.Summary   `json:"plans"`
	Tours            []graph.TourDTO   `json:"tours"`
	Quizzes          []studyFile       `json:"quizzes"`
	Curriculums      []studyFile       `json:"curriculums"`
	Problems         []string          `json:"problems,omitempty" jsonschema:"parts of the graph that couldn't be read"`
}

func (s *server) readGraph(in graphInput) (readGraphOutput, error) {
	dir, err := s.library.GraphDir(in.Graph)
	if err != nil {
		return readGraphOutput{}, err
	}
	loaded, err := graph.LoadFull(dir)
	if err != nil {
		return readGraphOutput{}, err
	}
	g := loaded.Graph
	out := readGraphOutput{
		Title: g.Title, Description: g.Description, Subjects: g.Subjects, Scopes: g.Scopes,
		RelaxedSubguides: g.RelaxedSubguides, RequireSubguides: g.RequireSubguides, StrictCoverage: g.StrictCoverage,
		Authors: g.Authors, License: g.License, Sources: g.Sources, ManifestRevision: g.ManifestRevision,
		Guides: make([]guideOutline, 0, len(g.Guides)), Tours: g.Tours,
		Plans: []plans.Summary{}, Quizzes: []studyFile{}, Curriculums: []studyFile{},
	}
	questionCounts := make(map[string]int)
	if items, err := quiz.GetItems(dir, ""); err != nil {
		out.Problems = append(out.Problems, err.Error())
	} else {
		for _, item := range items {
			questionCounts[item.GuideID]++
		}
	}
	for _, guide := range g.Guides {
		out.Guides = append(out.Guides, guideOutline{
			QuestionCount: questionCounts[guide.ID],
			ID:            guide.ID, Scope: guide.Scope, Folder: guide.FolderPath,
			Prerequisites: guide.Prerequisites, SubGuides: guide.SubGuides, Tags: loaded.Guides[guide.ID].Tags, ParseError: guide.ParseError,
		})
	}

	// A broken file shouldn't hide the rest of the graph.
	styleGuide := filepath.Join(dir, ".plans", "style-guide.md")
	if err := library.CheckInside(dir, styleGuide); err != nil {
		out.Problems = append(out.Problems, fmt.Sprintf("style guide: %v the graph", err))
	} else if data, err := os.ReadFile(styleGuide); err == nil {
		out.StyleGuide = string(data)
	} else if !os.IsNotExist(err) {
		out.Problems = append(out.Problems, err.Error())
	}
	if list, err := s.listPlans(in.Graph); err != nil {
		out.Problems = append(out.Problems, err.Error())
	} else {
		out.Plans = list
	}
	if list, err := quizzes.List(dir); err != nil {
		out.Problems = append(out.Problems, err.Error())
	} else {
		for _, q := range list {
			out.Quizzes = append(out.Quizzes, studyFile{q.ID, q.Title, q.Description})
		}
	}
	if list, err := curriculum.List(dir); err != nil {
		out.Problems = append(out.Problems, err.Error())
	} else {
		for _, c := range list {
			out.Curriculums = append(out.Curriculums, studyFile{c.ID, c.Title, c.Description})
		}
	}
	return out, nil
}

type readGuidesInput struct {
	Graph  string   `json:"graph" jsonschema:"a graph from list_graphs"`
	Guides []string `json:"guides" jsonschema:"guide IDs from read_graph"`
}

type guideText struct {
	guideOutline
	Body     string `json:"body" jsonschema:"Markdown. Line 1 is the first line after the frontmatter."`
	Revision string `json:"revision" jsonschema:"identifies this version of the guide"`
}

type readGuidesOutput struct {
	Guides []guideText `json:"guides"`
}

func (s *server) readGuides(in readGuidesInput) (readGuidesOutput, error) {
	if len(in.Guides) == 0 || len(in.Guides) > maxGuides {
		return readGuidesOutput{}, fmt.Errorf("ask for 1 to %d guides at a time, not %d", maxGuides, len(in.Guides))
	}
	dir, err := s.library.GraphDir(in.Graph)
	if err != nil {
		return readGuidesOutput{}, err
	}
	g, err := graph.LoadFull(dir)
	if err != nil {
		return readGuidesOutput{}, err
	}
	out := readGuidesOutput{Guides: make([]guideText, 0, len(in.Guides))}
	var missing []string
	for _, id := range in.Guides {
		guide, ok := g.Guides[id]
		if !ok {
			missing = append(missing, fmt.Sprintf("%q", id))
			continue
		}
		if err := library.CheckInside(dir, guide.Path); err != nil {
			return readGuidesOutput{}, fmt.Errorf("guide %q: %w the graph", id, err)
		}
		out.Guides = append(out.Guides, guideText{
			guideOutline: guideOutline{
				ID: guide.ID, Scope: guide.Scope, Folder: guide.FolderPath,
				Prerequisites: guide.Prerequisites, SubGuides: guide.SubGuides, Tags: guide.Tags, ParseError: guide.ParseError,
			},
			Body: guide.Body, Revision: guide.Revision,
		})
	}
	if len(missing) > 0 {
		return readGuidesOutput{}, fmt.Errorf("not in graph %q: %s", in.Graph, strings.Join(missing, ", "))
	}
	return out, nil
}

// --- Plans ---

func (s *server) listPlans(graphName string) ([]plans.Summary, error) {
	dir, err := s.library.PlansDir(graphName)
	if err != nil {
		return nil, err
	}
	return plans.List(dir)
}

type planInput struct {
	Graph string `json:"graph" jsonschema:"a graph from list_graphs"`
	Plan  string `json:"plan" jsonschema:"a plan from read_graph"`
}

func (s *server) readPlan(in planInput) (*plans.Plan, error) {
	dir, err := s.library.PlansDir(in.Graph)
	if err != nil {
		return nil, err
	}
	return plans.Read(dir, in.Plan)
}

type savePlanInput struct {
	Graph       string   `json:"graph" jsonschema:"a graph from list_graphs"`
	Plan        string   `json:"plan" jsonschema:"a short name such as course-plan, which becomes the file name. It can't be changed later."`
	Description string   `json:"description" jsonschema:"one line that says what the plan is for"`
	Style       string   `json:"style,omitempty" jsonschema:"the shared teaching style to follow, from list_teaching_styles. Leaving it out of an edit removes it."`
	Guides      []string `json:"guides" jsonschema:"the exact name of every new guide in the plan, including finished ones. Leaving one out of an edit removes its approval."`
	Text        string   `json:"text" jsonschema:"the whole plan in Markdown: goal, decisions, a table of guides with their scope and links, and progress. An edit replaces all of it."`
	Revision    string   `json:"revision,omitempty" jsonschema:"to edit a plan, the revision from read_plan. Leave it out to create one."`
}

type savedPlanOutput struct {
	Name          string   `json:"name"`
	Revision      string   `json:"revision" jsonschema:"pass this to edit or approve this version"`
	Approved      []string `json:"approved_guides"`
	NeedsApproval []string `json:"needs_approval" jsonschema:"guides that can't be created until the user approves them"`
}

func savedPlan(plan *plans.Plan, err error) (savedPlanOutput, error) {
	if err != nil {
		return savedPlanOutput{}, err
	}
	return savedPlanOutput{plan.Name, plan.Revision, plan.Approved, append([]string{}, plan.NeedsApproval...)}, nil
}

func (s *server) savePlan(in savePlanInput) (savedPlanOutput, error) {
	dir, err := s.library.PlansDir(in.Graph)
	if err != nil {
		return savedPlanOutput{}, err
	}
	if in.Style != "" {
		if _, err := s.readStyle(styleInput{in.Style}); err != nil {
			return savedPlanOutput{}, err
		}
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return savedPlanOutput{}, err
	}
	return savedPlan(plans.Save(dir, plans.Input{
		Name: in.Plan, Description: in.Description, Style: in.Style, Guides: in.Guides, Text: in.Text, BaseRevision: in.Revision,
	}))
}

type approvePlanInput struct {
	Graph    string `json:"graph" jsonschema:"a graph from list_graphs"`
	Plan     string `json:"plan" jsonschema:"a plan from read_graph"`
	Revision string `json:"revision" jsonschema:"the revision of the version the user saw and approved"`
}

func (s *server) approvePlan(in approvePlanInput) (savedPlanOutput, error) {
	dir, err := s.library.PlansDir(in.Graph)
	if err != nil {
		return savedPlanOutput{}, err
	}
	return savedPlan(plans.Approve(dir, in.Plan, in.Revision))
}

// --- Learners and teaching styles ---

type listLearnersOutput struct {
	Learners []notes.Summary `json:"learners"`
}

func (s *server) listLearners(noInput) (listLearnersOutput, error) {
	list, err := notes.List(s.learnersDir)
	return listLearnersOutput{list}, err
}

type learnerInput struct {
	Learner string `json:"learner" jsonschema:"a name from list_learners"`
}

func (s *server) readLearner(in learnerInput) (*notes.Note, error) {
	return notes.Read(s.learnersDir, "learner", in.Learner)
}

type listStylesOutput struct {
	Styles []notes.Summary `json:"styles"`
}

func (s *server) listStyles(noInput) (listStylesOutput, error) {
	dir, err := s.library.StylesDir()
	if err != nil {
		return listStylesOutput{}, err
	}
	list, err := notes.List(dir)
	return listStylesOutput{list}, err
}

type styleInput struct {
	Style string `json:"style" jsonschema:"a name from list_teaching_styles"`
}

func (s *server) readStyle(in styleInput) (*notes.Note, error) {
	dir, err := s.library.StylesDir()
	if err != nil {
		return nil, err
	}
	return notes.Read(dir, "teaching style", in.Style)
}

type savedOutput struct {
	Name     string `json:"name"`
	Revision string `json:"revision" jsonschema:"pass this to edit it again"`
}

type saveLearnerInput struct {
	Learner     string `json:"learner" jsonschema:"a short name, which becomes the file name. It can't be changed later."`
	Description string `json:"description" jsonschema:"one line that tells this learner apart in a list"`
	Text        string `json:"text" jsonschema:"the whole profile in Markdown, with ## headings for Background, Goals, Time and Preferences. An edit replaces all of it."`
	Revision    string `json:"revision,omitempty" jsonschema:"to edit a learner, the revision from read_learner. Leave it out to create one."`
}

func (s *server) saveLearner(in saveLearnerInput) (savedOutput, error) {
	// Only this user can open the folder.
	if err := os.MkdirAll(s.learnersDir, 0o700); err != nil {
		return savedOutput{}, err
	}
	return saveNote(s.learnersDir, "learner", notes.Input{
		Name: in.Learner, Description: in.Description, Text: in.Text, BaseRevision: in.Revision,
	})
}

type saveStyleInput struct {
	Style       string `json:"style" jsonschema:"a short name, which becomes the file name. It can't be changed later."`
	Description string `json:"description" jsonschema:"one line that tells this style apart in a list"`
	Text        string `json:"text" jsonschema:"the whole style in Markdown, with ## headings for Tone, Guide structure and Question mix. An edit replaces all of it."`
	Revision    string `json:"revision,omitempty" jsonschema:"to edit a style, the revision from read_teaching_style. Leave it out to create one."`
}

func (s *server) saveStyle(in saveStyleInput) (savedOutput, error) {
	dir, err := s.library.StylesDir()
	if err != nil {
		return savedOutput{}, err
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return savedOutput{}, err
	}
	return saveNote(dir, "teaching style", notes.Input{
		Name: in.Style, Description: in.Description, Text: in.Text, BaseRevision: in.Revision,
	})
}

func saveNote(dir string, kind string, input notes.Input) (savedOutput, error) {
	note, err := notes.Save(dir, kind, input)
	if err != nil {
		return savedOutput{}, err
	}
	return savedOutput{note.Name, note.Revision}, nil
}

// --- Authoring instructions ---

var topics = []string{"graphs", "practice", "curriculums"}

type instructionsInput struct {
	Topic string `json:"topic,omitempty" jsonschema:"graphs (the default: planning, guides, links and tours), practice (questions and quizzes) or curriculums"`
}

type instructionsOutput struct {
	Topic string `json:"topic"`
	Text  string `json:"text" jsonschema:"Markdown"`
}

func (s *server) instructions(in instructionsInput) (instructionsOutput, error) {
	topic := in.Topic
	if topic == "" {
		topic = topics[0]
	}
	if !slices.Contains(topics, topic) {
		return instructionsOutput{}, fmt.Errorf("unknown topic %q: use %s", topic, strings.Join(topics, ", "))
	}
	data, err := instructionFiles.ReadFile("instructions/" + topic + ".md")
	return instructionsOutput{topic, string(data)}, err
}

package webserver

import (
	"crypto/sha256"
	"errors"
	"fmt"
	"io/fs"
	"net/http"
	"strings"
	"time"

	"github.com/Carter907/quest/apps/local/internal/library"
	"github.com/Carter907/quest/packages/qst-core/curriculum"
	"github.com/Carter907/quest/packages/qst-core/graph"
	"github.com/Carter907/quest/packages/qst-core/practice"
	"github.com/Carter907/quest/packages/qst-core/quiz"
	"github.com/Carter907/quest/packages/qst-core/quizzes"
)

// openLibrary answers requests about one library's graphs and teaching styles. Another one replaces it when the user opens another folder, so
// a request that has started always finishes in the library it was meant for.
type openLibrary struct {
	library *library.Library
	opened  *library.Opened
	// viewer shows the graph in the websites that users download.
	viewer fs.FS
	// id is part of the address of every graph. It keeps a page that is still open from an earlier library away from a
	// graph with the same name in this one.
	id  string
	api http.Handler
	// closed is closed when another library replaces this one.
	closed chan struct{}
}

// libraryID depends only on the folder, so a page works again once its library is open again.
func libraryID(root string) string {
	hash := sha256.Sum256([]byte(root))
	return fmt.Sprintf("%x", hash[:8])
}

func newOpenLibrary(lib *library.Library, opened *library.Opened, viewer fs.FS) *openLibrary {
	l := &openLibrary{library: lib, opened: opened, viewer: viewer, id: libraryID(lib.Root()), closed: make(chan struct{})}
	api := http.NewServeMux()
	api.HandleFunc("GET /graphs", l.getGraphs)
	api.HandleFunc("POST /graphs", l.createGraph)
	api.HandleFunc("GET /graphs/{graph}", serveGraph(l, loadGraph))
	api.HandleFunc("POST /graphs/{graph}/opened", l.markOpened)
	api.HandleFunc("GET /graphs/{graph}/guides/{guide}", serveGraph(l, loadGuide))
	api.HandleFunc("GET /graphs/{graph}/questions", serveGraph(l, loadQuestions))
	api.HandleFunc("GET /graphs/{graph}/quizzes/{quiz}", serveGraph(l, loadQuiz))
	api.HandleFunc("GET /graphs/{graph}/curriculums/{curriculum}", serveGraph(l, loadCurriculum))
	api.HandleFunc("GET /graphs/{graph}/images/{path...}", l.getImage)
	api.HandleFunc("GET /graphs/{graph}/materials/{path...}", l.getMaterial)
	api.HandleFunc("GET /graphs/{graph}/changes", l.watchGraph)
	api.HandleFunc("GET /graphs/{graph}/progress", serveGraph(l, loadProgress))
	api.HandleFunc("POST /graphs/{graph}/progress/practice", saveProgress(l, savePracticeAttempt))
	api.HandleFunc("POST /graphs/{graph}/progress/quizzes", saveProgress(l, saveQuizAttempt))
	api.HandleFunc("POST /graphs/{graph}/progress/curriculums", saveProgress(l, saveCurriculumCheck))
	api.HandleFunc("GET /graphs/{graph}/journal", serveGraph(l, loadJournal))
	api.HandleFunc("POST /graphs/{graph}/journal", editGraph(l, createJournalEntry))
	api.HandleFunc("PUT /graphs/{graph}/journal/{entry}", editGraph(l, saveJournalEntry))
	api.HandleFunc("POST /graphs/{graph}/journal/{entry}/delete", editGraph(l, deleteJournalEntry))
	api.HandleFunc("GET /graphs/{graph}/manifest", serveGraph(l, loadManifest))
	api.HandleFunc("GET /graphs/{graph}/problems", serveGraph(l, loadProblems))
	api.HandleFunc("GET /graphs/{graph}/share", serveGraph(l, loadShare))
	api.HandleFunc("POST /graphs/{graph}/share", l.downloadSite)
	api.HandleFunc("GET /graphs/{graph}/stats", serveGraph(l, loadStats))
	api.HandleFunc("GET /graphs/{graph}/folders", serveGraph(l, loadFolders))
	api.HandleFunc("GET /graphs/{graph}/quizzes", serveGraph(l, loadQuizList))
	api.HandleFunc("GET /graphs/{graph}/curriculums", serveGraph(l, loadCurriculumList))
	api.HandleFunc("GET /graphs/{graph}/guides/{guide}/learning-path", serveGraph(l, loadLearningPath))
	api.HandleFunc("GET /graphs/{graph}/guides/{guide}/rename", serveGraph(l, previewGuideRename))
	api.HandleFunc("GET /graphs/{graph}/guides/{guide}/delete", serveGraph(l, previewGuideDelete))
	api.HandleFunc("PUT /graphs/{graph}/manifest", editGraph(l, saveSettings))
	api.HandleFunc("POST /graphs/{graph}/guides", editGraph(l, createGuide))
	api.HandleFunc("PUT /graphs/{graph}/guides/{guide}", editGraph(l, saveGuide))
	api.HandleFunc("POST /graphs/{graph}/guides/{guide}/move", editGraph(l, moveGuide))
	api.HandleFunc("POST /graphs/{graph}/guides/{guide}/rename", editGraph(l, renameGuide))
	api.HandleFunc("POST /graphs/{graph}/guides/{guide}/delete", editGraph(l, deleteGuide))
	api.HandleFunc("POST /graphs/{graph}/questions", editGraph(l, createQuestion))
	api.HandleFunc("PUT /graphs/{graph}/questions/{question}", editGraph(l, saveQuestion))
	api.HandleFunc("POST /graphs/{graph}/questions/{question}/delete", editGraph(l, deleteQuestion))
	api.HandleFunc("POST /graphs/{graph}/curriculums", editGraph(l, createCurriculum))
	api.HandleFunc("PUT /graphs/{graph}/curriculums/{curriculum}", editGraph(l, saveCurriculum))
	api.HandleFunc("POST /graphs/{graph}/curriculums/{curriculum}/move", editGraph(l, moveCurriculum))
	api.HandleFunc("POST /graphs/{graph}/curriculums/{curriculum}/rename", editGraph(l, renameCurriculum))
	api.HandleFunc("POST /graphs/{graph}/curriculums/{curriculum}/duplicate", editGraph(l, duplicateCurriculum))
	api.HandleFunc("POST /graphs/{graph}/curriculums/{curriculum}/delete", editGraph(l, deleteCurriculum))
	api.HandleFunc("POST /graphs/{graph}/curriculums/{curriculum}/reset", editGraph(l, resetCurriculum))
	noteFolder{"teaching style", 0o755, lib.StylesDir}.addRoutes(api, "/styles")
	api.HandleFunc("GET /styles/{note}/uses", l.getStyleUses)
	api.HandleFunc("/", func(w http.ResponseWriter, _ *http.Request) {
		writeError(w, http.StatusNotFound, "not found")
	})
	l.api = api
	return l
}

// serveLibrary passes a request on to the open library, or refuses it if the page belongs to another one.
func (s *server) serveLibrary(w http.ResponseWriter, r *http.Request) {
	current := s.current.Load()
	if r.PathValue("library") != current.id {
		writeError(w, http.StatusGone, "This page's library is no longer open. To carry on here, open its folder again in another tab.")
		return
	}
	http.StripPrefix("/api/libraries/"+current.id, current.api).ServeHTTP(w, r)
}

// These match apps/local/frontend/src/api.ts.
type libraryDTO struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Path string `json:"path"`
	// IsGraph is true if the library is a single graph, which can't hold others.
	IsGraph bool `json:"is_graph"`
}

type graphSummaryDTO struct {
	// Name is the graph's folder, such as "calculus" or "Maps/PostGIS".
	Name string `json:"name"`
	// Folder is the library folder that holds the graph, or empty if the library itself does.
	Folder      string `json:"folder"`
	Title       string `json:"title"`
	Description string `json:"description"`
	// Subjects helps the filter find the graph. The page doesn't show them.
	Subjects        []string `json:"subjects"`
	GuideCount      int      `json:"guide_count"`
	QuestionCount   int      `json:"question_count"`
	QuizCount       int      `json:"quiz_count"`
	CurriculumCount int      `json:"curriculum_count"`
	// LastUsed is when the graph was last opened or practiced, or empty.
	LastUsed string `json:"last_used"`
	// Problem is what can't be read, or empty. A graph that has one opens only in the editor, if CanEdit is true.
	Problem string `json:"problem"`
	CanEdit bool   `json:"can_edit"`
}

func (l *openLibrary) describe() libraryDTO {
	return libraryDTO{ID: l.id, Name: l.library.Name(), Path: l.library.Root(), IsGraph: l.library.IsGraph()}
}

func (s *server) getLibrary(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, s.current.Load().describe())
}

type switchLibraryRequest struct {
	Path string `json:"path"`
}

// switchLibrary opens another folder in place of the current library.
func (s *server) switchLibrary(w http.ResponseWriter, r *http.Request) {
	var in switchLibraryRequest
	if !readBody(w, r, maxEditBytes, &in) {
		return
	}
	lib, err := openFolder(in.Path)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	next := newOpenLibrary(lib, s.opened, s.viewer)
	if next.id != s.current.Load().id {
		close(s.current.Swap(next).closed)
	}
	s.remember(lib)
	writeJSON(w, http.StatusOK, next.describe())
}

func (l *openLibrary) getGraphs(w http.ResponseWriter, _ *http.Request) {
	names, err := l.library.GraphNames()
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	opened := l.opened.Dates()
	out := make([]graphSummaryDTO, 0, len(names))
	for _, name := range names {
		summary, err := l.summarize(name, opened)
		if err != nil {
			// One broken graph mustn't hide the others.
			summary = graphSummaryDTO{Name: name, Title: name, Subjects: []string{}, Problem: err.Error()}
		}
		if folder, _, nested := strings.Cut(name, "/"); nested {
			summary.Folder = folder
		}
		out = append(out, summary)
	}
	writeJSON(w, http.StatusOK, out)
}

type createGraphRequest struct {
	Folder   string                 `json:"folder"`
	Settings graph.ManifestInputDTO `json:"settings"`
}

func (l *openLibrary) createGraph(w http.ResponseWriter, r *http.Request) {
	var in createGraphRequest
	if !readBody(w, r, maxEditBytes, &in) {
		return
	}
	res, err := l.library.CreateGraph(in.Folder, in.Settings)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, res)
}

// markOpened saves when a page opened a graph. The page asks for it, because reading a graph's data can also mean that its
// files changed.
func (l *openLibrary) markOpened(w http.ResponseWriter, r *http.Request) {
	dir, err := l.library.GraphDir(r.PathValue("graph"))
	if err != nil {
		writeError(w, http.StatusNotFound, err.Error())
		return
	}
	if err := l.opened.Add(dir, time.Now()); err != nil {
		writeError(w, http.StatusInternalServerError, "can't save when the graph was opened: "+err.Error())
		return
	}
	writeJSON(w, http.StatusOK, struct{}{})
}

// lastUsed returns when a graph was last opened or practiced, or an empty string. Progress that can't be read is left
// out here, because opening the graph reports it.
func lastUsed(dir string, opened library.OpenedDates) string {
	last := opened.Of(dir)
	if practiced, err := practice.LastPracticed(dir); err == nil && practiced.After(last) {
		last = practiced
	}
	if last.IsZero() {
		return ""
	}
	return last.UTC().Format(time.RFC3339)
}

func (l *openLibrary) summarize(name string, opened library.OpenedDates) (graphSummaryDTO, error) {
	dir, err := l.library.GraphDir(name)
	if err != nil {
		return graphSummaryDTO{}, err
	}
	g, err := graph.Load(dir)
	if err != nil {
		return graphSummaryDTO{}, err
	}
	questions, questionsErr := quiz.GetItems(dir, "")
	quizList, quizzesErr := quizzes.List(dir)
	curriculums, curriculumsErr := curriculum.List(dir)
	summary := graphSummaryDTO{
		Name: name, Title: g.Title, Description: g.Description, Subjects: g.Subjects,
		GuideCount: len(g.Guides), QuestionCount: len(questions),
		QuizCount: len(quizList), CurriculumCount: len(curriculums),
		LastUsed: lastUsed(dir, opened),
		CanEdit:  true,
	}
	if err := errors.Join(questionsErr, quizzesErr, curriculumsErr); err != nil {
		summary.Problem = err.Error()
	}
	return summary, nil
}

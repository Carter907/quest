package webserver

import (
	"net/http"

	"github.com/Carter907/quest/packages/qst-core/curriculum"
	"github.com/Carter907/quest/packages/qst-core/graph"
	"github.com/Carter907/quest/packages/qst-core/quiz"
	"github.com/Carter907/quest/packages/qst-core/quizzes"
)

// These match apps/local/frontend/src/api.ts.
type libraryDTO struct {
	Name   string            `json:"name"`
	Graphs []graphSummaryDTO `json:"graphs"`
}

type graphSummaryDTO struct {
	// Name is the graph's folder.
	Name            string `json:"name"`
	Title           string `json:"title"`
	Description     string `json:"description"`
	GuideCount      int    `json:"guide_count"`
	QuestionCount   int    `json:"question_count"`
	QuizCount       int    `json:"quiz_count"`
	CurriculumCount int    `json:"curriculum_count"`
	// Problem is why the graph can't be opened, or empty.
	Problem string `json:"problem"`
}

func (s *server) getLibrary(w http.ResponseWriter, _ *http.Request) {
	names, err := s.library.GraphNames()
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	out := libraryDTO{Name: s.library.Name(), Graphs: make([]graphSummaryDTO, 0, len(names))}
	for _, name := range names {
		summary, err := s.summarize(name)
		if err != nil {
			// One broken graph mustn't hide the others.
			summary = graphSummaryDTO{Name: name, Title: name, Problem: err.Error()}
		}
		out.Graphs = append(out.Graphs, summary)
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *server) summarize(name string) (graphSummaryDTO, error) {
	dir, err := s.library.GraphDir(name)
	if err != nil {
		return graphSummaryDTO{}, err
	}
	g, err := graph.Load(dir)
	if err != nil {
		return graphSummaryDTO{}, err
	}
	questions, err := quiz.GetItems(dir, "")
	if err != nil {
		return graphSummaryDTO{}, err
	}
	quizList, err := quizzes.List(dir)
	if err != nil {
		return graphSummaryDTO{}, err
	}
	curriculums, err := curriculum.List(dir)
	if err != nil {
		return graphSummaryDTO{}, err
	}
	return graphSummaryDTO{
		Name: name, Title: g.Title, Description: g.Description,
		GuideCount: len(g.Guides), QuestionCount: len(questions),
		QuizCount: len(quizList), CurriculumCount: len(curriculums),
	}, nil
}

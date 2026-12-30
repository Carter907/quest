package webserver

import (
	"net/http"

	"github.com/Carter907/quest/packages/qst-core/curriculum"
	"github.com/Carter907/quest/packages/qst-core/graph"
	"github.com/Carter907/quest/packages/qst-core/quiz"
	"github.com/Carter907/quest/packages/qst-core/quizzes"
)

// graphDTO has the shape of BundleManifest in packages/qst-ui/src/models.ts, without the fields about publishing.
type graphDTO struct {
	Graph             graphOutlineDTO                    `json:"graph"`
	StandaloneQuizzes []quizzes.StandaloneQuizSummaryDTO `json:"standalone_quizzes"`
	Curriculums       []curriculum.CurriculumSummaryDTO  `json:"curriculums"`
	ItemCountsByGuide map[string]int                     `json:"item_counts_by_guide"`
}

type graphOutlineDTO struct {
	*graph.GraphDTO
	// License replaces the manifest's text with a name and link that are ready to show.
	License *licenseDTO `json:"license"`
	// Sources replaces the manifest's list with the ones that are safe to show.
	Sources []graph.SourceDTO `json:"sources"`
}

type licenseDTO struct {
	Name string `json:"name"`
	URL  string `json:"url,omitempty"`
}

// serveGraph answers with what load returns for the graph named in the address.
func serveGraph[T any](l *openLibrary, load func(dir string, r *http.Request) (T, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		dir, err := l.library.GraphDir(r.PathValue("graph"))
		if err != nil {
			writeError(w, http.StatusNotFound, err.Error())
			return
		}
		value, err := load(dir, r)
		if err != nil {
			// The user can fix nearly every cause, such as a missing guide or a mistake in a file, so say what it is.
			writeError(w, http.StatusNotFound, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, value)
	}
}

func loadGraph(dir string, _ *http.Request) (*graphDTO, error) {
	g, err := graph.Load(dir)
	if err != nil {
		return nil, err
	}
	out := &graphDTO{Graph: graphOutlineDTO{GraphDTO: g, Sources: graph.ShownSources(g.Sources)}, ItemCountsByGuide: map[string]int{}}
	if license := graph.ResolveLicense(g.License); license.Name != "" {
		out.Graph.License = &licenseDTO{Name: license.Name, URL: license.URL}
	}
	questions, err := quiz.GetItems(dir, "")
	if err != nil {
		return nil, err
	}
	for _, q := range questions {
		if q.GuideID != "" {
			out.ItemCountsByGuide[q.GuideID]++
		}
	}
	if out.StandaloneQuizzes, err = quizzes.List(dir); err != nil {
		return nil, err
	}
	if out.Curriculums, err = curriculum.List(dir); err != nil {
		return nil, err
	}
	return out, nil
}

func loadGuide(dir string, r *http.Request) (*graph.GuideDetailDTO, error) {
	return graph.GetGuide(dir, r.PathValue("guide"))
}

// loadQuestions returns one guide's questions, or every question if the address names no guide.
func loadQuestions(dir string, r *http.Request) ([]quiz.EditableItem, error) {
	return quiz.GetEditableItems(dir, r.URL.Query().Get("guide"))
}

func loadQuiz(dir string, r *http.Request) (*quizzes.StandaloneQuizDetailDTO, error) {
	return quizzes.Get(dir, r.PathValue("quiz"))
}

func loadCurriculum(dir string, r *http.Request) (*curriculum.CurriculumDetailDTO, error) {
	return withDataPaths(curriculum.Get(dir, r.PathValue("curriculum")))
}

// withDataPaths marks the course files that exist, because the page links to one only if it has a data path.
func withDataPaths(c *curriculum.CurriculumDetailDTO, err error) (*curriculum.CurriculumDetailDTO, error) {
	if err != nil {
		return nil, err
	}
	for i := range c.Units {
		for j := range c.Units[i].Materials {
			if m := &c.Units[i].Materials[j]; m.Exists {
				m.DataPath = m.Path
			}
		}
	}
	return c, nil
}

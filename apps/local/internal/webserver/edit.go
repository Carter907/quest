package webserver

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"path/filepath"

	"github.com/Carter907/quest/apps/local/internal/library"
	"github.com/Carter907/quest/packages/qst-core/curriculum"
	"github.com/Carter907/quest/packages/qst-core/graph"
	"github.com/Carter907/quest/packages/qst-core/journal"
	"github.com/Carter907/quest/packages/qst-core/practice"
	"github.com/Carter907/quest/packages/qst-core/quiz"
	"github.com/Carter907/quest/packages/qst-core/quizzes"
	"github.com/Carter907/quest/packages/qst-core/revision"
	"github.com/Carter907/quest/packages/qst-core/workspace"
)

// maxEditBytes leaves plenty of room for a long guide.
const maxEditBytes = 8 << 20

// editHeader holds the graph's versions before and after an edit, as in graphVersion.Files. A page uses it to tell its
// own edits from everyone else's.
const editHeader = "Quest-Edit"

var errMissing = errors.New("missing from the request")

// need returns an error if any of the values is empty. They come as pairs of name and value.
func need(pairs ...string) error {
	for i := 0; i < len(pairs); i += 2 {
		if pairs[i+1] == "" {
			return fmt.Errorf("%s: %w", pairs[i], errMissing)
		}
	}
	return nil
}

// readBody reads a request's JSON into in. If it can't, it answers the request and returns false.
func readBody(w http.ResponseWriter, r *http.Request, limit int64, in any) bool {
	body := json.NewDecoder(http.MaxBytesReader(w, r.Body, limit))
	body.DisallowUnknownFields()
	if err := body.Decode(in); err != nil {
		writeError(w, http.StatusBadRequest, "can't read the request: "+err.Error())
		return false
	}
	return true
}

// editGraph reads a request's body, makes the edit and answers with its result. The status is 409 if the edit was refused
// because the file changed after the page read it.
func editGraph[In, Out any](l *openLibrary, edit func(dir string, r *http.Request, in In) (Out, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		dir, err := l.library.GraphDir(r.PathValue("graph"))
		if err != nil {
			writeError(w, http.StatusNotFound, err.Error())
			return
		}
		var in In
		if !readBody(w, r, maxEditBytes, &in) {
			return
		}
		before := readVersion(dir)
		out, err := edit(dir, r, in)
		switch {
		case errors.Is(err, revision.ErrChanged):
			writeError(w, http.StatusConflict, err.Error())
		case errors.Is(err, journal.ErrNotFound):
			writeError(w, http.StatusNotFound, err.Error())
		case errors.Is(err, errMissing), errors.Is(err, journal.ErrInvalid):
			writeError(w, http.StatusBadRequest, err.Error())
		case err != nil:
			writeError(w, http.StatusInternalServerError, err.Error())
		default:
			w.Header().Set(editHeader, before.Files+" "+readVersion(dir).Files)
			writeJSON(w, http.StatusOK, out)
		}
	}
}

// checkFile refuses a file that is a link to somewhere outside the graph, or is reached through one.
func checkFile(dir string, path string) error {
	if err := library.CheckInside(dir, path); err != nil {
		return fmt.Errorf("%w the graph", err)
	}
	return nil
}

// --- What the editors read beyond the reader's data ---

func loadManifest(dir string, _ *http.Request) (*graph.GraphDTO, error) {
	return graph.Load(dir)
}

func loadProblems(dir string, _ *http.Request) (*graph.ValidationResultDTO, error) {
	return workspace.Check(dir)
}

// withAllProblems gives an accepted edit's result the same problems as loadProblems, because the page shows them in the
// same place. A refused edit keeps only what is wrong with it.
func withAllProblems(dir string, res *graph.GraphMutationResultDTO, err error) (*graph.GraphMutationResultDTO, error) {
	if err != nil || !res.Saved {
		return res, err
	}
	// The edit is already saved, so failing to check it must not make it look refused.
	if problems, err := workspace.Check(dir); err == nil {
		res.Validation = *problems
	}
	return res, nil
}

func loadStats(dir string, _ *http.Request) (*graph.GraphStatsDTO, error) {
	return graph.GetStats(dir)
}

func loadFolders(dir string, _ *http.Request) ([]string, error) {
	return graph.ListFolders(dir)
}

func loadQuizList(dir string, _ *http.Request) ([]quizzes.StandaloneQuizSummaryDTO, error) {
	return quizzes.List(dir)
}

func loadCurriculumList(dir string, _ *http.Request) ([]curriculum.CurriculumSummaryDTO, error) {
	return curriculum.List(dir)
}

func loadLearningPath(dir string, r *http.Request) ([]string, error) {
	return graph.GetLearningPath(dir, r.PathValue("guide"))
}

func previewGuideRename(dir string, r *http.Request) (*workspace.ImpactPreviewDTO, error) {
	return workspace.PreviewRenameGuide(dir, r.PathValue("guide"), r.URL.Query().Get("to"))
}

func previewGuideDelete(dir string, r *http.Request) (*workspace.ImpactPreviewDTO, error) {
	return workspace.PreviewDeleteGuide(dir, r.PathValue("guide"), r.URL.Query().Get("unlink") == "true")
}

// --- Graph settings ---

func saveSettings(dir string, _ *http.Request, in graph.ManifestInputDTO) (*graph.GraphMutationResultDTO, error) {
	// Without a revision, the save would replace whatever is there.
	if err := need("base_revision", in.BaseRevision); err != nil {
		return nil, err
	}
	g, err := graph.Load(dir)
	if err != nil {
		return nil, err
	}
	if err := checkFile(dir, filepath.Join(dir, g.ManifestFile)); err != nil {
		return nil, err
	}
	res, err := graph.UpdateManifest(dir, in)
	return withAllProblems(dir, res, err)
}

// --- Guides ---

// createGuide needs no approved plan, because only the user can reach it. Claude's tools do need one.
func createGuide(dir string, _ *http.Request, in graph.CreateGuideRequest) (*graph.GraphMutationResultDTO, error) {
	if err := checkFile(dir, filepath.Join(dir, filepath.FromSlash(in.FolderPath), in.ID+".md")); err != nil {
		return nil, err
	}
	res, err := graph.CreateGuide(dir, in)
	return withAllProblems(dir, res, err)
}

func saveGuide(dir string, r *http.Request, in graph.SaveGuideRequest) (*graph.GraphMutationResultDTO, error) {
	// Without a revision, the save would replace whatever is there.
	if err := need("base_revision", in.BaseRevision); err != nil {
		return nil, err
	}
	in.ID = r.PathValue("guide")
	guide, err := graph.GetGuide(dir, in.ID)
	if err != nil {
		return nil, err
	}
	if err := checkFile(dir, guide.Path); err != nil {
		return nil, err
	}
	res, err := graph.SaveGuide(dir, in)
	return withAllProblems(dir, res, err)
}

type moveRequest struct {
	Folder string `json:"folder"`
}

func moveGuide(dir string, r *http.Request, in moveRequest) (*graph.GraphMutationResultDTO, error) {
	guide := r.PathValue("guide")
	if err := checkFile(dir, filepath.Join(dir, filepath.FromSlash(in.Folder), guide+".md")); err != nil {
		return nil, err
	}
	res, err := graph.MoveGuide(dir, guide, in.Folder)
	return withAllProblems(dir, res, err)
}

type renameRequest struct {
	To string `json:"to"`
}

func renameGuide(dir string, r *http.Request, in renameRequest) (*graph.GraphMutationResultDTO, error) {
	res, err := workspace.RenameGuide(dir, r.PathValue("guide"), in.To)
	return withAllProblems(dir, res, err)
}

func deleteGuide(dir string, r *http.Request, in workspace.DeleteGuideOptions) (*graph.GraphMutationResultDTO, error) {
	res, err := workspace.DeleteGuide(dir, r.PathValue("guide"), in)
	return withAllProblems(dir, res, err)
}

// --- Questions ---

func checkQuestionsFile(dir string) error {
	return checkFile(dir, filepath.Join(dir, "items.yaml"))
}

type savedQuestionDTO struct {
	// Revision is what the next edit of the question starts from.
	Revision string `json:"revision"`
}

// createQuestion refuses an ID that is already used.
func createQuestion(dir string, _ *http.Request, in quiz.QuizItemDTO) (*savedQuestionDTO, error) {
	if err := need("id", in.ID, "guide_id", in.GuideID); err != nil {
		return nil, err
	}
	return writeQuestion(dir, quiz.ItemEdit{Item: in})
}

type saveQuestionRequest struct {
	Question     quiz.QuizItemDTO `json:"question"`
	BaseRevision string           `json:"base_revision"`
}

func saveQuestion(dir string, r *http.Request, in saveQuestionRequest) (*savedQuestionDTO, error) {
	// Without a revision, this would create a question.
	if err := need("base_revision", in.BaseRevision, "guide_id", in.Question.GuideID); err != nil {
		return nil, err
	}
	in.Question.ID = r.PathValue("question")
	return writeQuestion(dir, quiz.ItemEdit{Item: in.Question, BaseRevision: in.BaseRevision})
}

func writeQuestion(dir string, edit quiz.ItemEdit) (*savedQuestionDTO, error) {
	if err := checkQuestionsFile(dir); err != nil {
		return nil, err
	}
	revision, err := workspace.SaveQuestion(dir, edit)
	if err != nil {
		return nil, err
	}
	return &savedQuestionDTO{Revision: revision}, nil
}

type deleteQuestionRequest struct {
	BaseRevision string `json:"base_revision"`
}

func deleteQuestion(dir string, r *http.Request, in deleteQuestionRequest) (struct{}, error) {
	if err := need("base_revision", in.BaseRevision); err != nil {
		return struct{}{}, err
	}
	if err := checkQuestionsFile(dir); err != nil {
		return struct{}{}, err
	}
	return struct{}{}, quiz.DeleteUnchangedItem(dir, r.PathValue("question"), in.BaseRevision)
}

// --- Curriculums ---

func checkCurriculumFolder(dir string, folder string) error {
	return checkFile(dir, filepath.Join(dir, "curriculums", filepath.FromSlash(folder)))
}

// editableCurriculum returns the ID of the curriculum named in the address, once its file is known to be in the graph.
func editableCurriculum(dir string, r *http.Request) (string, error) {
	c, err := curriculum.Get(dir, r.PathValue("curriculum"))
	if err != nil {
		return "", err
	}
	return c.ID, checkFile(dir, c.FilePath)
}

func createCurriculum(dir string, _ *http.Request, in curriculum.CreateCurriculumRequest) (*curriculum.CurriculumDetailDTO, error) {
	if err := checkCurriculumFolder(dir, in.FolderPath); err != nil {
		return nil, err
	}
	in.Curriculum.BaseRevision = "" // with one, this would be an edit
	return writeCurriculum(dir, in.FolderPath, in.Curriculum)
}

func saveCurriculum(dir string, r *http.Request, in curriculum.CurriculumInputDTO) (*curriculum.CurriculumDetailDTO, error) {
	// Without a revision, the save would replace whatever is there.
	if err := need("base_revision", in.BaseRevision); err != nil {
		return nil, err
	}
	id, err := editableCurriculum(dir, r)
	if err != nil {
		return nil, err
	}
	in.ID = id
	return writeCurriculum(dir, "", in)
}

func writeCurriculum(dir string, folder string, in curriculum.CurriculumInputDTO) (*curriculum.CurriculumDetailDTO, error) {
	saved, _, err := workspace.SaveCurriculum(dir, folder, in)
	return withDataPaths(saved, err)
}

func moveCurriculum(dir string, r *http.Request, in moveRequest) (*curriculum.CurriculumDetailDTO, error) {
	id, err := editableCurriculum(dir, r)
	if err != nil {
		return nil, err
	}
	if err := checkCurriculumFolder(dir, in.Folder); err != nil {
		return nil, err
	}
	return withDataPaths(curriculum.Move(dir, id, in.Folder))
}

func renameCurriculum(dir string, r *http.Request, in renameRequest) (*curriculum.RenameCurriculumResultDTO, error) {
	id, err := editableCurriculum(dir, r)
	if err != nil {
		return nil, err
	}
	return curriculum.Rename(dir, id, in.To)
}

type duplicateCurriculumRequest struct {
	To     string `json:"to"`
	Title  string `json:"title"`
	Folder string `json:"folder"`
}

func duplicateCurriculum(dir string, r *http.Request, in duplicateCurriculumRequest) (*curriculum.CurriculumDetailDTO, error) {
	if err := checkCurriculumFolder(dir, in.Folder); err != nil {
		return nil, err
	}
	return withDataPaths(curriculum.Duplicate(dir, r.PathValue("curriculum"), in.To, in.Title, in.Folder))
}

func deleteCurriculum(dir string, r *http.Request, _ struct{}) (*curriculum.DeleteCurriculumResultDTO, error) {
	id, err := editableCurriculum(dir, r)
	if err != nil {
		return nil, err
	}
	return curriculum.Delete(dir, id)
}

type clearedDTO struct {
	ClearedChecks int `json:"cleared_checks"`
}

// resetCurriculum clears what was ticked by hand, and leaves the answers to questions alone.
func resetCurriculum(dir string, r *http.Request, _ struct{}) (*clearedDTO, error) {
	cleared, err := practice.DeleteCurriculumChecks(dir, r.PathValue("curriculum"))
	if err != nil {
		return nil, err
	}
	return &clearedDTO{ClearedChecks: cleared}, nil
}

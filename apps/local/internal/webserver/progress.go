package webserver

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"

	"github.com/Carter907/quest/packages/qst-core/practice"
)

const maxBodyBytes = 64 << 10

// progressDTO uses the names in packages/qst-ui/src/models.ts, which differ from those in .practice_history.json.
type progressDTO struct {
	Practice map[string]practiceRecordDTO `json:"practice"`
	// Quizzes is keyed by practice.QuizRecordKey.
	Quizzes map[string]quizRecordDTO `json:"quizzes"`
	// CurriculumChecks holds only what is ticked.
	CurriculumChecks map[string]bool `json:"curriculum_checks"`
}

type practiceRecordDTO struct {
	ItemID          string `json:"item_id"`
	GuideID         string `json:"guide_id"`
	Attempts        int    `json:"attempts"`
	CorrectCount    int    `json:"correct_count"`
	LastCorrect     bool   `json:"last_correct"`
	LastAttemptedAt string `json:"last_attempted_at"`
}

type quizRecordDTO struct {
	Key             string `json:"key"`
	QuizID          string `json:"quiz_id"`
	ItemID          string `json:"item_id"`
	Attempts        int    `json:"attempts"`
	CorrectCount    int    `json:"correct_count"`
	LastCorrect     bool   `json:"last_correct"`
	LastAttemptedAt string `json:"last_attempted_at"`
}

func loadProgress(dir string, _ *http.Request) (*progressDTO, error) {
	questions, err := practice.GetHistory(dir)
	if err != nil {
		return nil, err
	}
	quizQuestions, err := practice.GetQuizHistory(dir)
	if err != nil {
		return nil, err
	}
	checks, err := practice.GetCurriculumProgress(dir)
	if err != nil {
		return nil, err
	}
	out := &progressDTO{
		Practice: map[string]practiceRecordDTO{}, Quizzes: map[string]quizRecordDTO{}, CurriculumChecks: map[string]bool{},
	}
	for id, r := range questions {
		out.Practice[id] = practiceRecordDTO{
			ItemID: r.ItemID, GuideID: r.GuideID, Attempts: r.Attempts, CorrectCount: r.Correct,
			LastCorrect: r.LastCorrect, LastAttemptedAt: r.LastPracticedAt,
		}
	}
	for key, r := range quizQuestions {
		out.Quizzes[key] = quizRecordDTO{
			Key: r.Key, QuizID: r.QuizID, ItemID: r.ItemID, Attempts: r.Attempts, CorrectCount: r.Correct,
			LastCorrect: r.LastCorrect, LastAttemptedAt: r.LastPracticedAt,
		}
	}
	for key, check := range checks {
		if check.Completed {
			out.CurriculumChecks[key] = true
		}
	}
	return out, nil
}

// saveProgress reads a request's body, saves it and answers with all of the graph's progress.
func saveProgress[T any](s *server, save func(dir string, in T) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		dir, err := s.library.GraphDir(r.PathValue("graph"))
		if err != nil {
			writeError(w, http.StatusNotFound, err.Error())
			return
		}
		var in T
		body := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBodyBytes))
		body.DisallowUnknownFields()
		if err := body.Decode(&in); err != nil {
			writeError(w, http.StatusBadRequest, "can't read the request: "+err.Error())
			return
		}
		if err := save(dir, in); errors.Is(err, errMissing) {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		} else if err != nil {
			writeError(w, http.StatusInternalServerError, "can't save progress: "+err.Error())
			return
		}
		progress, err := loadProgress(dir, r)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "saved, but can't read the progress back: "+err.Error())
			return
		}
		writeJSON(w, http.StatusOK, progress)
	}
}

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

type practiceAttempt struct {
	ItemID  string `json:"item_id"`
	GuideID string `json:"guide_id"`
	Correct bool   `json:"correct"`
}

func savePracticeAttempt(dir string, in practiceAttempt) error {
	if err := need("item_id", in.ItemID, "guide_id", in.GuideID); err != nil {
		return err
	}
	return practice.RecordAttempt(dir, in.ItemID, in.GuideID, in.Correct)
}

type quizAttempt struct {
	QuizID  string `json:"quiz_id"`
	ItemID  string `json:"item_id"`
	Correct bool   `json:"correct"`
}

func saveQuizAttempt(dir string, in quizAttempt) error {
	if err := need("quiz_id", in.QuizID, "item_id", in.ItemID); err != nil {
		return err
	}
	return practice.RecordQuizAttempt(dir, in.QuizID, in.ItemID, in.Correct)
}

type curriculumCheck struct {
	CheckKey  string `json:"check_key"`
	Completed bool   `json:"completed"`
}

func saveCurriculumCheck(dir string, in curriculumCheck) error {
	if err := need("check_key", in.CheckKey); err != nil {
		return err
	}
	_, err := practice.SetCurriculumCheck(dir, in.CheckKey, in.Completed)
	return err
}

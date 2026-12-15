package main

import (
	"context"
	"fmt"
	"net/url"
	"os"
	"strings"
	"time"

	"qst-studio/internal/audio"
	"qst-studio/internal/curriculum"
	"qst-studio/internal/graph"
	"qst-studio/internal/practice"
	"qst-studio/internal/quiz"
	"qst-studio/internal/quizzes"
	"qst-studio/internal/stt"
	"qst-studio/internal/watcher"
	"qst-studio/internal/workspace"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// Type aliases preserve Wails frontend binding compatibility.
type (
	SubGuideDTO       = graph.SubGuideDTO
	GuideSummaryDTO   = graph.GuideSummaryDTO
	TourDTO           = graph.TourDTO
	GraphDTO          = graph.GraphDTO
	GuideDetailDTO    = graph.GuideDetailDTO
	QuizChoiceDTO            = quiz.QuizChoiceDTO
	NumericSpecDTO           = quiz.NumericSpecDTO
	MathSpecDTO              = quiz.MathSpecDTO
	BlankDTO                 = quiz.BlankDTO
	MatchingPairDTO   = quiz.MatchingPairDTO
	QuizItemDTO              = quiz.QuizItemDTO
	PracticeDeckOptions      = quiz.PracticeDeckOptions
	PracticeRecordDTO            = practice.PracticeRecordDTO
	QuizPracticeRecordDTO        = practice.QuizPracticeRecordDTO
	CurriculumCheckDTO           = practice.CurriculumCheckDTO
	StandaloneQuizSummaryDTO     = quizzes.StandaloneQuizSummaryDTO
	StandaloneQuizDetailDTO      = quizzes.StandaloneQuizDetailDTO
	ResourceLinkDTO              = curriculum.ResourceLinkDTO
	TriageRowDTO                 = curriculum.TriageRowDTO
	ResourceTriageDTO            = curriculum.ResourceTriageDTO
	CurriculumResourcesDTO       = curriculum.CurriculumResourcesDTO
	CurriculumGuideRefDTO        = curriculum.CurriculumGuideRefDTO
	CurriculumQuizRefDTO         = curriculum.CurriculumQuizRefDTO
	CurriculumReadingDTO         = curriculum.CurriculumReadingDTO
	CurriculumProjectDTO         = curriculum.CurriculumProjectDTO
	CurriculumMaterialDTO        = curriculum.CurriculumMaterialDTO
	CurriculumCriterionDTO       = curriculum.CurriculumCriterionDTO
	UnitProgressDTO              = curriculum.UnitProgressDTO
	CurriculumUnitDTO            = curriculum.CurriculumUnitDTO
	CurriculumProgressSummaryDTO = curriculum.CurriculumProgressSummaryDTO
	CurriculumSummaryDTO         = curriculum.CurriculumSummaryDTO
	CurriculumDetailDTO          = curriculum.CurriculumDetailDTO
	STTStatusDTO                 = stt.Status
	STTTranscribeResultDTO       = stt.TranscribeResult
)

// App struct bound to the Wails frontend.
type App struct {
	ctx         context.Context
	watcher     *watcher.WorkspaceWatcher
	recorder    *audio.Recorder
	transcriber *stt.Transcriber
}

// NewApp creates a new App application struct.
func NewApp() *App {
	return &App{
		recorder:    audio.NewRecorder(),
		transcriber: stt.NewTranscriber(),
	}
}

// startup is called when the Wails application starts.
func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	a.watcher = watcher.New(250*time.Millisecond, func(ev watcher.ChangeEvent) {
		if a.ctx != nil {
			runtime.EventsEmit(a.ctx, "workspace:changed", ev)
		}
	})
}

// shutdown is called when the Wails application is terminating.
func (a *App) shutdown(ctx context.Context) {
	if a.recorder != nil && a.recorder.IsRecording() {
		a.recorder.Cancel()
	}
	if a.watcher != nil {
		a.watcher.Stop()
	}
}

// GetRecentGraphs returns previously opened graph directory paths that still exist on disk.
func (a *App) GetRecentGraphs() ([]string, error) {
	return workspace.GetRecentGraphs()
}

// SaveRecentGraph persists a directory at the top of the recent graphs list (max 10).
func (a *App) SaveRecentGraph(dirPath string) error {
	return workspace.SaveRecentGraph(dirPath)
}

// SelectGraphDirectory opens the native OS directory picker dialog.
func (a *App) SelectGraphDirectory() (string, error) {
	selectedDir, err := runtime.OpenDirectoryDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Select Quest Knowledge Graph Directory",
	})
	if err != nil {
		return "", err
	}
	if selectedDir != "" {
		_ = workspace.SaveRecentGraph(selectedDir)
	}
	return selectedDir, nil
}

// LoadGraph parses and returns the full graph structure from a directory.
func (a *App) LoadGraph(dirPath string) (*GraphDTO, error) {
	g, err := graph.Load(dirPath)
	if err != nil {
		return nil, err
	}
	_ = workspace.SaveRecentGraph(dirPath)
	if a.watcher != nil {
		_ = a.watcher.Watch(dirPath)
	}
	return g, nil
}

// GetGuide loads a specific guide's markdown body, raw content, and metadata.
func (a *App) GetGuide(dirPath string, guideID string) (*GuideDetailDTO, error) {
	return graph.GetGuide(dirPath, guideID)
}

// GetLearningPath computes the prerequisite sequence leading to a target guide.
func (a *App) GetLearningPath(dirPath string, targetID string) ([]string, error) {
	return graph.GetLearningPath(dirPath, targetID)
}

// GetSubtreePath computes the recursive sub-guide sequence bottom-up from foundational leaves to rootID.
func (a *App) GetSubtreePath(dirPath string, rootID string) ([]string, error) {
	return graph.GetSubtreePath(dirPath, rootID)
}

// GetPracticeDeck resolves quiz items for the requested deck options ("guide", "subtree", "learning_path", "tour", or "graph")
// and optionally filters by manifest scope levels.
func (a *App) GetPracticeDeck(dirPath string, opts PracticeDeckOptions) ([]QuizItemDTO, error) {
	var items []QuizItemDTO
	var err error

	switch opts.Scope {
	case "guide":
		if strings.TrimSpace(opts.AnchorGuideID) == "" {
			return []QuizItemDTO{}, nil
		}
		items, err = quiz.GetItems(dirPath, opts.AnchorGuideID)
	case "subtree":
		var guideIDs []string
		guideIDs, err = graph.GetSubtreePath(dirPath, opts.AnchorGuideID)
		if err == nil {
			items, err = quiz.GetItemsForGuides(dirPath, guideIDs)
		}
	case "learning_path":
		var guideIDs []string
		guideIDs, err = graph.GetLearningPath(dirPath, opts.AnchorGuideID)
		if err == nil {
			items, err = quiz.GetItemsForGuides(dirPath, guideIDs)
		}
	case "tour":
		var guideIDs []string
		guideIDs, err = graph.GetTourGuides(dirPath, opts.TourName)
		if err == nil {
			items, err = quiz.GetItemsForGuides(dirPath, guideIDs)
		}
	case "graph":
		items, err = quiz.GetItems(dirPath, "")
	default:
		return nil, fmt.Errorf("unsupported practice scope: %q", opts.Scope)
	}
	if err != nil {
		return nil, err
	}

	if len(opts.FilterScopes) > 0 {
		guideScopes, scopeErr := graph.GetGuideScopes(dirPath)
		if scopeErr != nil {
			return nil, scopeErr
		}
		items = quiz.FilterItemsByScopes(items, opts.FilterScopes, guideScopes)
	}

	return items, nil
}

// SaveGuideContent writes raw markdown content (frontmatter + body) directly to disk.
func (a *App) SaveGuideContent(filePath string, rawContent string) error {
	return graph.SaveGuideContent(filePath, rawContent)
}

// GetQuizItems returns all saved quiz items, optionally filtered by guideID.
func (a *App) GetQuizItems(dirPath string, guideID string) ([]QuizItemDTO, error) {
	return quiz.GetItems(dirPath, guideID)
}

// SaveQuizItem validates and saves or updates a quiz item in items.yaml.
func (a *App) SaveQuizItem(dirPath string, item QuizItemDTO) error {
	return quiz.SaveItem(dirPath, item)
}

// DeleteQuizItem removes a saved quiz item by ID from items.yaml.
func (a *App) DeleteQuizItem(dirPath string, itemID string) error {
	return quiz.DeleteItem(dirPath, itemID)
}

// GetPracticeHistory returns all saved question practice records.
func (a *App) GetPracticeHistory(dirPath string) (map[string]PracticeRecordDTO, error) {
	return practice.GetHistory(dirPath)
}

// GetPracticeRecord returns a practice record for a specific question item.
func (a *App) GetPracticeRecord(dirPath string, itemID string) (*PracticeRecordDTO, error) {
	return practice.GetRecord(dirPath, itemID)
}

// RecordPracticeAttempt updates practice attempts and accuracy for a question.
func (a *App) RecordPracticeAttempt(dirPath string, itemID string, guideID string, correct bool) error {
	return practice.RecordAttempt(dirPath, itemID, guideID, correct)
}

// ListStandaloneQuizzes returns summaries for all standalone quizzes in <dirPath>/quizzes/.
func (a *App) ListStandaloneQuizzes(dirPath string) ([]StandaloneQuizSummaryDTO, error) {
	return quizzes.List(dirPath)
}

// GetStandaloneQuiz loads and validates a standalone quiz by ID from <dirPath>/quizzes/.
func (a *App) GetStandaloneQuiz(dirPath string, quizID string) (*StandaloneQuizDetailDTO, error) {
	return quizzes.Get(dirPath, quizID)
}

// GetQuizPracticeHistory returns all saved standalone quiz practice records.
func (a *App) GetQuizPracticeHistory(dirPath string) (map[string]QuizPracticeRecordDTO, error) {
	return practice.GetQuizHistory(dirPath)
}

// GetQuizPracticeRecord returns a practice record for a specific standalone quiz question.
func (a *App) GetQuizPracticeRecord(dirPath string, quizID string, itemID string) (*QuizPracticeRecordDTO, error) {
	return practice.GetQuizRecord(dirPath, quizID, itemID)
}

// RecordQuizAttempt updates practice attempts and accuracy for a standalone quiz question.
func (a *App) RecordQuizAttempt(dirPath string, quizID string, itemID string, correct bool) error {
	return practice.RecordQuizAttempt(dirPath, quizID, itemID, correct)
}

// ListCurriculums returns summaries with live progress rollups for all curriculums in <dirPath>/curriculums/.
func (a *App) ListCurriculums(dirPath string) ([]CurriculumSummaryDTO, error) {
	return curriculum.List(dirPath)
}

// GetCurriculum loads and resolves a curriculum by ID from <dirPath>/curriculums/.
func (a *App) GetCurriculum(dirPath string, curriculumID string) (*CurriculumDetailDTO, error) {
	return curriculum.Get(dirPath, curriculumID)
}

// SetCurriculumCheck updates a manual curriculum checkoff item in .practice_history.json.
func (a *App) SetCurriculumCheck(dirPath string, key string, completed bool) (map[string]CurriculumCheckDTO, error) {
	return practice.SetCurriculumCheck(dirPath, key, completed)
}

// OpenWorkspaceMaterial validates that relPath is inside .materials/ or .references/ and opens it read-only.
func (a *App) OpenWorkspaceMaterial(dirPath string, relPath string) error {
	return curriculum.OpenMaterial(dirPath, relPath)
}

// OpenExternalURL opens a validated http/https URL in the system default browser.
func (a *App) OpenExternalURL(rawURL string) error {
	parsed, err := url.Parse(strings.TrimSpace(rawURL))
	if err != nil {
		return fmt.Errorf("invalid URL: %w", err)
	}
	if parsed.Scheme != "http" && parsed.Scheme != "https" {
		return fmt.Errorf("unsupported URL scheme %q (only http/https allowed)", parsed.Scheme)
	}
	if a.ctx != nil {
		runtime.BrowserOpenURL(a.ctx, parsed.String())
	}
	return nil
}

// GetSTTStatus returns whether whisper-cli and a GGML model are available for offline dictation.
func (a *App) GetSTTStatus() STTStatusDTO {
	if a.transcriber == nil {
		a.transcriber = stt.NewTranscriber()
	}
	return a.transcriber.Status()
}

// StartSTTRecording begins capturing microphone audio and emits "stt:mic_level" events.
func (a *App) StartSTTRecording() error {
	if a.transcriber == nil {
		a.transcriber = stt.NewTranscriber()
	}
	if a.recorder == nil {
		a.recorder = audio.NewRecorder()
	}
	if status := a.transcriber.Status(); !status.Ready {
		return fmt.Errorf("speech-to-text is not ready: missing %s", strings.Join(status.Missing, ", "))
	}
	return a.recorder.Start(func(level float64) {
		if a.ctx != nil {
			runtime.EventsEmit(a.ctx, "stt:mic_level", level)
		}
	})
}

// StopAndTranscribeSTT stops microphone capture, runs whisper-cli, and returns the transcript.
func (a *App) StopAndTranscribeSTT() (STTTranscribeResultDTO, error) {
	if a.recorder == nil {
		return STTTranscribeResultDTO{}, fmt.Errorf("recorder not initialized")
	}
	if a.transcriber == nil {
		a.transcriber = stt.NewTranscriber()
	}
	wavPath, durationSec, err := a.recorder.StopToWAV()
	if err != nil {
		return STTTranscribeResultDTO{}, err
	}
	defer os.Remove(wavPath)

	text, err := a.transcriber.Transcribe(a.ctx, wavPath)
	if err != nil {
		return STTTranscribeResultDTO{}, err
	}

	return STTTranscribeResultDTO{
		Text:        text,
		DurationSec: durationSec,
	}, nil
}

// CancelSTTRecording stops an active microphone recording and discards the audio.
func (a *App) CancelSTTRecording() {
	if a.recorder != nil {
		a.recorder.Cancel()
	}
}

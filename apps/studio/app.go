package main

import (
	"context"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/Carter907/quest/apps/studio/internal/audio"
	"github.com/Carter907/quest/apps/studio/internal/desktop"
	"github.com/Carter907/quest/apps/studio/internal/media"
	"github.com/Carter907/quest/apps/studio/internal/watcher"
	"github.com/Carter907/quest/packages/qst-core/curriculum"
	"github.com/Carter907/quest/packages/qst-core/graph"
	"github.com/Carter907/quest/packages/qst-core/practice"
	"github.com/Carter907/quest/packages/qst-core/quiz"
	"github.com/Carter907/quest/packages/qst-core/quizzes"
	"github.com/Carter907/quest/packages/qst-core/workspace"
	"github.com/Carter907/quest/packages/whisper"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// Type aliases preserve Wails frontend binding compatibility.
type (
	SubGuideDTO                  = graph.SubGuideDTO
	GuideSummaryDTO              = graph.GuideSummaryDTO
	TourDTO                      = graph.TourDTO
	GraphDTO                     = graph.GraphDTO
	GuideDetailDTO               = graph.GuideDetailDTO
	ValidationIssueDTO           = graph.ValidationIssueDTO
	ValidationResultDTO          = graph.ValidationResultDTO
	GraphStatsDTO                = graph.GraphStatsDTO
	ManifestInputDTO             = graph.ManifestInputDTO
	GraphMutationResultDTO       = graph.GraphMutationResultDTO
	CreateGuideRequest           = graph.CreateGuideRequest
	SaveGuideRequest             = graph.SaveGuideRequest
	SubGuideRefImpactDTO         = graph.SubGuideRefImpactDTO
	GuideRefImpactDTO            = curriculum.GuideRefImpactDTO
	ImpactPreviewDTO             = workspace.ImpactPreviewDTO
	DeleteGuideOptions           = workspace.DeleteGuideOptions
	QuizChoiceDTO                = quiz.QuizChoiceDTO
	NumericSpecDTO               = quiz.NumericSpecDTO
	MathSpecDTO                  = quiz.MathSpecDTO
	SpellingSpecDTO              = quiz.SpellingSpecDTO
	BlankDTO                     = quiz.BlankDTO
	MatchingPairDTO              = quiz.MatchingPairDTO
	QuizItemDTO                  = quiz.QuizItemDTO
	PracticeDeckOptions          = quiz.PracticeDeckOptions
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
	GuideRefInputDTO             = curriculum.GuideRefInputDTO
	QuizRefInputDTO              = curriculum.QuizRefInputDTO
	ReadingInputDTO              = curriculum.ReadingInputDTO
	ProjectInputDTO              = curriculum.ProjectInputDTO
	MaterialInputDTO             = curriculum.MaterialInputDTO
	CriterionInputDTO            = curriculum.CriterionInputDTO
	UnitInputDTO                 = curriculum.UnitInputDTO
	CurriculumInputDTO           = curriculum.CurriculumInputDTO
	CreateCurriculumRequest      = curriculum.CreateCurriculumRequest
	RenameCurriculumResultDTO    = curriculum.RenameCurriculumResultDTO
	DeleteCurriculumResultDTO    = curriculum.DeleteCurriculumResultDTO
	STTStatusDTO                 = whisper.Status
)

// App struct bound to the Wails frontend.
type App struct {
	ctx               context.Context
	watcher           *watcher.WorkspaceWatcher
	recorder          *audio.Recorder
	transcriber       *whisper.Transcriber
	media             *media.Server
	closeMu           sync.Mutex
	hasUnsavedChanges bool
	forceClose        bool
}

// STTTranscribeResultDTO is returned after stopping a recording and transcribing it.
type STTTranscribeResultDTO struct {
	Text        string  `json:"text"`
	DurationSec float64 `json:"duration_sec"`
}

// newTranscriber also looks for Whisper in the folder Studio was started from, and beside Studio itself.
func newTranscriber() *whisper.Transcriber {
	var dirs []string
	if cwd, err := os.Getwd(); err == nil {
		dirs = append(dirs, cwd)
	}
	if exe, err := os.Executable(); err == nil {
		exeDir := filepath.Dir(exe)
		// Wails puts its builds in build/bin/.
		dirs = append(dirs, exeDir, filepath.Join(exeDir, "..", ".."))
	}
	return whisper.NewTranscriber(dirs...)
}

// NewApp creates a new App application struct.
func NewApp() *App {
	return &App{
		recorder:    audio.NewRecorder(),
		transcriber: newTranscriber(),
		media:       &media.Server{},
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

// beforeClose prevents closing the window when the frontend has unsaved guide edits,
// emitting "app:close-requested" so the UI can prompt the user to Save, Discard, or Cancel.
func (a *App) beforeClose(ctx context.Context) (prevent bool) {
	a.closeMu.Lock()
	shouldPrevent := a.hasUnsavedChanges && !a.forceClose
	a.closeMu.Unlock()

	if shouldPrevent {
		if ctx != nil {
			runtime.EventsEmit(ctx, "app:close-requested")
		}
		return true
	}
	return false
}

// SetHasUnsavedChanges updates whether the frontend currently has unsaved guide edits.
func (a *App) SetHasUnsavedChanges(dirty bool) {
	a.closeMu.Lock()
	a.hasUnsavedChanges = dirty
	a.closeMu.Unlock()
}

// ConfirmClose bypasses the unsaved-changes close guard and quits the application.
func (a *App) ConfirmClose() {
	a.closeMu.Lock()
	a.forceClose = true
	a.hasUnsavedChanges = false
	a.closeMu.Unlock()

	if a.ctx != nil {
		runtime.Quit(a.ctx)
	}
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
	return desktop.GetRecentGraphs()
}

// SaveRecentGraph persists a directory at the top of the recent graphs list (max 10).
func (a *App) SaveRecentGraph(dirPath string) error {
	return desktop.SaveRecentGraph(dirPath)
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
		_ = desktop.SaveRecentGraph(selectedDir)
	}
	return selectedDir, nil
}

// SelectParentDirectory opens the native OS directory picker for choosing where to create a new graph workspace.
func (a *App) SelectParentDirectory() (string, error) {
	return runtime.OpenDirectoryDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Select Parent Directory for New Knowledge Graph",
	})
}

func (a *App) suppressWatcher() {
	if a.watcher != nil {
		a.watcher.Suppress(500 * time.Millisecond)
	}
}

// CreateGraphWorkspace initializes a new Quest knowledge graph directory with manifest.yaml.
func (a *App) CreateGraphWorkspace(parentDir string, folderName string, input ManifestInputDTO) (*GraphMutationResultDTO, error) {
	res, err := graph.CreateWorkspace(parentDir, folderName, input)
	if err != nil {
		return nil, err
	}
	if res != nil && res.Saved && res.DirPath != "" {
		_ = desktop.SaveRecentGraph(res.DirPath)
	}
	return res, nil
}

// ValidateGraph runs all qst validation rules against the workspace on disk.
func (a *App) ValidateGraph(dirPath string) (*ValidationResultDTO, error) {
	return graph.Validate(dirPath)
}

// GetGraphStats computes structural graph metrics (guide counts, edges, depths, orphans).
func (a *App) GetGraphStats(dirPath string) (*GraphStatsDTO, error) {
	return graph.GetStats(dirPath)
}

// UpdateManifest validates and atomically updates the workspace manifest file.
func (a *App) UpdateManifest(dirPath string, input ManifestInputDTO) (*GraphMutationResultDTO, error) {
	a.suppressWatcher()
	defer a.suppressWatcher()
	return graph.UpdateManifest(dirPath, input)
}

// ListGuideFolders returns existing guide subdirectories in the workspace.
func (a *App) ListGuideFolders(dirPath string) ([]string, error) {
	return graph.ListFolders(dirPath)
}

// CreateGuide validates and atomically creates a new guide file in the workspace.
func (a *App) CreateGuide(dirPath string, req CreateGuideRequest) (*GraphMutationResultDTO, error) {
	a.suppressWatcher()
	defer a.suppressWatcher()
	return graph.CreateGuide(dirPath, req)
}

// SaveGuide validates and atomically saves edits (structured or raw) to an existing guide.
func (a *App) SaveGuide(dirPath string, req SaveGuideRequest) (*GraphMutationResultDTO, error) {
	a.suppressWatcher()
	defer a.suppressWatcher()
	return graph.SaveGuide(dirPath, req)
}

// MoveGuide relocates a guide file to another subdirectory within the workspace.
func (a *App) MoveGuide(dirPath string, guideID string, targetFolder string) (*GraphMutationResultDTO, error) {
	a.suppressWatcher()
	defer a.suppressWatcher()
	return graph.MoveGuide(dirPath, guideID, targetFolder)
}

// PreviewRenameGuide computes cross-workspace impact and validation results for renaming a guide.
func (a *App) PreviewRenameGuide(dirPath string, oldID string, newID string) (*ImpactPreviewDTO, error) {
	return workspace.PreviewRenameGuide(dirPath, oldID, newID)
}

// RenameGuide validates and atomically renames a guide across guides, manifest tours, items.yaml, curriculums, and practice history.
func (a *App) RenameGuide(dirPath string, oldID string, newID string) (*GraphMutationResultDTO, error) {
	a.suppressWatcher()
	defer a.suppressWatcher()
	return workspace.RenameGuide(dirPath, oldID, newID)
}

// PreviewDeleteGuide computes cross-workspace impact and blocking errors for deleting a guide.
func (a *App) PreviewDeleteGuide(dirPath string, guideID string, unlinkReferences bool) (*ImpactPreviewDTO, error) {
	return workspace.PreviewDeleteGuide(dirPath, guideID, unlinkReferences)
}

// DeleteGuide validates and atomically deletes a guide, optionally unlinking references, quizzes and curriculums included, and handling items.yaml entries.
func (a *App) DeleteGuide(dirPath string, guideID string, opts DeleteGuideOptions) (*GraphMutationResultDTO, error) {
	a.suppressWatcher()
	defer a.suppressWatcher()
	return workspace.DeleteGuide(dirPath, guideID, opts)
}

// LoadGraph parses and returns the full graph structure from a directory.
func (a *App) LoadGraph(dirPath string) (*GraphDTO, error) {
	g, err := graph.Load(dirPath)
	if err != nil {
		return nil, err
	}
	a.media.SetRoot(dirPath)
	_ = desktop.SaveRecentGraph(dirPath)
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
	a.suppressWatcher()
	defer a.suppressWatcher()
	return graph.SaveGuideContent(filePath, rawContent)
}

// GetQuizItems returns all saved quiz items, optionally filtered by guideID.
func (a *App) GetQuizItems(dirPath string, guideID string) ([]quiz.EditableItem, error) {
	return quiz.GetEditableItems(dirPath, guideID)
}

// SaveQuizItem validates and saves a quiz item in items.yaml, and returns its new revision. To edit an item, pass the
// revision it had when it was read. An empty baseRevision creates one.
func (a *App) SaveQuizItem(dirPath string, item QuizItemDTO, baseRevision string) (string, error) {
	a.suppressWatcher()
	defer a.suppressWatcher()
	return quiz.SaveEditableItem(dirPath, quiz.ItemEdit{Item: item, BaseRevision: baseRevision})
}

// DeleteQuizItem removes a quiz item from items.yaml, if it still has the revision it had when it was read.
func (a *App) DeleteQuizItem(dirPath string, itemID string, baseRevision string) error {
	a.suppressWatcher()
	defer a.suppressWatcher()
	return quiz.DeleteUnchangedItem(dirPath, itemID, baseRevision)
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

// ListCurriculums returns static summaries for all curriculums in <dirPath>/curriculums/.
func (a *App) ListCurriculums(dirPath string) ([]CurriculumSummaryDTO, error) {
	return curriculum.List(dirPath)
}

// GetCurriculum loads and resolves a curriculum by ID from <dirPath>/curriculums/.
func (a *App) GetCurriculum(dirPath string, curriculumID string) (*CurriculumDetailDTO, error) {
	return curriculum.Get(dirPath, curriculumID)
}

// GetCurriculumProgress returns all manual curriculum checkoff entries for dirPath.
func (a *App) GetCurriculumProgress(dirPath string) (map[string]CurriculumCheckDTO, error) {
	return practice.GetCurriculumProgress(dirPath)
}

// SetCurriculumCheck updates a manual curriculum checkoff item in .practice_history.json.
func (a *App) SetCurriculumCheck(dirPath string, key string, completed bool) (map[string]CurriculumCheckDTO, error) {
	return practice.SetCurriculumCheck(dirPath, key, completed)
}

// GetCurriculumCheckCount returns the number of completed manual checkmarks for curriculumID.
func (a *App) GetCurriculumCheckCount(dirPath string, curriculumID string) (int, error) {
	return practice.CountCurriculumChecks(dirPath, curriculumID)
}

// ResetCurriculumProgress clears all manual checkoff entries for curriculumID while preserving guide/quiz mastery.
func (a *App) ResetCurriculumProgress(dirPath string, curriculumID string) (int, error) {
	a.suppressWatcher()
	defer a.suppressWatcher()
	return practice.DeleteCurriculumChecks(dirPath, curriculumID)
}

// CreateCurriculum creates a new curriculum YAML file under <dirPath>/curriculums/.
func (a *App) CreateCurriculum(dirPath string, req CreateCurriculumRequest) (*CurriculumDetailDTO, error) {
	a.suppressWatcher()
	defer a.suppressWatcher()
	return curriculum.Create(dirPath, req)
}

// SaveCurriculum updates an existing curriculum's structured content on disk.
func (a *App) SaveCurriculum(dirPath string, curriculumID string, input CurriculumInputDTO) (*CurriculumDetailDTO, error) {
	a.suppressWatcher()
	defer a.suppressWatcher()
	return curriculum.Save(dirPath, curriculumID, input)
}

// RenameCurriculum renames a curriculum's ID and filename and migrates its .practice_history.json checkmarks.
func (a *App) RenameCurriculum(dirPath string, oldID string, newID string) (*RenameCurriculumResultDTO, error) {
	a.suppressWatcher()
	defer a.suppressWatcher()
	return curriculum.Rename(dirPath, oldID, newID)
}

// MoveCurriculum moves a curriculum YAML file to another subfolder under <dirPath>/curriculums/.
func (a *App) MoveCurriculum(dirPath string, curriculumID string, targetFolder string) (*CurriculumDetailDTO, error) {
	a.suppressWatcher()
	defer a.suppressWatcher()
	return curriculum.Move(dirPath, curriculumID, targetFolder)
}

// DuplicateCurriculum clones an existing curriculum into a new ID, title, and folder with fresh 0% progress.
func (a *App) DuplicateCurriculum(dirPath string, sourceID string, newID string, newTitle string, targetFolder string) (*CurriculumDetailDTO, error) {
	a.suppressWatcher()
	defer a.suppressWatcher()
	return curriculum.Duplicate(dirPath, sourceID, newID, newTitle, targetFolder)
}

// DeleteCurriculum removes a curriculum YAML file and cleans up its .practice_history.json checkmarks.
func (a *App) DeleteCurriculum(dirPath string, curriculumID string) (*DeleteCurriculumResultDTO, error) {
	a.suppressWatcher()
	defer a.suppressWatcher()
	return curriculum.Delete(dirPath, curriculumID)
}

// OpenWorkspaceMaterial validates that relPath is inside .materials/ or .references/ and opens it read-only.
func (a *App) OpenWorkspaceMaterial(dirPath string, relPath string) error {
	return desktop.OpenMaterial(dirPath, relPath)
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
		a.transcriber = newTranscriber()
	}
	return a.transcriber.Status()
}

// StartSTTRecording begins capturing microphone audio and emits "stt:mic_level" events.
func (a *App) StartSTTRecording() error {
	if a.transcriber == nil {
		a.transcriber = newTranscriber()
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
		a.transcriber = newTranscriber()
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

package watcher

import (
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/fsnotify/fsnotify"
)

// ChangeEvent summarizes which parts of a qst workspace changed on disk.
type ChangeEvent struct {
	Graph       bool `json:"graph"`
	Items       bool `json:"items"`
	Quizzes     bool `json:"quizzes"`
	Curriculums bool `json:"curriculums"`
}

func (c ChangeEvent) any() bool {
	return c.Graph || c.Items || c.Quizzes || c.Curriculums
}

func (c *ChangeEvent) merge(other ChangeEvent) {
	c.Graph = c.Graph || other.Graph
	c.Items = c.Items || other.Items
	c.Quizzes = c.Quizzes || other.Quizzes
	c.Curriculums = c.Curriculums || other.Curriculums
}

// WorkspaceWatcher monitors a Quest knowledge graph directory recursively and
// emits debounced ChangeEvent notifications when guides, manifests, items.yaml,
// or standalone quizzes change on disk.
type WorkspaceWatcher struct {
	mu            sync.Mutex
	dir           string
	fsw           *fsnotify.Watcher
	stopCh        chan struct{}
	doneCh        chan struct{}
	debounce      time.Duration
	suppressUntil time.Time
	onChange      func(ChangeEvent)
}

// Suppress ignores filesystem change notifications for the next duration (e.g., during Studio's own writes),
// while still registering newly created subdirectories with fsnotify.
func (w *WorkspaceWatcher) Suppress(duration time.Duration) {
	if duration <= 0 {
		return
	}
	until := time.Now().Add(duration)
	w.mu.Lock()
	if until.After(w.suppressUntil) {
		w.suppressUntil = until
	}
	w.mu.Unlock()
}

func (w *WorkspaceWatcher) isSuppressed() bool {
	w.mu.Lock()
	suppressed := time.Now().Before(w.suppressUntil)
	w.mu.Unlock()
	return suppressed
}

// New creates a new WorkspaceWatcher. If debounce <= 0, defaults to 250ms.
func New(debounce time.Duration, onChange func(ChangeEvent)) *WorkspaceWatcher {
	if debounce <= 0 {
		debounce = 250 * time.Millisecond
	}
	return &WorkspaceWatcher{
		debounce: debounce,
		onChange: onChange,
	}
}

// Watch starts watching dirPath recursively. If already watching the same
// cleaned directory path, it is a no-op.
func (w *WorkspaceWatcher) Watch(dirPath string) error {
	cleanDir := filepath.Clean(dirPath)

	w.mu.Lock()
	if w.fsw != nil && w.dir == cleanDir {
		w.mu.Unlock()
		return nil
	}
	w.mu.Unlock()

	w.Stop()

	fsw, err := fsnotify.NewWatcher()
	if err != nil {
		return err
	}

	// WalkDir does not descend into a symlinked root, so watch the directory it points to.
	watchRoot := cleanDir
	if realDir, err := filepath.EvalSymlinks(cleanDir); err == nil {
		watchRoot = realDir
	}

	if err := addRecursive(fsw, watchRoot); err != nil {
		_ = fsw.Close()
		return err
	}

	stopCh := make(chan struct{})
	doneCh := make(chan struct{})

	w.mu.Lock()
	w.dir = cleanDir
	w.fsw = fsw
	w.stopCh = stopCh
	w.doneCh = doneCh
	w.mu.Unlock()

	go w.loop(watchRoot, fsw, stopCh, doneCh)
	return nil
}

// Stop halts any active filesystem watcher and waits for its goroutine to exit.
func (w *WorkspaceWatcher) Stop() {
	w.mu.Lock()
	fsw := w.fsw
	stopCh := w.stopCh
	doneCh := w.doneCh
	w.dir = ""
	w.fsw = nil
	w.stopCh = nil
	w.doneCh = nil
	w.mu.Unlock()

	if stopCh != nil {
		close(stopCh)
	}
	if fsw != nil {
		_ = fsw.Close()
	}
	if doneCh != nil {
		<-doneCh
	}
}

func (w *WorkspaceWatcher) loop(rootDir string, fsw *fsnotify.Watcher, stopCh <-chan struct{}, doneCh chan<- struct{}) {
	defer close(doneCh)

	var pending ChangeEvent
	var timer *time.Timer
	var timerC <-chan time.Time

	resetTimer := func() {
		if timer == nil {
			timer = time.NewTimer(w.debounce)
			timerC = timer.C
			return
		}
		if !timer.Stop() {
			select {
			case <-timer.C:
			default:
			}
		}
		timer.Reset(w.debounce)
		timerC = timer.C
	}

	defer func() {
		if timer != nil {
			timer.Stop()
		}
	}()

	for {
		select {
		case <-stopCh:
			return

		case ev, ok := <-fsw.Events:
			if !ok {
				return
			}
			// Ignore pure permission/chmod notifications.
			if ev.Op == fsnotify.Chmod {
				continue
			}

			// If a new directory was created (e.g., quizzes/ or a guide subfolder), watch it too.
			isNewDir := false
			if ev.Has(fsnotify.Create) {
				if info, err := os.Stat(ev.Name); err == nil && info.IsDir() {
					if !shouldSkipDir(rootDir, ev.Name) {
						_ = addRecursive(fsw, ev.Name)
						isNewDir = true
					} else {
						continue
					}
				}
			}

			if w.isSuppressed() {
				continue
			}

			change := classifyEvent(rootDir, ev.Name, ev.Op, isNewDir)
			if change.any() {
				pending.merge(change)
				resetTimer()
			}

		case _, ok := <-fsw.Errors:
			if !ok {
				return
			}

		case <-timerC:
			timerC = nil
			if pending.any() && w.onChange != nil {
				out := pending
				pending = ChangeEvent{}
				w.onChange(out)
			}
		}
	}
}

func shouldSkipDir(rootDir string, path string) bool {
	if filepath.Clean(path) == filepath.Clean(rootDir) {
		return false
	}
	name := filepath.Base(path)
	return strings.HasPrefix(name, ".") || name == "node_modules" || name == "public"
}

func addRecursive(fsw *fsnotify.Watcher, dir string) error {
	return filepath.WalkDir(dir, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if !d.IsDir() {
			return nil
		}
		if shouldSkipDir(dir, path) {
			return filepath.SkipDir
		}
		return fsw.Add(path)
	})
}

func classifyEvent(rootDir string, absPath string, op fsnotify.Op, isNewDir bool) ChangeEvent {
	rel, err := filepath.Rel(rootDir, absPath)
	if err != nil || rel == "." || strings.HasPrefix(rel, "..") {
		return ChangeEvent{}
	}

	slashRel := filepath.ToSlash(rel)
	parts := strings.Split(slashRel, "/")
	base := parts[len(parts)-1]

	// Ignore hidden files/folders (including .practice_history.json, .git, .swp) and editor temp files.
	for _, p := range parts {
		if strings.HasPrefix(p, ".") {
			return ChangeEvent{}
		}
	}
	lowerBase := strings.ToLower(base)
	if strings.HasSuffix(lowerBase, "~") ||
		strings.HasSuffix(lowerBase, ".tmp") ||
		strings.HasSuffix(lowerBase, ".swp") ||
		strings.HasSuffix(lowerBase, ".swx") {
		return ChangeEvent{}
	}

	// Standalone quizzes directory (quizzes/ or quizzes/**/*.yaml|yml)
	if parts[0] == "quizzes" {
		if len(parts) == 1 {
			if isNewDir || op.Has(fsnotify.Remove) || op.Has(fsnotify.Rename) {
				return ChangeEvent{Quizzes: true}
			}
			return ChangeEvent{}
		}
		ext := strings.ToLower(filepath.Ext(base))
		if isNewDir || ext == ".yaml" || ext == ".yml" {
			return ChangeEvent{Quizzes: true}
		}
		return ChangeEvent{}
	}

	// Curriculums directory (curriculums/ or curriculums/**/*.yaml|yml)
	if parts[0] == "curriculums" {
		if len(parts) == 1 {
			if isNewDir || op.Has(fsnotify.Remove) || op.Has(fsnotify.Rename) {
				return ChangeEvent{Curriculums: true}
			}
			return ChangeEvent{}
		}
		ext := strings.ToLower(filepath.Ext(base))
		if isNewDir || ext == ".yaml" || ext == ".yml" {
			return ChangeEvent{Curriculums: true}
		}
		return ChangeEvent{}
	}

	// Root-level items.yaml
	if len(parts) == 1 && lowerBase == "items.yaml" {
		return ChangeEvent{Items: true}
	}

	// Root-level manifest files
	if len(parts) == 1 && (lowerBase == "qst.yaml" || lowerBase == "manifest.yaml" || lowerBase == "quest.yaml") {
		return ChangeEvent{Graph: true}
	}

	// Markdown guide files anywhere outside skipped dirs & quizzes/
	if strings.HasSuffix(lowerBase, ".md") {
		return ChangeEvent{Graph: true}
	}

	// Directory created/removed/renamed outside quizzes (could contain guides)
	if isNewDir {
		return ChangeEvent{Graph: true}
	}
	if (op.Has(fsnotify.Remove) || op.Has(fsnotify.Rename)) && filepath.Ext(base) == "" {
		return ChangeEvent{Graph: true}
	}

	return ChangeEvent{}
}

package workspace

import (
	"errors"
	"fmt"
	"os"
	"os/exec"
	"sync"
	"testing"

	"github.com/Carter907/quest/packages/qst-core/graph"
	"github.com/Carter907/quest/packages/qst-core/practice"
	"github.com/Carter907/quest/packages/qst-core/quiz"
	"github.com/Carter907/quest/packages/qst-core/revision"
)

const (
	writerDirEnv  = "QST_TEST_WRITER_DIR"
	writerNameEnv = "QST_TEST_WRITER_NAME"
	writerSaves   = 20
)

// TestMain lets a test run this binary again as a separate program that saves to the same graph.
func TestMain(m *testing.M) {
	if dir := os.Getenv(writerDirEnv); dir != "" {
		if err := saveRepeatedly(dir, os.Getenv(writerNameEnv)); err != nil {
			fmt.Println(err)
			os.Exit(1)
		}
		os.Exit(0)
	}
	os.Exit(m.Run())
}

func saveRepeatedly(dir string, name string) error {
	for i := range writerSaves {
		id := fmt.Sprintf("%s-%d", name, i)
		if err := quiz.SaveItem(dir, quiz.QuizItemDTO{ID: id, GuideID: "def_a", Type: "essay", Prompt: "Why?"}); err != nil {
			return err
		}
		if err := practice.RecordAttempt(dir, "shared", "def_a", true); err != nil {
			return err
		}
		if _, err := practice.SetCurriculumCheck(dir, "core-track::u1::criterion::"+id, true); err != nil {
			return err
		}
	}
	return nil
}

func TestProgramsSavingAtOnceLoseNothing(t *testing.T) {
	dir := setupCascadeWorkspace(t)
	itemsBefore, err := quiz.GetItems(dir, "")
	if err != nil {
		t.Fatal(err)
	}
	checksBefore, err := practice.GetCurriculumProgress(dir)
	if err != nil {
		t.Fatal(err)
	}

	self, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	const programs = 4
	errs := make(chan error, programs)
	for n := range programs {
		go func() {
			cmd := exec.Command(self)
			cmd.Env = append(os.Environ(), writerDirEnv+"="+dir, fmt.Sprintf("%s=writer%d", writerNameEnv, n))
			out, err := cmd.CombinedOutput()
			if err != nil {
				err = fmt.Errorf("writer %d: %w: %s", n, err, out)
			}
			errs <- err
		}()
	}
	for range programs {
		if err := <-errs; err != nil {
			t.Error(err)
		}
	}

	const saves = programs * writerSaves
	if items, err := quiz.GetItems(dir, ""); err != nil || len(items) != len(itemsBefore)+saves {
		t.Errorf("got %d questions, want %d (err = %v)", len(items), len(itemsBefore)+saves, err)
	}
	if history, err := practice.GetHistory(dir); err != nil || history["shared"].Attempts != saves {
		t.Errorf("practice record = %+v, want %d attempts (err = %v)", history["shared"], saves, err)
	}
	if checks, err := practice.GetCurriculumProgress(dir); err != nil || len(checks) != len(checksBefore)+saves {
		t.Errorf("got %d checkmarks, want %d (err = %v)", len(checks), len(checksBefore)+saves, err)
	}
}

func TestOnlyOneSaveFromTheSameRevisionWins(t *testing.T) {
	dir := setupCascadeWorkspace(t)
	guide, err := graph.GetGuide(dir, "def_b")
	if err != nil {
		t.Fatal(err)
	}

	const savers = 8
	errs := make([]error, savers)
	var wg sync.WaitGroup
	for n := range savers {
		wg.Go(func() {
			_, errs[n] = graph.SaveGuide(dir, graph.SaveGuideRequest{
				ID: "def_b", Scope: "definition", Body: fmt.Sprintf("version %d", n), BaseRevision: guide.Revision,
			})
		})
	}
	wg.Wait()

	winner := -1
	for n, err := range errs {
		if err == nil && winner < 0 {
			winner = n
		} else if !errors.Is(err, revision.ErrChanged) {
			t.Errorf("save %d: got error %v, want ErrChanged", n, err)
		}
	}
	saved, err := graph.GetGuide(dir, "def_b")
	if err != nil {
		t.Fatal(err)
	}
	if want := fmt.Sprintf("version %d", winner); saved.Body != want {
		t.Errorf("body = %q, want %q", saved.Body, want)
	}
}

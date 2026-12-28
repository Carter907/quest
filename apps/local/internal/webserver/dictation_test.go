package webserver

import (
	"context"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/Carter907/quest/packages/whisper"
)

const testWAV = "RIFF\x04\x00\x00\x00WAVEtalk"

// fakeWhisper stands in for whisper-cli with a shell script. Its arguments are -m <model> -f <recording>. It returns the
// folder that recordings pass through.
func fakeWhisper(t *testing.T, script string) string {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("the stand-in for whisper-cli is a shell script")
	}
	dir, recordings := t.TempDir(), t.TempDir()
	bin, model := filepath.Join(dir, "whisper"), filepath.Join(dir, "model.bin")
	if err := os.WriteFile(bin, []byte("#!/bin/sh\n"+script), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(model, nil, 0o644); err != nil {
		t.Fatal(err)
	}
	t.Setenv("WHISPER_BIN", bin)
	t.Setenv("WHISPER_MODEL", model)
	t.Setenv("TMPDIR", recordings)
	return recordings
}

func record(body io.Reader) func(*http.Request) {
	return func(r *http.Request) { r.Body = io.NopCloser(body) }
}

func checkNoRecordings(t *testing.T, dir string) {
	t.Helper()
	if left, err := os.ReadDir(dir); err != nil || len(left) != 0 {
		t.Errorf("recordings left behind: %v, %v", left, err)
	}
}

func TestDictation(t *testing.T) {
	recordings := fakeWhisper(t, `ls -l "$4" | cut -c1-10; cat "$4"`)
	h := testHandler(t, t.TempDir())
	if status := get[whisper.Status](t, h, "/api/dictation"); !status.Ready {
		t.Errorf("not ready: %+v", status)
	}

	w := send(h, "POST", "/api/dictation", record(strings.NewReader(testWAV)))
	// Only the user can read the recording while it exists.
	if body := w.Body.String(); w.Code != http.StatusOK || !strings.Contains(body, "-rw------- RIFF") || !strings.Contains(body, "WAVEtalk") {
		t.Errorf("got %d %s", w.Code, body)
	}
	checkNoRecordings(t, recordings)

	for name, body := range map[string]string{"empty": "", "short": "RIFF", "another format": "OggS, and then some sound"} {
		if w := send(h, "POST", "/api/dictation", record(strings.NewReader(body))); w.Code != http.StatusBadRequest {
			t.Errorf("%s: got %d %s, want 400", name, w.Code, w.Body)
		}
	}
	tooLong := io.MultiReader(strings.NewReader(testWAV), io.LimitReader(zeros{}, maxRecordingBytes))
	if w := send(h, "POST", "/api/dictation", record(tooLong)); w.Code != http.StatusRequestEntityTooLarge {
		t.Errorf("too long: got %d %s, want 413", w.Code, w.Body)
	}
	checkNoRecordings(t, recordings)
}

type zeros struct{}

func (zeros) Read(p []byte) (int, error) {
	clear(p)
	return len(p), nil
}

func TestDictationProblems(t *testing.T) {
	for name, tt := range map[string]struct {
		script string
		code   int
		want   string
	}{
		"silence": {"echo '[BLANK_AUDIO]'", http.StatusUnprocessableEntity, "No speech"},
		"failure": {"echo 'bad model' >&2; exit 1", http.StatusInternalServerError, "bad model"},
	} {
		t.Run(name, func(t *testing.T) {
			recordings := fakeWhisper(t, tt.script)
			w := send(testHandler(t, t.TempDir()), "POST", "/api/dictation", record(strings.NewReader(testWAV)))
			if w.Code != tt.code || !strings.Contains(w.Body.String(), tt.want) {
				t.Errorf("got %d %s, want %d with %q", w.Code, w.Body, tt.code, tt.want)
			}
			checkNoRecordings(t, recordings)
		})
	}
}

func TestDictationStopsWithThePage(t *testing.T) {
	recordings := fakeWhisper(t, "exec sleep 30")
	ctx, cancel := context.WithTimeout(t.Context(), 200*time.Millisecond)
	defer cancel()
	start := time.Now()
	send(testHandler(t, t.TempDir()), "POST", "/api/dictation", record(strings.NewReader(testWAV)),
		func(r *http.Request) { *r = *r.WithContext(ctx) })
	if took := time.Since(start); took > 10*time.Second {
		t.Errorf("Whisper ran on for %v after the page left", took)
	}
	checkNoRecordings(t, recordings)
}

// Quest often serves a library that came from someone else.
func TestDictationIgnoresWhisperInALibrary(t *testing.T) {
	root := t.TempDir()
	for _, name := range []string{"whisper-cli", "whisper-cli.exe", "ggml-base.en.bin"} {
		if err := os.WriteFile(filepath.Join(root, name), []byte("#!/bin/sh\n"), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	for _, name := range []string{"WHISPER_BIN", "WHISPER_MODEL", "PATH"} {
		t.Setenv(name, "")
	}
	t.Setenv("XDG_CONFIG_HOME", t.TempDir())
	t.Setenv("HOME", t.TempDir())
	t.Chdir(root)
	if status := get[whisper.Status](t, testHandler(t, root), "/api/dictation"); status.BinaryPath != "" || status.ModelPath != "" {
		t.Errorf("found Whisper in the library: %+v", status)
	}
}

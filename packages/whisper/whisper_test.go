package whisper

import (
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func TestCleanTranscript(t *testing.T) {
	raw := "\n  [BLANK_AUDIO]  \n  Hello world. \n\n Second sentence.\n[BLANK_AUDIO]\n"
	if got := cleanTranscript(raw); got != "Hello world. Second sentence." {
		t.Fatalf("unexpected cleaned transcript: %q", got)
	}

	if got := cleanTranscript("  [BLANK_AUDIO] \n "); got != "" {
		t.Fatalf("expected empty string for blank audio, got %q", got)
	}
}

func TestTranscriberDiscoveryFromSetupDir(t *testing.T) {
	tmp := t.TempDir()
	binDir := filepath.Join(tmp, "bin")
	modelDir := filepath.Join(tmp, "models")
	if err := os.MkdirAll(binDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(modelDir, 0o755); err != nil {
		t.Fatal(err)
	}

	binPath := filepath.Join(binDir, whisperBinaryName())
	if err := os.WriteFile(binPath, []byte("#!/bin/sh\necho ok\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	modelPath := filepath.Join(modelDir, "ggml-base.en.bin")
	if err := os.WriteFile(modelPath, []byte("fake-model"), 0o644); err != nil {
		t.Fatal(err)
	}

	t.Setenv("WHISPER_BIN", "")
	t.Setenv("WHISPER_MODEL", "")

	tr := &Transcriber{setupDir: tmp}
	status := tr.Status()
	if !status.Ready {
		t.Fatalf("expected transcriber to be ready, missing: %v", status.Missing)
	}
	if status.BinaryPath != binPath {
		t.Fatalf("expected binary %q, got %q", binPath, status.BinaryPath)
	}
	if status.ModelPath != modelPath {
		t.Fatalf("expected model %q, got %q", modelPath, status.ModelPath)
	}
	if status.ModelName != "ggml-base.en.bin" {
		t.Fatalf("expected model name ggml-base.en.bin, got %q", status.ModelName)
	}
	if status.SetupDir != tmp {
		t.Fatalf("expected setup dir %q, got %q", tmp, status.SetupDir)
	}
}

func TestTranscriberEnvOverride(t *testing.T) {
	tmp := t.TempDir()
	binPath := filepath.Join(tmp, "custom-whisper")
	modelPath := filepath.Join(tmp, "custom.bin")
	if err := os.WriteFile(binPath, []byte("#!/bin/sh\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(modelPath, []byte("model"), 0o644); err != nil {
		t.Fatal(err)
	}

	t.Setenv("WHISPER_BIN", binPath)
	t.Setenv("WHISPER_MODEL", modelPath)

	tr := &Transcriber{setupDir: filepath.Join(tmp, "empty")}
	status := tr.Status()
	if !status.Ready {
		t.Fatalf("expected ready from env vars, missing: %v", status.Missing)
	}
	if status.BinaryPath != binPath || status.ModelPath != modelPath {
		t.Fatalf("env overrides not respected: bin=%q model=%q", status.BinaryPath, status.ModelPath)
	}
}

func TestFindsWhisperOnlyWhereToldTo(t *testing.T) {
	name := whisperBinaryName()
	shared, cwd := t.TempDir(), t.TempDir()
	for _, dir := range []string{shared, cwd} {
		for _, file := range []string{name, "ggml-base.en.bin"} {
			if err := os.WriteFile(filepath.Join(dir, file), []byte("#!/bin/sh\n"), 0o755); err != nil {
				t.Fatal(err)
			}
		}
	}
	t.Setenv("WHISPER_BIN", "")
	t.Setenv("WHISPER_MODEL", "")
	t.Setenv("PATH", "")
	// Quest often runs from a folder of graphs, which may have come from someone else.
	t.Chdir(cwd)

	tr := &Transcriber{setupDir: t.TempDir()}
	if status := tr.Status(); status.Ready || status.BinaryPath != "" || status.ModelPath != "" {
		t.Errorf("used files from the current folder: %+v", status)
	}
	tr.extraDirs = []string{"", shared}
	if status := tr.Status(); status.BinaryPath != filepath.Join(shared, name) {
		t.Errorf("binary = %q, want the one in %q", status.BinaryPath, shared)
	}
}

func TestTranscribe(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("the stand-in for whisper-cli is a shell script")
	}
	dir := t.TempDir()
	bin, model := filepath.Join(dir, "whisper"), filepath.Join(dir, "model.bin")
	if err := os.WriteFile(model, nil, 0o644); err != nil {
		t.Fatal(err)
	}
	t.Setenv("WHISPER_BIN", bin)
	t.Setenv("WHISPER_MODEL", model)
	run := func(script string) (string, error) {
		t.Helper()
		if err := os.WriteFile(bin, []byte("#!/bin/sh\n"+script), 0o755); err != nil {
			t.Fatal(err)
		}
		return NewTranscriber().Transcribe(t.Context(), "talk.wav")
	}

	if text, err := run(`echo " $2 $4 "`); err != nil || text != model+" talk.wav" {
		t.Errorf("got %q, %v", text, err)
	}
	if _, err := run("echo '[BLANK_AUDIO]'"); !errors.Is(err, ErrNoSpeech) {
		t.Errorf("silence: %v, want ErrNoSpeech", err)
	}
	if _, err := run("echo 'bad model' >&2; exit 3"); err == nil || !strings.Contains(err.Error(), "bad model") {
		t.Errorf("failure: %v, want whisper's own message", err)
	}
}

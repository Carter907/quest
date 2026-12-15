package stt

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
)

// Status describes whether whisper-cli and a model file are ready to use.
type Status struct {
	Ready      bool     `json:"ready"`
	BinaryPath string   `json:"binary_path"`
	ModelPath  string   `json:"model_path"`
	ModelName  string   `json:"model_name"`
	SetupDir   string   `json:"setup_dir"`
	Missing    []string `json:"missing"`
}

// TranscribeResult is returned after stopping a recording and transcribing it.
type TranscribeResult struct {
	Text        string  `json:"text"`
	DurationSec float64 `json:"duration_sec"`
}

// Transcriber runs whisper.cpp's whisper-cli binary on WAV files.
type Transcriber struct {
	binaryPath string
	modelPath  string
	setupDir   string
}

// NewTranscriber locates whisper-cli and a GGML model automatically.
func NewTranscriber() *Transcriber {
	t := &Transcriber{
		setupDir: defaultSetupDir(),
	}
	t.Refresh()
	return t
}

// Refresh re-scans standard locations, user config dir, and env vars for whisper-cli and a model.
func (t *Transcriber) Refresh() {
	if t.setupDir == "" {
		t.setupDir = defaultSetupDir()
	}
	t.binaryPath = findBinary(t.setupDir)
	t.modelPath = findModel(t.setupDir)
}

// Status reports the current availability of whisper-cli and the model.
func (t *Transcriber) Status() Status {
	t.Refresh()
	missing := []string{}
	if t.binaryPath == "" {
		missing = append(missing, whisperBinaryName()+" binary")
	}
	if t.modelPath == "" {
		missing = append(missing, "whisper GGML model (e.g. ggml-base.en.bin)")
	}
	modelName := ""
	if t.modelPath != "" {
		modelName = filepath.Base(t.modelPath)
	}
	return Status{
		Ready:      len(missing) == 0,
		BinaryPath: t.binaryPath,
		ModelPath:  t.modelPath,
		ModelName:  modelName,
		SetupDir:   t.setupDir,
		Missing:    missing,
	}
}

// Transcribe runs whisper-cli on the given 16kHz mono WAV file and returns the text.
func (t *Transcriber) Transcribe(ctx context.Context, wavPath string) (string, error) {
	status := t.Status()
	if !status.Ready {
		return "", fmt.Errorf("whisper is not ready; missing: %s", strings.Join(status.Missing, ", "))
	}

	if ctx == nil {
		ctx = context.Background()
	}

	cmd := exec.CommandContext(
		ctx,
		t.binaryPath,
		"-m", t.modelPath,
		"-f", wavPath,
		"--no-timestamps",
		"-np",
	)
	configureCommand(cmd)

	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr

	if err := cmd.Run(); err != nil {
		errMsg := strings.TrimSpace(stderr.String())
		if errMsg != "" {
			return "", fmt.Errorf("whisper-cli failed: %w (%s)", err, errMsg)
		}
		return "", fmt.Errorf("whisper-cli failed: %w", err)
	}

	text := cleanTranscript(stdout.String())
	if text == "" {
		return "", errors.New("no speech detected in recording")
	}
	return text, nil
}

func cleanTranscript(raw string) string {
	lines := strings.Split(raw, "\n")
	var kept []string
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if trimmed == "" || trimmed == "[BLANK_AUDIO]" {
			continue
		}
		kept = append(kept, trimmed)
	}
	return strings.TrimSpace(strings.Join(kept, " "))
}

func whisperBinaryName() string {
	if runtime.GOOS == "windows" {
		return "whisper-cli.exe"
	}
	return "whisper-cli"
}

func defaultSetupDir() string {
	if cfgDir, err := os.UserConfigDir(); err == nil && cfgDir != "" {
		return filepath.Join(cfgDir, "qst-studio", "stt")
	}
	if home, err := os.UserHomeDir(); err == nil && home != "" {
		return filepath.Join(home, ".qst-studio", "stt")
	}
	return ""
}

func candidateDirs(setupDir string) []string {
	var dirs []string
	seen := map[string]bool{}
	add := func(d string) {
		if d == "" {
			return
		}
		clean := filepath.Clean(d)
		if !seen[clean] {
			seen[clean] = true
			dirs = append(dirs, clean)
		}
	}

	add(setupDir)
	if cwd, err := os.Getwd(); err == nil {
		add(cwd)
	}
	if exe, err := os.Executable(); err == nil {
		exeDir := filepath.Dir(exe)
		add(exeDir)
		// Handle Wails dev/build output inside build/bin/
		add(filepath.Join(exeDir, "..", ".."))
	}
	return dirs
}

func findBinary(setupDir string) string {
	if envBin := strings.TrimSpace(os.Getenv("WHISPER_BIN")); envBin != "" {
		if isExecutableFile(envBin) {
			return envBin
		}
	}

	binName := whisperBinaryName()
	relCandidates := []string{
		binName,
		filepath.Join("bin", binName),
		filepath.Join("third_party", "whisper.cpp", "build", "bin", binName),
	}
	for _, base := range candidateDirs(setupDir) {
		for _, rel := range relCandidates {
			full := filepath.Join(base, rel)
			if isExecutableFile(full) {
				return full
			}
		}
	}

	if pathBin, err := exec.LookPath(binName); err == nil {
		return pathBin
	}
	return ""
}

func findModel(setupDir string) string {
	if envModel := strings.TrimSpace(os.Getenv("WHISPER_MODEL")); envModel != "" {
		if isRegularFile(envModel) {
			return envModel
		}
	}

	modelDirs := []string{
		"models",
		".",
		filepath.Join("third_party", "whisper.cpp", "models"),
	}
	preferred := []string{
		"ggml-base.en.bin",
		"ggml-base.bin",
		"ggml-small.en.bin",
		"ggml-tiny.en.bin",
	}

	for _, base := range candidateDirs(setupDir) {
		for _, relDir := range modelDirs {
			dir := filepath.Join(base, relDir)
			for _, name := range preferred {
				full := filepath.Join(dir, name)
				if isRegularFile(full) {
					return full
				}
			}
			// Fall back to any ggml .bin model in the directory.
			entries, err := os.ReadDir(dir)
			if err != nil {
				continue
			}
			for _, entry := range entries {
				if !entry.IsDir() && strings.HasSuffix(entry.Name(), ".bin") {
					return filepath.Join(dir, entry.Name())
				}
			}
		}
	}

	return ""
}

func isExecutableFile(path string) bool {
	info, err := os.Stat(path)
	if err != nil || info.IsDir() {
		return false
	}
	if runtime.GOOS == "windows" {
		return true
	}
	return info.Mode()&0o111 != 0
}

func isRegularFile(path string) bool {
	info, err := os.Stat(path)
	return err == nil && !info.IsDir()
}

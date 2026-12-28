// Package whisper turns recordings into text with whisper.cpp, which runs offline and is installed separately.
package whisper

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

// ErrNoSpeech means that Whisper found no words in a recording.
var ErrNoSpeech = errors.New("no speech detected in recording")

// Transcriber runs whisper.cpp's whisper-cli binary on WAV files. It's safe to use from several goroutines.
type Transcriber struct {
	setupDir  string
	extraDirs []string
}

// NewTranscriber looks for whisper-cli and a model in the user's config folder, and in extraDirs. It runs the
// whisper-cli it finds, so never pass a folder that someone else may have filled, such as a downloaded graph.
func NewTranscriber(extraDirs ...string) *Transcriber {
	return &Transcriber{setupDir: defaultSetupDir(), extraDirs: extraDirs}
}

// Status looks again each time, so it notices a Whisper that was installed since.
func (t *Transcriber) Status() Status {
	dirs := t.dirs()
	binaryPath, modelPath := findBinary(dirs), findModel(dirs)
	missing := []string{}
	if binaryPath == "" {
		missing = append(missing, whisperBinaryName()+" binary")
	}
	modelName := ""
	if modelPath == "" {
		missing = append(missing, "whisper GGML model (e.g. ggml-base.en.bin)")
	} else {
		modelName = filepath.Base(modelPath)
	}
	return Status{
		Ready:      len(missing) == 0,
		BinaryPath: binaryPath,
		ModelPath:  modelPath,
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

	cmd := exec.CommandContext(
		ctx,
		status.BinaryPath,
		"-m", status.ModelPath,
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
		return "", ErrNoSpeech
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

func (t *Transcriber) dirs() []string {
	var dirs []string
	for _, dir := range append([]string{t.setupDir}, t.extraDirs...) {
		if dir != "" {
			dirs = append(dirs, dir)
		}
	}
	return dirs
}

func findBinary(dirs []string) string {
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
	for _, base := range dirs {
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

func findModel(dirs []string) string {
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

	for _, base := range dirs {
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

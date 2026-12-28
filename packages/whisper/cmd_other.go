//go:build !windows

package whisper

import "os/exec"

func configureCommand(_ *exec.Cmd) {}

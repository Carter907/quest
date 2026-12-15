//go:build !windows

package stt

import "os/exec"

func configureCommand(_ *exec.Cmd) {}

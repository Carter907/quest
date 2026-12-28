// Package revision detects a save that is based on an outdated copy of a file.
package revision

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
)

// ErrChanged means the content was changed after the caller read it. Read it again before saving.
var ErrChanged = errors.New("changed after it was read, so nothing was saved")

// Of returns a short value that identifies this exact content.
func Of(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:16])
}

// Check returns ErrChanged if base isn't the current revision. An empty base skips the check. Hold the graph's lock from
// reading current until the save is done.
func Check(base string, current string) error {
	if base != "" && base != current {
		return ErrChanged
	}
	return nil
}

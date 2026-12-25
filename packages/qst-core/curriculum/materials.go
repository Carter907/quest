package curriculum

import (
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

var allowedMaterialExts = map[string]bool{
	".pdf":  true,
	".md":   true,
	".html": true,
	".htm":  true,
	".txt":  true,
	".png":  true,
	".svg":  true,
	".jpg":  true,
	".jpeg": true,
}

// IsWithinDir reports whether targetPath is baseDir or lies below it. It compares paths only:
// resolve symlinks in both first if they matter.
func IsWithinDir(baseDir, targetPath string) bool {
	rel, err := filepath.Rel(baseDir, targetPath)
	if err != nil {
		return false
	}
	if rel == "." {
		return true
	}
	return rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator))
}

// resolveWorkspacePath checks that relPath stays inside dirPath and exists on disk.
func resolveWorkspacePath(dirPath string, relPath string) (string, error) {
	if strings.TrimSpace(dirPath) == "" {
		return "", fmt.Errorf("workspace directory is empty")
	}
	cleaned := strings.TrimSpace(relPath)
	if cleaned == "" {
		return "", fmt.Errorf("relative path is empty")
	}
	if filepath.IsAbs(cleaned) || strings.HasPrefix(cleaned, "/") || strings.HasPrefix(cleaned, "\\") {
		return "", fmt.Errorf("absolute paths are not permitted: %q", relPath)
	}

	slashNorm := strings.ReplaceAll(cleaned, "\\", "/")
	if slices.Contains(strings.Split(slashNorm, "/"), "..") {
		return "", fmt.Errorf("path traversal is not permitted: %q", relPath)
	}

	rootReal, err := filepath.EvalSymlinks(filepath.Clean(dirPath))
	if err != nil {
		return "", fmt.Errorf("failed to resolve workspace root: %w", err)
	}
	candidate := filepath.Join(rootReal, filepath.FromSlash(slashNorm))
	targetReal, err := filepath.EvalSymlinks(candidate)
	if err != nil {
		return "", err
	}
	if !IsWithinDir(rootReal, targetReal) {
		return "", fmt.Errorf("path escapes workspace boundary: %q", relPath)
	}
	return targetReal, nil
}

// ValidateMaterialPath validates that relPath points to an existing regular file
// strictly inside <dirPath>/.materials/ or <dirPath>/.references/ with an allowlisted extension.
func ValidateMaterialPath(dirPath string, relPath string) (string, error) {
	return ValidateMaterialPathWithExts(dirPath, relPath, allowedMaterialExts)
}

// ValidateMaterialPathWithExts validates that relPath points to an existing regular file
// strictly inside <dirPath>/.materials/ or <dirPath>/.references/ whose extension is in allowedExts.
func ValidateMaterialPathWithExts(dirPath string, relPath string, allowedExts map[string]bool) (string, error) {
	targetReal, err := resolveWorkspacePath(dirPath, relPath)
	if err != nil {
		return "", err
	}

	info, err := os.Stat(targetReal)
	if err != nil {
		return "", err
	}
	if info.IsDir() {
		return "", fmt.Errorf("material path must be a file, not a directory: %q", relPath)
	}

	ext := strings.ToLower(filepath.Ext(targetReal))
	if !allowedExts[ext] {
		return "", fmt.Errorf("unsupported material file extension %q", ext)
	}

	rootReal, err := filepath.EvalSymlinks(filepath.Clean(dirPath))
	if err != nil {
		return "", err
	}

	allowedRoots := []string{
		filepath.Join(rootReal, ".materials"),
		filepath.Join(rootReal, ".references"),
	}
	permitted := false
	for _, ar := range allowedRoots {
		if arReal, err := filepath.EvalSymlinks(ar); err == nil {
			if IsWithinDir(arReal, targetReal) {
				permitted = true
				break
			}
		}
	}
	if !permitted {
		return "", fmt.Errorf("material path must reside inside .materials/ or .references/: %q", relPath)
	}
	return targetReal, nil
}

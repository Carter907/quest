package bundle

import (
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

var (
	// Matches Markdown image syntax: ![alt](target "optional title")
	mdImageRe = regexp.MustCompile(`(!\[[^\]]*\]\()([^)\s]+)(\s+"[^"]*")?(\))`)
	// Matches HTML <img ... src="..."> attributes
	htmlImgSrcRe = regexp.MustCompile(`(?i)(<img\b[^>]*\bsrc=)(["'])([^"']+)(["'])`)
)

type mediaCollector struct {
	workspaceRoot string
	files         map[string][]byte // bundle-relative path (e.g. "media/images/fig1.png") -> bytes
	warnings      []string
}

func newMediaCollector(workspaceRoot string) *mediaCollector {
	return &mediaCollector{
		workspaceRoot: workspaceRoot,
		files:         make(map[string][]byte),
	}
}

func isExternalOrSpecialURL(raw string) bool {
	s := strings.TrimSpace(raw)
	if s == "" || strings.HasPrefix(s, "#") || strings.HasPrefix(s, "//") || strings.HasPrefix(s, "/data/") {
		return true
	}
	lower := strings.ToLower(s)
	for _, prefix := range []string{"http://", "https://", "data:", "mailto:", "tel:"} {
		if strings.HasPrefix(lower, prefix) {
			return true
		}
	}
	return false
}

// rewriteMarkdownMedia scans markdown text for local image references relative to sourceDir,
// copies discovered workspace files into the collector under media/<rel>, and rewrites URLs
// to /data/media/<rel>.
func (mc *mediaCollector) rewriteMarkdownMedia(text string, sourceDir string) string {
	if text == "" {
		return text
	}

	resolveAndRegister := func(rawTarget string) (string, bool) {
		trimmed := strings.TrimSpace(rawTarget)
		trimmed = strings.TrimPrefix(trimmed, "<")
		trimmed = strings.TrimSuffix(trimmed, ">")
		if isExternalOrSpecialURL(trimmed) {
			return rawTarget, false
		}

		// Split off optional query/fragment
		pathPart := trimmed
		suffix := ""
		if idx := strings.IndexAny(trimmed, "?#"); idx >= 0 {
			pathPart = trimmed[:idx]
			suffix = trimmed[idx:]
		}
		if decoded, err := url.PathUnescape(pathPart); err == nil {
			pathPart = decoded
		}

		var candidate string
		if strings.HasPrefix(pathPart, "/") {
			candidate = filepath.Join(mc.workspaceRoot, filepath.FromSlash(strings.TrimPrefix(pathPart, "/")))
		} else {
			candidate = filepath.Join(sourceDir, filepath.FromSlash(pathPart))
		}
		candidate = filepath.Clean(candidate)

		// Ensure candidate does not escape workspaceRoot.
		relToRoot, ok := relWithin(mc.workspaceRoot, candidate)
		if !ok {
			mc.warnings = append(mc.warnings, fmt.Sprintf("skipped media path escaping workspace: %q", rawTarget))
			return rawTarget, false
		}

		// The lexical check above does not see symlinks, so repeat it on the resolved paths.
		targetReal, err := filepath.EvalSymlinks(candidate)
		if err != nil {
			return rawTarget, false
		}
		rootReal, err := filepath.EvalSymlinks(mc.workspaceRoot)
		if err != nil {
			mc.warnings = append(mc.warnings, fmt.Sprintf("skipped media %q: failed to resolve workspace root: %v", rawTarget, err))
			return rawTarget, false
		}
		if _, ok := relWithin(rootReal, targetReal); !ok {
			mc.warnings = append(mc.warnings, fmt.Sprintf("skipped media path escaping workspace: %q", rawTarget))
			return rawTarget, false
		}

		info, err := os.Stat(targetReal)
		if err != nil || info.IsDir() {
			return rawTarget, false
		}

		bundleRel := "media/" + filepath.ToSlash(relToRoot)
		if _, exists := mc.files[bundleRel]; !exists {
			data, readErr := os.ReadFile(targetReal)
			if readErr != nil {
				mc.warnings = append(mc.warnings, fmt.Sprintf("failed to read media %q: %v", relToRoot, readErr))
				return rawTarget, false
			}
			mc.files[bundleRel] = data
		}

		return "/data/" + encodePathSegments(bundleRel) + suffix, true
	}

	out := mdImageRe.ReplaceAllStringFunc(text, func(match string) string {
		sub := mdImageRe.FindStringSubmatch(match)
		if len(sub) < 5 {
			return match
		}
		rewritten, ok := resolveAndRegister(sub[2])
		if !ok {
			return match
		}
		return sub[1] + rewritten + sub[3] + sub[4]
	})

	out = htmlImgSrcRe.ReplaceAllStringFunc(out, func(match string) string {
		sub := htmlImgSrcRe.FindStringSubmatch(match)
		if len(sub) < 5 {
			return match
		}
		rewritten, ok := resolveAndRegister(sub[3])
		if !ok {
			return match
		}
		return sub[1] + sub[2] + rewritten + sub[4]
	})

	return out
}

// relWithin returns target relative to root, or false if target lies outside root.
func relWithin(root, target string) (string, bool) {
	rel, err := filepath.Rel(root, target)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return "", false
	}
	return rel, true
}

func encodePathSegments(slashPath string) string {
	parts := strings.Split(slashPath, "/")
	for i, p := range parts {
		parts[i] = url.PathEscape(p)
	}
	return strings.Join(parts, "/")
}

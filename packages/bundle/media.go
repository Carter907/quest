package bundle

import (
	"errors"
	"fmt"
	"html"
	"io/fs"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
)

var (
	// Matches a Markdown image: ![alt](target "optional title"). The target can be in <angle brackets>.
	mdImageRe = regexp.MustCompile(`(!\[(?:\\.|[^\[\]\\]|\[[^\[\]]*\])*\]\(\s*)(<[^<>\n]*>|(?:[^\s()<>]|\([^\s()]*\))+)((?:\s+(?:"[^"]*"|'[^']*'|\([^()]*\)))?\s*\))`)
	// Matches an HTML image up to the end of its src, as rewriteImageSources does in packages/qst-ui/src/markdown.ts.
	htmlImgSrcRe = regexp.MustCompile(`(?i)(<img\b(?:[^>"']|"[^"]*"|'[^']*')*?\ssrc\s*=\s*)("[^"]*"|'[^']*')`)
	// Matches the start or end of a fenced code block, which can be inside a list or quote.
	fenceRe     = regexp.MustCompile("^[ \t>]*(?:[-*+][ \t]+|[0-9]+[.)][ \t]+)?[ \t]*(`{3,}|~{3,})(.*)$")
	backticksRe = regexp.MustCompile("`+")
	dotNameRe   = regexp.MustCompile(`^_*\.`)
)

// publishedImageExtensions are the pictures that quest serve shows, as imageTypes in files.go of its web server lists
// them. No other file is copied for an image link, which could name the reader's notes or saved progress.
var publishedImageExtensions = map[string]bool{
	".avif": true,
	".gif":  true,
	".jpeg": true,
	".jpg":  true,
	".png":  true,
	".svg":  true,
	".webp": true,
}

type mediaCollector struct {
	workspaceRoot string
	files         map[string][]byte // bundle-relative path (e.g. "media/images/fig1.png") -> bytes
	images        map[string]string // the same images, as CompiledBundle.Images lists them
	warnings      []string
}

func newMediaCollector(workspaceRoot string) *mediaCollector {
	return &mediaCollector{
		workspaceRoot: workspaceRoot,
		files:         make(map[string][]byte),
		images:        make(map[string]string),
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

// warn reports a problem with a file that where names, once.
func (mc *mediaCollector) warn(where string, format string, args ...any) {
	warning := where + ": " + fmt.Sprintf(format, args...)
	if !slices.Contains(mc.warnings, warning) {
		mc.warnings = append(mc.warnings, warning)
	}
}

// rewriteMarkdownMedia copies the images in a Markdown text into the collector and points the text at the copies, under
// /data/media/. It resolves them relative to sourceDir, and leaves code samples alone. Warnings start with where.
func (mc *mediaCollector) rewriteMarkdownMedia(text string, sourceDir string, where string) string {
	text = replaceOutsideCode(text, mdImageRe, func(sub []string) string {
		target := strings.TrimSuffix(strings.TrimPrefix(sub[2], "<"), ">")
		if copied, ok := mc.collect(target, sourceDir, where); ok {
			return sub[1] + copied + sub[3]
		}
		return sub[0]
	})
	return replaceOutsideCode(text, htmlImgSrcRe, func(sub []string) string {
		target := html.UnescapeString(sub[2][1 : len(sub[2])-1])
		if copied, ok := mc.collect(target, sourceDir, where); ok {
			return sub[1] + `"` + html.EscapeString(copied) + `"`
		}
		return sub[0]
	})
}

// collect copies the image that target names, and returns the copy's address. It returns false for an address on another
// site, and for an image that can't be copied.
func (mc *mediaCollector) collect(target string, sourceDir string, where string) (string, bool) {
	trimmed := strings.TrimSpace(target)
	if isExternalOrSpecialURL(trimmed) {
		return "", false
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
		mc.warn(where, "image %q is outside the graph, so it was left out", target)
		return "", false
	}

	imagePath := filepath.ToSlash(relToRoot)
	if _, seen := mc.images[imagePath]; !seen {
		mc.images[imagePath] = ""
	}

	// The lexical check above does not see symlinks, so repeat it on the resolved paths.
	targetReal, err := filepath.EvalSymlinks(candidate)
	if errors.Is(err, fs.ErrNotExist) {
		mc.warn(where, "image %q doesn't exist", target)
		return "", false
	} else if err != nil {
		mc.warn(where, "image %q can't be read: %v", target, err)
		return "", false
	}
	rootReal, err := filepath.EvalSymlinks(mc.workspaceRoot)
	if err != nil {
		mc.warn(where, "image %q can't be read: %v", target, err)
		return "", false
	}
	if _, ok := relWithin(rootReal, targetReal); !ok {
		mc.warn(where, "image %q is outside the graph, so it was left out", target)
		return "", false
	}

	info, err := os.Stat(targetReal)
	if err != nil {
		mc.warn(where, "image %q can't be read: %v", target, err)
		return "", false
	}
	if !info.Mode().IsRegular() {
		mc.warn(where, "image %q isn't a file", target)
		return "", false
	}

	// Check the link's own name and the file it leads to, so that a link named like a picture can't publish another file.
	for _, name := range []string{candidate, targetReal} {
		if !publishedImageExtensions[strings.ToLower(filepath.Ext(name))] {
			mc.warn(where, "image %q isn't a kind of picture that can be published, so it was left out", target)
			return "", false
		}
	}

	bundleRel := "media/" + visiblePath(imagePath)
	if _, exists := mc.files[bundleRel]; !exists {
		data, err := os.ReadFile(targetReal)
		if err != nil {
			mc.warn(where, "image %q can't be read: %v", target, err)
			return "", false
		}
		mc.files[bundleRel] = data
		mc.images[imagePath] = bundleRel
	}
	return "/data/" + encodePathSegments(bundleRel) + suffix, true
}

// visiblePath renames folders and files that start with a dot, such as .materials to _.materials, because some hosts
// don't serve them. Names that already look renamed get another underscore, so two files never share a path.
func visiblePath(slashPath string) string {
	parts := strings.Split(slashPath, "/")
	for i, part := range parts {
		if dotNameRe.MatchString(part) {
			parts[i] = "_" + part
		}
	}
	return strings.Join(parts, "/")
}

// replaceOutsideCode passes each match that isn't in a Markdown code sample through replace, which gets its groups.
func replaceOutsideCode(text string, re *regexp.Regexp, replace func(sub []string) string) string {
	matches := re.FindAllStringSubmatchIndex(text, -1)
	if matches == nil {
		return text
	}
	code := CodeRanges(text)
	var out strings.Builder
	last := 0
	for _, m := range matches {
		if slices.ContainsFunc(code, func(r [2]int) bool { return r[0] <= m[0] && m[0] < r[1] }) {
			continue
		}
		sub := make([]string, len(m)/2)
		for i := range sub {
			sub[i] = text[m[2*i]:m[2*i+1]]
		}
		out.WriteString(text[last:m[0]])
		out.WriteString(replace(sub))
		last = m[1]
	}
	out.WriteString(text[last:])
	return out.String()
}

// CodeRanges finds the fenced code blocks and code spans in a Markdown text, as pairs of start and end offsets.
func CodeRanges(text string) [][2]int {
	var ranges [][2]int
	fence, fenceStart := "", 0
	paragraph := 0 // where the text since the last blank line or code block starts
	endParagraph := func(end int) {
		ranges = append(ranges, codeSpans(text[paragraph:end], paragraph)...)
	}
	start := 0
	for line := range strings.Lines(text) {
		end := start + len(line)
		m := fenceRe.FindStringSubmatch(strings.TrimRight(line, "\r\n"))
		switch {
		case fence != "":
			if m != nil && strings.HasPrefix(m[1], fence) && strings.TrimSpace(m[2]) == "" {
				ranges = append(ranges, [2]int{fenceStart, end})
				fence, paragraph = "", end
			}
		case m != nil && (m[1][0] == '~' || !strings.Contains(m[2], "`")):
			endParagraph(start)
			fence, fenceStart = m[1], start
		case strings.TrimSpace(line) == "":
			endParagraph(start)
			paragraph = end
		}
		start = end
	}
	if fence != "" {
		return append(ranges, [2]int{fenceStart, len(text)})
	}
	endParagraph(len(text))
	return ranges
}

// codeSpans finds text between two runs of the same number of backticks in one paragraph, which starts at offset.
func codeSpans(paragraph string, offset int) [][2]int {
	var spans [][2]int
	runs := backticksRe.FindAllStringIndex(paragraph, -1)
	for i := 0; i < len(runs); i++ {
		open := runs[i]
		if open[0] > 0 && paragraph[open[0]-1] == '\\' {
			open[0]++ // the first one is escaped
		}
		for j := i + 1; j < len(runs) && open[0] < open[1]; j++ {
			if runs[j][1]-runs[j][0] == open[1]-open[0] {
				spans = append(spans, [2]int{offset + open[0], offset + runs[j][1]})
				i = j
				break
			}
		}
	}
	return spans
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

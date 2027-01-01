package publish

import (
	"html"
	"regexp"
	"slices"
	"strings"

	"github.com/Carter907/quest/packages/bundle"
)

// These follow Marked, which packages/qst-ui/src/markdown.ts uses. Where it's unclear how Marked would read a text, they
// find an image that it wouldn't show rather than miss one that it would.
var (
	// Matches [label]: address at the start of a line, which can be in a list or quote. The address can be on the next line.
	definitionRe = regexp.MustCompile(`^(?:[ \t>]|[-*+][ \t]|[0-9]+[.)][ \t])*\[((?:\\.|[^\[\]\\])+)\]:[ \t]*(?:\n[ \t>]*)?(<[^<>\n]*>|[^<\s]\S*)`)
	labelRe      = regexp.MustCompile(`^\[((?:\\.|[^\[\]\\])+)\]`)
	// Matches the rest of ![alt](address "title") after the address.
	imageEndRe = regexp.MustCompile(`^(?:\s+(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\((?:\\.|[^()\\])*\)))?\s*\)`)
	// Matches an HTML image, up to the end of the tag.
	htmlImageRe = regexp.MustCompile(`(?i)<img\b(?:[^>"']|"[^"]*"|'[^']*')*`)
	htmlSrcRe   = regexp.MustCompile(`(?i)\bsrc\s*=\s*("[^"]*"|'[^']*'|[^\s>"']+)`)
	// Matches an image, or the style of a shape, in a Mermaid diagram.
	mermaidImageRe = regexp.MustCompile(`(?i)(?:\bimg\s*:|\bsrc\s*=|\burl\()[\s"'\\]*((?:[a-z][a-z0-9+.-]*:)?//[^\s"'<>)}]*)`)
	mermaidRe      = regexp.MustCompile("(?is)(?:`{3,}|~{3,})[ \t]*mermaid\\b(.*?)(?:```|~~~|\\z)")
	// Matches the line that opens a fenced code block, with its indentation and the marks of any list or quote.
	openingFenceRe = regexp.MustCompile("^([ \t>]*(?:[-*+][ \t]+|[0-9]+[.)][ \t]+)?[ \t]*)(~{3,}|`{3,})[^`]*$")
	blankLineRe    = regexp.MustCompile(`\n[ \t>\r]*\n`)
	htmlLineRe     = regexp.MustCompile(`(?m)^[ \t>]*<`)
	leadingRe      = regexp.MustCompile(`^[ \t>]*`)
	lineStartRe    = regexp.MustCompile(`\n[ \t>]*`)
	escapedRe      = regexp.MustCompile(`\\([[:punct:]])`)
	schemeRe       = regexp.MustCompile(`^[a-z][a-z0-9+.-]*:`)
)

// findImages returns the addresses of images on other websites in a Markdown text, and whether it has HTML images. It
// leaves out images in code samples, but not those in Mermaid diagrams. Set inline for a text that can be shown as a
// single line, such as a question's choice, where ~~~ doesn't start a code sample.
func findImages(text string, inline bool) (remote []string, hasHTML bool) {
	add := func(address string) {
		if !slices.Contains(remote, address) {
			remote = append(remote, address)
		}
	}
	code := codeFinder{text, inline, bundle.CodeRanges(text)}

	addresses := make(map[string][]string) // from definitions, by label
	start := 0
	for line := range strings.Lines(text) {
		if m := definitionRe.FindStringSubmatch(text[start:]); m != nil && !code.holds(start+strings.IndexByte(line, '[')) {
			label := normalizeLabel(m[1])
			addresses[label] = append(addresses[label], withoutAngles(m[2]))
		}
		start += len(line)
	}

	for i := 0; i < len(text); i++ {
		if !strings.HasPrefix(text[i:], "![") || escaped(text, i) || code.holds(i) {
			continue
		}
		// A bracket in a code span doesn't end the description. Try both ways, because it's unclear what is a code span.
		rest, _, _ := strings.Cut(text[i+2:], "\n\n")
		for _, spans := range [][][2]int{nil, bundle.CodeRanges(rest)} {
			end := closingBracket(rest, spans)
			if end < 0 {
				continue
			}
			for _, address := range imageAddresses(rest[:end], text[i+2+end+1:], addresses) {
				if isRemote(address) {
					add(address)
				}
			}
		}
	}

	for _, m := range htmlImageRe.FindAllStringIndex(text, -1) {
		if code.holds(m[0]) {
			continue
		}
		hasHTML = true
		for _, src := range htmlSrcRe.FindAllStringSubmatch(text[m[0]:m[1]], -1) {
			if address := strings.Trim(src[1], `"'`); isRemote(address) {
				add(address)
			}
		}
	}
	for _, diagram := range mermaidRe.FindAllStringSubmatch(text, -1) {
		for _, m := range mermaidImageRe.FindAllStringSubmatch(diagram[1], -1) {
			add(m[1])
		}
	}
	return remote, hasHTML
}

// imageAddresses returns what an image can show, given its description, the text after that, and the definitions.
func imageAddresses(description, rest string, defined map[string][]string) (found []string) {
	if strings.HasPrefix(rest, "(") {
		address, after := readAddress(strings.TrimLeft(rest[1:], " \t\r\n"))
		if end := imageEndRe.FindString(after); end != "" || isRemote(address) {
			found = append(found, address)
			// The start of a table, for example, can end the image before its second line.
			if inOneLine := end != "" && !strings.Contains(rest[:len(rest)-len(after)+len(end)], "\n"); inOneLine {
				return found
			}
		}
	}
	if m := labelRe.FindStringSubmatch(rest); m != nil {
		if addresses := defined[normalizeLabel(m[1])]; addresses != nil {
			return append(found, addresses...)
		}
	}
	return append(found, defined[normalizeLabel(description)]...)
}

// readAddress splits a text after an address that can be in <angle brackets> or have pairs of parentheses.
func readAddress(text string) (address, rest string) {
	if strings.HasPrefix(text, "<") {
		if end := strings.IndexAny(text, ">\n"); end > 0 && text[end] == '>' {
			return text[1:end], text[end+1:]
		}
	}
	depth := 0
	for i := 0; i < len(text); i++ {
		switch text[i] {
		case '\\':
			i++
		case '(':
			depth++
		case ')':
			if depth--; depth < 0 {
				return text[:i], text[i:]
			}
		case ' ', '\t', '\r', '\n':
			return text[:i], text[i:]
		}
	}
	return text, ""
}

func withoutAngles(address string) string {
	return strings.TrimSuffix(strings.TrimPrefix(address, "<"), ">")
}

// closingBracket finds the bracket that ends an image's description, leaving out those in code spans. It returns -1 if
// there is none.
func closingBracket(text string, spans [][2]int) int {
	depth := 0
	for i := 0; i < len(text); i++ {
		if n := slices.IndexFunc(spans, func(span [2]int) bool { return span[0] == i }); n >= 0 {
			i = spans[n][1] - 1
			continue
		}
		switch text[i] {
		case '\\':
			i++
		case '[':
			depth++
		case ']':
			if depth--; depth < 0 {
				return i
			}
		}
	}
	return -1
}

func normalizeLabel(label string) string {
	label = lineStartRe.ReplaceAllString(label, " ")
	return strings.ToLower(strings.Join(strings.Fields(label), " "))
}

// escaped reports whether a backslash before i makes the character there plain text.
func escaped(text string, i int) bool {
	before := text[:i]
	return (len(before)-len(strings.TrimRight(before, `\`)))%2 == 1
}

// isRemote reports whether a browser would load an address in Markdown or HTML from another website. Addresses with a
// scheme count, apart from data:, which has the image in the address itself.
func isRemote(address string) bool {
	address = html.UnescapeString(escapedRe.ReplaceAllString(address, "$1"))
	address = strings.NewReplacer("\t", "", "\n", "", "\r", "", `\`, "/").Replace(address)
	address = strings.ToLower(strings.TrimSpace(address))
	return strings.HasPrefix(address, "//") || schemeRe.MatchString(address) && !strings.HasPrefix(address, "data:")
}

// codeFinder knows where the code samples in a Markdown text are.
type codeFinder struct {
	text   string
	inline bool
	ranges [][2]int
}

// holds reports whether Marked surely reads the character at i as code. bundle.CodeRanges doesn't know where a list,
// quote, heading or link ends, so what it finds can be wrong.
func (c codeFinder) holds(i int) bool {
	start, end, ok := rangeAt(c.ranges, i)
	if !ok {
		return false
	}
	if c.inline {
		// Without paragraphs, a code span can go past a blank line, so a backtick far above can change what is code.
		if _, _, ok := rangeAt(bundle.CodeRanges(strings.ReplaceAll(c.text, "\n", " ")), i); !ok {
			return false
		}
	}
	if opening := openingFenceRe.FindStringSubmatch(lineAt(c.text, start)); opening != nil && (start == 0 || c.text[start-1] == '\n') {
		if c.inline && opening[2][0] == '~' {
			return false
		}
		// An HTML block lasts until a blank line, so a fence in one means nothing.
		before := c.text[:start]
		if blank := blankLineRe.FindAllStringIndex(before, -1); blank != nil {
			before = before[blank[len(blank)-1][1]:]
		}
		return !htmlLineRe.MatchString(before) && isFenced(c.text[start:end], opening[1], opening[2])
	}
	// Trust a code span only if it's in one line, whatever the lines around it are.
	lineStart := strings.LastIndexByte(c.text[:i], '\n') + 1
	line := lineAt(c.text, lineStart)
	start, end, ok = rangeAt(bundle.CodeRanges(line), i-lineStart)
	// Marked takes a backtick after ~ as text, and one after another backtick only starts a code span together with it. A
	// backtick in the brackets of a link or image can't start a code span that goes past them.
	return ok && (start == 0 || line[start-1] != '~' && line[start-1] != '`') && closingBracket(line[start:end], nil) < 0
}

func rangeAt(ranges [][2]int, i int) (start, end int, ok bool) {
	n := slices.IndexFunc(ranges, func(r [2]int) bool { return r[0] <= i && i < r[1] })
	if n < 0 {
		return 0, 0, false
	}
	return ranges[n][0], ranges[n][1], true
}

// isFenced reports whether a block of code ends with the same fence that opened it, and every line of it is in the same
// list or quote. container is what comes before the opening fence.
func isFenced(block, container, fence string) bool {
	quotes := strings.Count(container, ">")
	lines := strings.Split(strings.TrimRight(block, " \t\r\n"), "\n")
	for n, line := range lines[1:] {
		leading := leadingRe.FindString(line)
		if quotes == 0 {
			leading = leading[:len(leading)-len(strings.TrimLeft(leading, " \t"))]
		}
		blank := quotes == 0 && strings.TrimSpace(line) == ""
		if !blank && (width(leading) < width(container) || strings.Count(leading, ">") < quotes) {
			return false
		}
		if n == len(lines)-2 {
			return width(leading) < width(container)+4 && strings.TrimSpace(line[len(leading):]) == fence
		}
	}
	return false
}

func lineAt(text string, start int) string {
	line, _, _ := strings.Cut(text[start:], "\n")
	return line
}

func width(indent string) int {
	return len(strings.ReplaceAll(indent, "\t", "    "))
}

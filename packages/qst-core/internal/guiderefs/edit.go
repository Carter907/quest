// Package guiderefs renames and removes guides and quizzes in the files that name them, quizzes and curriculums, and
// sets the ids of those files.
//
// It changes only the text that has to change. If a file's layout doesn't allow that, it writes the whole file again,
// which keeps comments but not blank lines or indentation.
package guiderefs

import (
	"bytes"
	"cmp"
	"encoding/json"
	"errors"
	"slices"
	"strings"

	"github.com/Carter907/quest/packages/qst-core/internal/studyfile"

	"gopkg.in/yaml.v3"
)

// Field returns the value of a mapping's key, or nil if there isn't one.
func Field(mapping *yaml.Node, key string) *yaml.Node {
	if mapping == nil || mapping.Kind != yaml.MappingNode {
		return nil
	}
	for i := 0; i+1 < len(mapping.Content); i += 2 {
		if mapping.Content[i].Value == key {
			return mapping.Content[i+1]
		}
	}
	return nil
}

// Entries returns the entries of a list, or nil if the node isn't one.
func Entries(list *yaml.Node) []*yaml.Node {
	if list == nil || list.Kind != yaml.SequenceNode {
		return nil
	}
	return list.Content
}

// file is a YAML file and the nodes parsed from it, which say where each value is written.
type file struct {
	content []byte
	lines   []int // where each line starts
	doc     yaml.Node
}

func parse(content []byte) (*file, error) {
	f := &file{content: content, lines: []int{0}}
	if err := yaml.Unmarshal(content, &f.doc); err != nil {
		return nil, err
	}
	for i, c := range content {
		if c == '\n' {
			f.lines = append(f.lines, i+1)
		}
	}
	return f, nil
}

// root returns the file's top value, or nil if the file is empty.
func (f *file) root() *yaml.Node {
	if len(f.doc.Content) == 0 {
		return nil
	}
	return f.doc.Content[0]
}

// save returns edited if it holds the data in f.doc, which the caller has changed to what the file should say. If it
// doesn't, or is nil because the text couldn't be edited, save writes the whole file again.
func (f *file) save(edited []byte) ([]byte, error) {
	if edited != nil && f.saidBy(edited) == nil {
		return edited, nil
	}
	rewritten, err := studyfile.Encode(&f.doc)
	if err != nil {
		return nil, err
	}
	// It can't be read, for example, if an alias elsewhere needs an anchor in a removed entry.
	if err := f.saidBy(rewritten); err != nil {
		return nil, err
	}
	return rewritten, nil
}

// saidBy returns an error if content doesn't hold the data in f.doc.
func (f *file) saidBy(content []byte) error {
	var doc yaml.Node
	if err := yaml.Unmarshal(content, &doc); err != nil {
		return err
	}
	if !sameYAML(&f.doc, &doc) {
		return errors.New("the file has a layout that can't be changed safely")
	}
	return nil
}

// sameYAML reports whether two documents hold the same data, however they are written.
func sameYAML(a, b *yaml.Node) bool {
	if a.Kind == yaml.AliasNode && b.Kind == yaml.AliasNode && a.Alias.Value != b.Alias.Value {
		return false // the name now refers to another anchor
	}
	return a.Kind == b.Kind && a.Value == b.Value && a.ShortTag() == b.ShortTag() &&
		slices.EqualFunc(a.Content, b.Content, sameYAML)
}

// textEdit replaces the bytes from start to end.
type textEdit struct {
	start, end int
	text       string
}

// apply returns the file's content with the edits made, or nil if they don't fit it.
func (f *file) apply(edits []textEdit) []byte {
	slices.SortFunc(edits, func(a, b textEdit) int { return cmp.Compare(a.start, b.start) })
	var out bytes.Buffer
	next := 0
	for _, e := range edits {
		if e.start < next || e.end < e.start || e.end > len(f.content) {
			return nil
		}
		out.Write(f.content[next:e.start])
		out.WriteString(e.text)
		next = e.end
	}
	out.Write(f.content[next:])
	return out.Bytes()
}

// offset returns where a node starts in the file's content. It reports false if that isn't in the file: yaml.v3 also
// counts lines at characters such as U+2028.
func (f *file) offset(n *yaml.Node) (int, bool) {
	if n.Line < 1 || n.Line > len(f.lines) {
		return 0, false
	}
	start := f.lines[n.Line-1]
	column := 1
	for i := range string(f.content[start:f.nextLine(start)]) {
		if column == n.Column {
			return start + i, true
		}
		column++
	}
	return 0, false
}

// nextLine returns where the line after the one at start begins, or the end of the content.
func (f *file) nextLine(start int) int {
	if i := bytes.IndexByte(f.content[start:], '\n'); i >= 0 {
		return start + i + 1
	}
	return len(f.content)
}

// replaceScalar returns the edit that changes a scalar's text and keeps its quotes. It reports false for forms it doesn't
// handle.
func (f *file) replaceScalar(n *yaml.Node, value string) (textEdit, bool) {
	start, ok := f.offset(n)
	if !ok {
		return textEdit{}, false
	}
	length, ok := scalarLength(string(f.content[start:f.nextLine(start)]), n)
	text := formatScalar(value, n.Style)
	if length == 0 {
		text = " " + text // a missing value starts right after its colon
	}
	return textEdit{start, start + length, text}, ok
}

// scalarLength returns the length in bytes of the scalar n as written at the start of text. It reports false for forms
// it doesn't handle, such as text that spans lines.
func scalarLength(text string, n *yaml.Node) (int, bool) {
	switch n.Style {
	case 0:
		return len(n.Value), strings.HasPrefix(text, n.Value)
	case yaml.SingleQuotedStyle:
		raw := quote(n.Value)
		return len(raw), strings.HasPrefix(text, raw)
	case yaml.DoubleQuotedStyle:
		if !strings.HasPrefix(text, `"`) {
			return 0, false
		}
		for i := 1; i < len(text); i++ {
			switch text[i] {
			case '\\':
				i++
			case '"':
				return i + 1, true
			}
		}
	}
	return 0, false
}

// formatScalar writes a value in the given style, adding quotes to a plain one if it needs them.
func formatScalar(value string, style yaml.Style) string {
	if style == yaml.DoubleQuotedStyle {
		var b strings.Builder
		enc := json.NewEncoder(&b)
		enc.SetEscapeHTML(false)
		_ = enc.Encode(value) // a string always encodes
		return strings.TrimSpace(b.String())
	}
	plain, err := yaml.Marshal(value)
	if style == 0 && err == nil && string(plain) == value+"\n" && !strings.ContainsAny(value, ",[]{}") {
		return value
	}
	return quote(value)
}

func quote(value string) string {
	return "'" + strings.ReplaceAll(value, "'", "''") + "'"
}

package guiderefs

import (
	"bytes"
	"slices"
	"strings"

	"gopkg.in/yaml.v3"
)

// Remove returns a YAML file without a guide's or quiz's entries in the lists under key in the mappings that
// findParents returns. An entry is a name, or a mapping with an id. It returns nil if there is nothing to remove.
func Remove(data []byte, id, key string, findParents func(root *yaml.Node) []*yaml.Node) ([]byte, error) {
	f, err := parse(data)
	if err != nil || f.root() == nil {
		return nil, err
	}

	var removals []removal
	for _, parent := range findParents(f.root()) {
		r := removal{parent: parent, key: key, list: Field(parent, key)}
		for i, entry := range Entries(r.list) {
			if names(entry, id) {
				r.entries = append(r.entries, i)
			}
		}
		if len(r.entries) > 0 {
			removals = append(removals, r)
		}
	}
	if len(removals) == 0 {
		return nil, nil
	}

	edited := f.removeEntries(removals)
	for _, r := range removals {
		var kept []*yaml.Node
		for i, entry := range r.list.Content {
			if !slices.Contains(r.entries, i) {
				kept = append(kept, entry)
			}
		}
		r.list.Content = kept
	}
	return f.save(edited)
}

func names(entry *yaml.Node, id string) bool {
	if entry.Kind == yaml.AliasNode {
		entry = entry.Alias
	}
	if entry.Kind == yaml.MappingNode {
		name := Field(entry, "id")
		return name != nil && names(name, id)
	}
	return entry.Kind == yaml.ScalarNode && strings.TrimSpace(entry.Value) == id
}

// removal says which entries to remove from the list under a mapping's key.
type removal struct {
	parent  *yaml.Node
	key     string
	list    *yaml.Node
	entries []int
}

// removeEntries returns the file's content without the entries and with every other byte left as it is, apart from "[]"
// for a list that is now empty. It returns nil for a layout it doesn't handle.
func (f *file) removeEntries(removals []removal) []byte {
	var edits []textEdit
	for _, r := range removals {
		remove := f.removeFromBlockList
		if r.list.Style&yaml.FlowStyle != 0 {
			remove = f.removeFromFlowList
		}
		listEdits, ok := remove(r)
		if !ok {
			return nil
		}
		edits = append(edits, listEdits...)
	}
	return f.apply(edits)
}

// removeFromFlowList removes entries from a list written as [a, b], along with their commas.
func (f *file) removeFromFlowList(r removal) ([]textEdit, bool) {
	entries := r.list.Content
	starts := make([]int, len(entries))
	for i, entry := range entries {
		var ok bool
		if starts[i], ok = f.offset(entry); !ok {
			return nil, false
		}
	}

	// Entries at the end of the list go together, from the end of the last one that stays.
	tail := len(entries)
	for tail > 0 && slices.Contains(r.entries, tail-1) {
		tail--
	}
	var edits []textEdit
	for _, i := range r.entries {
		if i < tail {
			edits = append(edits, textEdit{start: starts[i], end: starts[i+1]})
		}
	}
	if tail == len(entries) {
		return edits, true
	}
	end, ok := f.flowEnd(entries[len(entries)-1], starts[len(entries)-1])
	if !ok {
		return nil, false
	}
	start := starts[0]
	if tail > 0 {
		if start, ok = f.flowEnd(entries[tail-1], starts[tail-1]); !ok {
			return nil, false
		}
	}
	return append(edits, textEdit{start: start, end: end}), true
}

// flowEnd returns where an entry in a flow list ends, given where it starts.
func (f *file) flowEnd(n *yaml.Node, start int) (int, bool) {
	text := string(f.content[start:])
	switch n.Kind {
	case yaml.ScalarNode:
		length, ok := scalarLength(text, n)
		return start + length, ok
	case yaml.AliasNode:
		return start + len("*"+n.Value), true
	}
	depth := 0
	previous := byte('{')
	for i := 0; i < len(text); i++ {
		c := text[i]
		switch {
		case (c == '"' || c == '\'') && strings.IndexByte("{[,:", previous) >= 0:
			for i++; i < len(text) && text[i] != c; i++ {
				if c == '"' && text[i] == '\\' {
					i++
				}
			}
		case c == '{' || c == '[':
			depth++
		case c == '}' || c == ']':
			if depth--; depth == 0 {
				return start + i + 1, true
			}
		}
		if c != ' ' && c != '\n' && c != '\r' && c != '\t' {
			previous = c
		}
	}
	return 0, false
}

// removeFromBlockList removes entries from a list that has each one on its own line after a dash.
func (f *file) removeFromBlockList(r removal) ([]textEdit, bool) {
	var edits []textEdit
	for _, i := range r.entries {
		line := r.list.Content[i].Line
		if line < 1 || line > len(f.lines) {
			return nil, false
		}
		start := f.lines[line-1]
		dash := indentation(f.content[start:])
		if !bytes.HasPrefix(f.content[start+dash:], []byte("-")) {
			return nil, false
		}
		// The entry ends after its last line that is indented further than its dash. Blank lines and comments that
		// follow it stay.
		end := f.nextLine(start)
		for next := end; next < len(f.content); next = f.nextLine(next) {
			indent := indentation(f.content[next:])
			if c := f.content[next+indent]; indent > dash && c != '\n' && c != '\r' {
				end = f.nextLine(next)
			} else if c != '\n' && c != '\r' && c != '#' {
				break
			}
		}
		edits = append(edits, textEdit{start: start, end: end})
	}
	if len(r.entries) < len(r.list.Content) {
		return edits, true
	}

	for i := 0; i+1 < len(r.parent.Content); i += 2 {
		key := r.parent.Content[i]
		if key.Value != r.key {
			continue
		}
		start, ok := f.offset(key)
		if !ok {
			return nil, false
		}
		length, ok := scalarLength(string(f.content[start:]), key)
		if !ok || !bytes.HasPrefix(f.content[start+length:], []byte(":")) {
			return nil, false
		}
		at := start + length + 1
		return append(edits, textEdit{start: at, end: at, text: " []"}), true
	}
	return nil, false
}

// indentation returns the number of spaces at the start of text, at most one less than its length.
func indentation(text []byte) int {
	n := 0
	for n < len(text)-1 && text[n] == ' ' {
		n++
	}
	return n
}

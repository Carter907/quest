package quiz

import (
	"bytes"
	"cmp"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/Carter907/quest/packages/qst-core/internal/atomicfile"
	"github.com/Carter907/quest/packages/qst-core/internal/studyfile"

	"gopkg.in/yaml.v3"
)

// readBank returns the contents of items.yaml and the questions in it, with the same defaults as GetItems. The error
// is from os.ReadFile if the file can't be read.
func readBank(dirPath string) ([]byte, []QuizItemDTO, error) {
	data, err := os.ReadFile(getItemsFilePath(dirPath))
	if err != nil {
		return nil, nil, err
	}
	items, err := parseBank(data)
	return data, items, err
}

func parseBank(data []byte) ([]QuizItemDTO, error) {
	var bank QuizBankFile
	if err := yaml.Unmarshal(data, &bank); err != nil {
		return nil, fmt.Errorf("failed to parse items.yaml: %w", err)
	}
	NormalizeLoadedItems(bank.Items)
	return bank.Items, nil
}

// writeBank saves items.yaml with the contents that encodeBank returns.
func writeBank(dirPath string, data []byte, before []QuizItemDTO, after []*QuizItemDTO) error {
	out, err := encodeBank(dirPath, data, before, after)
	if err != nil {
		return err
	}
	return atomicfile.Write(getItemsFilePath(dirPath), out)
}

// encodeBank returns the new contents of items.yaml, whose contents were data and questions were before. In after, each
// question has the same position as in before, or is nil if it was deleted, and new questions follow. Only the lines
// that have to change do.
func encodeBank(dirPath string, data []byte, before []QuizItemDTO, after []*QuizItemDTO) ([]byte, error) {
	want := make([]QuizItemDTO, 0, len(after))
	for _, item := range after {
		if item != nil {
			want = append(want, *item)
		}
	}

	var doc yaml.Node
	if err := yaml.Unmarshal(data, &doc); err != nil {
		return nil, fmt.Errorf("failed to parse items.yaml: %w", err)
	}
	if len(doc.Content) == 0 || doc.Content[0].Kind != yaml.MappingNode {
		base := filepath.Base(dirPath)
		out, err := yaml.Marshal(&QuizBankFile{PackageID: base + "-assessments", Title: base + " Question Bank", Items: want})
		if err != nil {
			return nil, err
		}
		if len(doc.Content) == 0 && len(bytes.TrimSpace(data)) > 0 {
			out = slices.Concat(bytes.TrimRight(data, "\r\n"), []byte("\n"), out) // the file has only comments
		}
		return out, nil
	}

	pairs := make([]nodePair, len(after))
	for i := range after {
		if i < len(before) {
			pairs[i].old = &yaml.Node{}
			if err := pairs[i].old.Encode(before[i]); err != nil {
				return nil, err
			}
		}
		if after[i] != nil {
			pairs[i].new = &yaml.Node{}
			if err := pairs[i].new.Encode(after[i]); err != nil {
				return nil, err
			}
		}
	}

	out, err := patchBank(data, doc.Content[0], pairs)
	if err != nil || !holds(out, want) {
		// An unusual layout. Writing the whole file again changes its formatting, but keeps comments and other fields.
		if out, err = rewriteBank(data, &doc, pairs); err != nil {
			return nil, err
		}
		if !holds(out, want) {
			return nil, errors.New("items.yaml has a layout that can't be changed safely, so nothing was saved")
		}
	}
	return out, nil
}

// holds reports whether the contents of an items.yaml have exactly these questions.
func holds(data []byte, want []QuizItemDTO) bool {
	got, err := parseBank(data)
	if err != nil {
		return false
	}
	return slices.EqualFunc(got, want, func(a, b QuizItemDTO) bool {
		normalized := []QuizItemDTO{b}
		normalized[0].Choices = slices.Clone(b.Choices)
		NormalizeLoadedItems(normalized)
		revA, errA := ItemRevision(a)
		revB, errB := ItemRevision(normalized[0])
		return errA == nil && errB == nil && revA == revB
	})
}

var errLayout = errors.New("unsupported layout")

func patchBank(data []byte, root *yaml.Node, pairs []nodePair) ([]byte, error) {
	p := &patcher{lines: strings.SplitAfter(string(data), "\n")}
	if last := len(p.lines) - 1; p.lines[last] == "" {
		p.lines = p.lines[:last]
	}
	if root.Style&yaml.FlowStyle != 0 {
		return nil, errLayout
	}

	end := documentEnd(p.lines, root.Line)
	at := fieldIndex(root, "items")
	if at < 0 {
		items := mergeSequence(&yaml.Node{Kind: yaml.SequenceNode}, pairs)
		if err := p.insertField(root, len(root.Content)-2, end, "items", items); err != nil {
			return nil, err
		}
		return p.apply(), nil
	}

	list := root.Content[at+1]
	remain := slices.ContainsFunc(pairs, func(pair nodePair) bool { return pair.new != nil })
	fieldEnd := p.fieldEnd(root, at, end)
	var err error
	if isBlock(list, yaml.SequenceNode) && remain {
		err = p.sequence(list, pairs, fieldEnd)
	} else {
		if list.Kind != yaml.SequenceNode {
			list = &yaml.Node{Kind: yaml.SequenceNode}
		}
		err = p.replaceField(root, at, fieldEnd, mergeSequence(list, pairs))
	}
	if err != nil {
		return nil, err
	}
	return p.apply(), nil
}

func rewriteBank(data []byte, doc *yaml.Node, pairs []nodePair) ([]byte, error) {
	root := doc.Content[0]
	at := fieldIndex(root, "items")
	if at < 0 {
		root.Content = append(root.Content, textNode("items"), &yaml.Node{Kind: yaml.SequenceNode})
		at = len(root.Content) - 2
	} else if root.Content[at+1].Kind != yaml.SequenceNode {
		root.Content[at+1] = &yaml.Node{Kind: yaml.SequenceNode}
	}
	root.Content[at+1] = mergeSequence(root.Content[at+1], pairs)
	out, err := studyfile.Encode(doc)
	if err != nil {
		return nil, err
	}
	lines := strings.SplitAfter(string(data), "\n")
	return append(out, strings.Join(lines[documentEnd(lines, root.Line)-1:], "")...), nil
}

// documentEnd returns the line after the YAML document that has a line at start.
func documentEnd(lines []string, start int) int {
	for i := start; i < len(lines); i++ {
		if strings.HasPrefix(lines[i], "---") || strings.HasPrefix(lines[i], "...") {
			return i + 1
		}
	}
	return len(lines) + 1
}

// nodePair is a value before and after an edit. old is nil if it was added, and new is nil if it was removed.
type nodePair struct{ old, new *yaml.Node }

// align pairs up the entries of a list, so that adding or removing one doesn't touch those around it.
func align(old, new []*yaml.Node) []nodePair {
	start := 0
	for start < len(old) && start < len(new) && sameValue(old[start], new[start]) {
		start++
	}
	end := 0
	for end < len(old)-start && end < len(new)-start && sameValue(old[len(old)-1-end], new[len(new)-1-end]) {
		end++
	}
	var pairs []nodePair
	for i := range start {
		pairs = append(pairs, nodePair{old[i], new[i]})
	}
	oldMiddle, newMiddle := old[start:len(old)-end], new[start:len(new)-end]
	for i := range max(len(oldMiddle), len(newMiddle)) {
		var pair nodePair
		if i < len(oldMiddle) {
			pair.old = oldMiddle[i]
		}
		if i < len(newMiddle) {
			pair.new = newMiddle[i]
		}
		pairs = append(pairs, pair)
	}
	for i := end; i > 0; i-- {
		pairs = append(pairs, nodePair{old[len(old)-i], new[len(new)-i]})
	}
	return pairs
}

func sameValue(a, b *yaml.Node) bool {
	return a.Kind == b.Kind && a.ShortTag() == b.ShortTag() && a.Value == b.Value &&
		slices.EqualFunc(a.Content, b.Content, sameValue)
}

func isBlock(node *yaml.Node, kind yaml.Kind) bool {
	return node.Kind == kind && node.Style&yaml.FlowStyle == 0 && len(node.Content) > 0
}

// fieldIndex returns where a field's name is in a mapping's Content, or -1.
func fieldIndex(mapping *yaml.Node, name string) int {
	for i := 0; i+1 < len(mapping.Content); i += 2 {
		if mapping.Content[i].Value == name {
			return i
		}
	}
	return -1
}

func fieldValue(mapping *yaml.Node, name string) *yaml.Node {
	if i := fieldIndex(mapping, name); i >= 0 {
		return mapping.Content[i+1]
	}
	return nil
}

func textNode(value string) *yaml.Node {
	node := &yaml.Node{}
	node.SetString(value)
	return node
}

// patcher collects replacements for whole lines of a YAML file. Line numbers start at 1, and ends are exclusive.
type patcher struct {
	lines   []string
	patches []patch
}

type patch struct {
	start, end int
	text       string
}

func (p *patcher) apply() []byte {
	slices.SortStableFunc(p.patches, func(a, b patch) int {
		return cmp.Or(cmp.Compare(a.start, b.start), cmp.Compare(a.end, b.end))
	})
	newline := "\n"
	if len(p.lines) > 0 && strings.HasSuffix(p.lines[0], "\r\n") {
		newline = "\r\n"
	}
	var out strings.Builder
	next := 1
	for _, patch := range p.patches {
		out.WriteString(strings.Join(p.lines[next-1:patch.start-1], ""))
		if patch.text != "" && patch.start > 1 && !strings.HasSuffix(p.lines[patch.start-2], "\n") {
			out.WriteString(newline)
		}
		out.WriteString(strings.ReplaceAll(patch.text, "\n", newline))
		next = patch.end
	}
	out.WriteString(strings.Join(p.lines[next-1:], ""))
	return []byte(out.String())
}

// trim moves end up past blank lines and comments that follow a value indented by column spaces. A deeper # may be part
// of the value.
func (p *patcher) trim(start, end, column int) int {
	for end-1 > start {
		line := strings.TrimRight(p.lines[end-2], " \t\r\n")
		text := strings.TrimLeft(line, " ")
		if text != "" && (text[0] != '#' || len(line)-len(text) > column) {
			break
		}
		end--
	}
	return end
}

// fieldEnd returns the line after a field of a mapping that ends before the line end.
func (p *patcher) fieldEnd(mapping *yaml.Node, i, end int) int {
	if i+2 < len(mapping.Content) {
		end = mapping.Content[i+2].Line
	}
	key := mapping.Content[i]
	return p.trim(key.Line, end, key.Column-1)
}

// mapping changes the fields that differ between the pair in a mapping that ends before the line end.
func (p *patcher) mapping(node *yaml.Node, pair nodePair, end int) error {
	for i := 0; i+1 < len(pair.old.Content); i += 2 {
		name := pair.old.Content[i].Value
		at := fieldIndex(node, name)
		if at < 0 || fieldValue(pair.new, name) != nil {
			continue
		}
		if at == 0 {
			return errLayout // it may share a line with the dash of a list
		}
		p.patches = append(p.patches, patch{node.Content[at].Line, p.fieldEnd(node, at, end), ""})
	}

	after := len(node.Content) - 2
	for i := 0; i+1 < len(pair.new.Content); i += 2 {
		name, value := pair.new.Content[i].Value, pair.new.Content[i+1]
		at, old := fieldIndex(node, name), fieldValue(pair.old, name)
		if at >= 0 {
			after = at
		}
		if old != nil && sameValue(old, value) {
			continue
		}
		var err error
		if at < 0 {
			err = p.insertField(node, after, end, name, value)
		} else {
			err = p.field(node, at, nodePair{old, value}, p.fieldEnd(node, at, end))
		}
		if err != nil {
			return err
		}
	}
	return nil
}

func (p *patcher) field(mapping *yaml.Node, at int, pair nodePair, end int) error {
	kept := len(p.patches)
	if ok, err := p.inside(mapping.Content[at+1], pair, end); ok && err == nil {
		return nil
	}
	p.patches = p.patches[:kept]
	return p.replaceField(mapping, at, end, merge(mapping.Content[at+1], pair))
}

// inside changes only part of a list or mapping, and reports whether that is possible.
func (p *patcher) inside(node *yaml.Node, pair nodePair, end int) (bool, error) {
	if pair.old == nil || pair.old.Kind != pair.new.Kind {
		return false, nil
	}
	if isBlock(node, yaml.MappingNode) && pair.new.Kind == yaml.MappingNode {
		return true, p.mapping(node, pair, end)
	}
	if isBlock(node, yaml.SequenceNode) && pair.new.Kind == yaml.SequenceNode && len(pair.new.Content) > 0 {
		return true, p.sequence(node, align(pair.old.Content, pair.new.Content), end)
	}
	return false, nil
}

// sequence changes the entries that differ in a list that ends before the line end.
func (p *patcher) sequence(node *yaml.Node, pairs []nodePair, end int) error {
	column := node.Column - 1
	starts := make([]int, 0, len(node.Content)+1)
	for _, entry := range node.Content {
		line := entry.Line
		for line > node.Line && !p.hasDash(line, column) {
			line--
		}
		if !p.hasDash(line, column) || (len(starts) > 0 && line <= starts[len(starts)-1]) {
			return errLayout
		}
		starts = append(starts, line)
	}
	starts = append(starts, end)

	i := 0
	last := starts[0]
	for _, pair := range pairs {
		if pair.old == nil {
			text, err := encodeEntry(pair.new, column)
			if err != nil {
				return err
			}
			p.patches = append(p.patches, patch{last, last, text})
			continue
		}
		if i >= len(node.Content) {
			return errLayout
		}
		entry, start := node.Content[i], starts[i]
		last = p.trim(start, starts[i+1], column)
		i++
		if pair.new == nil {
			p.patches = append(p.patches, patch{start, last, ""})
			continue
		}
		if sameValue(pair.old, pair.new) {
			continue
		}
		kept := len(p.patches)
		if ok, err := p.inside(entry, pair, last); ok && err == nil {
			continue
		}
		p.patches = p.patches[:kept]
		text, err := encodeEntry(merge(entry, pair), column)
		if err != nil {
			return err
		}
		if !p.blankBefore(start, column) {
			return errLayout
		}
		p.patches = append(p.patches, patch{start, last, text})
	}
	return nil
}

func (p *patcher) hasDash(line, column int) bool {
	text := p.lines[line-1]
	return len(text) > column+1 && text[column] == '-' && strings.ContainsRune(" \r\n", rune(text[column+1]))
}

func (p *patcher) blankBefore(line, column int) bool {
	return strings.Trim(p.lines[line-1][:column], " ") == ""
}

func (p *patcher) replaceField(mapping *yaml.Node, at, end int, value *yaml.Node) error {
	key := mapping.Content[at]
	column := key.Column - 1
	prefix := p.lines[key.Line-1][:column]
	if strings.Trim(prefix, " -") != "" {
		return errLayout
	}
	name := *key
	name.HeadComment, name.FootComment = "", "" // those lines stay where they are
	text, err := encodeField(&name, value, column)
	if err != nil {
		return err
	}
	p.patches = append(p.patches, patch{key.Line, end, prefix + text[column:]})
	return nil
}

func (p *patcher) insertField(mapping *yaml.Node, after, end int, name string, value *yaml.Node) error {
	if after < 0 {
		return errLayout
	}
	text, err := encodeField(textNode(name), value, mapping.Content[0].Column-1)
	if err != nil {
		return err
	}
	line := p.fieldEnd(mapping, after, end)
	p.patches = append(p.patches, patch{line, line, text})
	return nil
}

func encodeField(name, value *yaml.Node, column int) (string, error) {
	out, err := studyfile.Encode(&yaml.Node{Kind: yaml.MappingNode, Content: []*yaml.Node{name, value}})
	return indent(string(out), column), err
}

// encodeEntry writes an entry of a list whose dashes are indented by column spaces.
func encodeEntry(value *yaml.Node, column int) (string, error) {
	entry := *value
	entry.HeadComment, entry.FootComment = "", ""
	if entry.Kind == yaml.MappingNode && len(entry.Content) > 0 {
		first := *entry.Content[0]
		first.HeadComment = ""
		entry.Content = append([]*yaml.Node{&first}, entry.Content[1:]...)
	}
	out, err := studyfile.Encode(&yaml.Node{Kind: yaml.SequenceNode, Content: []*yaml.Node{&entry}})
	return indent(string(out), column), err
}

func indent(text string, column int) string {
	lines := strings.SplitAfter(text, "\n")
	for i, line := range lines {
		if strings.TrimSpace(line) != "" {
			lines[i] = strings.Repeat(" ", column) + line
		}
	}
	return strings.Join(lines, "")
}

// merge returns node with the changes between the pair, keeping its comments, style and any fields the pair lacks.
func merge(node *yaml.Node, pair nodePair) *yaml.Node {
	if pair.old == nil || node.Kind == yaml.AliasNode {
		return pair.new
	}
	if sameValue(pair.old, pair.new) {
		return node
	}
	if node.Kind == pair.new.Kind && pair.old.Kind == pair.new.Kind {
		switch node.Kind {
		case yaml.MappingNode:
			return mergeMapping(node, pair)
		case yaml.SequenceNode:
			return mergeSequence(node, align(pair.old.Content, pair.new.Content))
		}
	}
	out := *pair.new
	out.HeadComment, out.LineComment, out.FootComment = node.HeadComment, node.LineComment, node.FootComment
	quoted := node.Style & (yaml.SingleQuotedStyle | yaml.DoubleQuotedStyle)
	if out.Style == 0 && out.ShortTag() == "!!str" {
		out.Style = quoted
	}
	return &out
}

func mergeMapping(node *yaml.Node, pair nodePair) *yaml.Node {
	out := *node
	out.Content = nil
	for i := 0; i+1 < len(node.Content); i += 2 {
		key, value := node.Content[i], node.Content[i+1]
		old, new := fieldValue(pair.old, key.Value), fieldValue(pair.new, key.Value)
		if old != nil && new == nil {
			continue
		}
		if new != nil {
			value = merge(value, nodePair{old, new})
		}
		out.Content = append(out.Content, key, value)
	}
	for i := 0; i+1 < len(pair.new.Content); i += 2 {
		key, value := pair.new.Content[i], pair.new.Content[i+1]
		old := fieldValue(pair.old, key.Value)
		if fieldIndex(node, key.Value) < 0 && (old == nil || !sameValue(old, value)) {
			out.Content = append(out.Content, key, value)
		}
	}
	return &out
}

func mergeSequence(node *yaml.Node, pairs []nodePair) *yaml.Node {
	out := *node
	out.Content = nil
	i := 0
	for _, pair := range pairs {
		if pair.old == nil || i >= len(node.Content) {
			if pair.new != nil {
				out.Content = append(out.Content, pair.new)
			}
			continue
		}
		if pair.new != nil {
			out.Content = append(out.Content, merge(node.Content[i], pair))
		}
		i++
	}
	return &out
}

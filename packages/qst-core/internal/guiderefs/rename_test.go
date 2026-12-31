package guiderefs

import (
	"strings"
	"testing"

	"gopkg.in/yaml.v3"
)

// guideNames returns the entries of the file's list of guides, with the id of an entry that is a mapping.
func guideNames(root *yaml.Node) []*yaml.Node {
	names := []*yaml.Node{nil, root}
	for _, entry := range Entries(Field(root, "guides")) {
		if entry.Kind == yaml.MappingNode {
			entry = Field(entry, "id")
		}
		names = append(names, entry)
	}
	return names
}

func TestRename(t *testing.T) {
	// Every NAME is the guide's name. The rest must stay exactly as it is.
	const file = "# Old Name\ntitle:   Old Name   # c\n\nguides:\r\n    - NAME # why\r\n\n    - {id: NAME, é: [Old Name]}\n" +
		"    # next\n    - id:  NAME\n      optional: true\n    - Old Name 2\n    - {é: 'é', id: NAME}"

	tests := []struct{ name, newID, before, after string }{
		{"plain", "New Name", "Old Name", "New Name"},
		{"single quoted", "It's New", "'Old Name'", "'It''s New'"},
		{"double quoted", `A "B" & C`, `"Old Name"`, `"A \"B\" & C"`},
		{"double quoted with an escape", "New", `"\x4fld Name"`, `"New"`},
		{"new name needs quotes", "New, [Name]: #1", "Old Name", "'New, [Name]: #1'"},
		{"new name looks like a number", "42", "Old Name", "'42'"},
		{"anchor", "New", "&a Old Name", ""},
		{"tag", "New", "!!str Old Name", ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			before := strings.ReplaceAll(file, "NAME", tt.before)
			got, count, err := Rename([]byte(before), "Old Name", tt.newID, guideNames)
			if err != nil || count != 4 {
				t.Fatalf("count = %d, err = %v", count, err)
			}
			if tt.after == "" { // written again as a whole
				tt.after = strings.Replace(tt.before, "Old Name", tt.newID, 1)
				checkData(t, got, strings.ReplaceAll(file, "NAME", tt.after))
			} else if want := strings.ReplaceAll(file, "NAME", tt.after); string(got) != want {
				t.Errorf("got:\n%s\nwant:\n%s", got, want)
			}
		})
	}
}

// These layouts can't be changed in place, so the whole file is written again.
func TestRenameWritesTheWholeFile(t *testing.T) {
	tests := []struct{ name, before, after string }{
		{"folded", "guides:\n    - >-\n      Old\n      Name # not a comment\n    - >-\n      Old\n      Name\n", "guides: ['Old Name # not a comment', New]"},
		{"plain text over two lines", "guides:\n    - Old\n      Name\n", "guides: [New]"},
		{"line separator", "# a\u2028# b\nguides: [Old Name]\n", "guides: [New]"},
		{"line separator in a value", "a: \"b\u2028c\"\nguides: [Old Name]\n", "a: \"b\\Lc\"\nguides: [New]"},
		{"anchor", "guides: [&a Old Name]\ntitle: *a\n", "guides: [&a New]\ntitle: *a\n"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, count, err := Rename([]byte(tt.before), "Old Name", "New", guideNames)
			if err != nil || count != 1 {
				t.Fatalf("count = %d, err = %v", count, err)
			}
			checkData(t, got, tt.after)
		})
	}

	// A name that looked like a number must not keep that type.
	got, _, err := Rename([]byte("guides: [&a 42]\n"), "42", "New", guideNames)
	if want := "guides: [&a New]\n"; err != nil || string(got) != want {
		t.Errorf("err = %v, got %q, want %q", err, got, want)
	}
}

func TestRenameNothing(t *testing.T) {
	for _, content := range []string{"", "# only a comment\n", "guides: [Other]\n", "guides: Old Name\n", "- Old Name\n"} {
		if got, count, err := Rename([]byte(content), "Old Name", "New", guideNames); got != nil || count != 0 || err != nil {
			t.Errorf("%q: got %q, count = %d, err = %v", content, got, count, err)
		}
	}
	if _, _, err := Rename([]byte("guides: [Old Name\n"), "Old Name", "New", guideNames); err == nil {
		t.Error("expected an error for a file that can't be read")
	}
}

// checkData checks that a file holds the same data as want, however it is written.
func checkData(t *testing.T, got []byte, want string) {
	t.Helper()
	var a, b yaml.Node
	if err := yaml.Unmarshal(got, &a); err != nil {
		t.Fatalf("%v in:\n%s", err, got)
	}
	if err := yaml.Unmarshal([]byte(want), &b); err != nil {
		t.Fatal(err)
	}
	if !sameYAML(&a, &b) {
		t.Errorf("got:\n%s\nwant the data in:\n%s", got, want)
	}
}

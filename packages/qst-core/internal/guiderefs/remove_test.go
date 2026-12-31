package guiderefs

import (
	"testing"

	"gopkg.in/yaml.v3"
)

// parents returns the file's top mapping and the units in it.
func parents(root *yaml.Node) []*yaml.Node {
	return append([]*yaml.Node{root}, Entries(Field(root, "units"))...)
}

func TestRemove(t *testing.T) {
	tests := []struct{ name, before, after string }{
		{"flow list, first", "guides: [Old Name, 'It''s, ok', B] # c\n", "guides: ['It''s, ok', B] # c\n"},
		{"flow list, middle", "guides: [A,   Old Name, B]\n", "guides: [A,   B]\n"},
		{"flow list, last two", "guides: [A, \"Old Name\", 'Old Name']\n", "guides: [A]\n"},
		{"flow list, first and last", "guides: [Old Name, A, Old Name]\n", "guides: [A]\n"},
		{"flow list, only one", "guides: [ Old Name ]\ntitle: Old Name\n", "guides: [  ]\ntitle: Old Name\n"},
		{"flow list over lines", "guides: [\n  A,\n  Old Name\n]\n", "guides: [\n  A\n]\n"},
		{"flow list, alias", "a: &a Old Name\nguides: [A, *a]\n", "a: &a Old Name\nguides: [A]\n"},
		{"flow list, after an alias", "a: &a A\nguides: [*a, Old Name]\nb: [[x], [y]]\n", "a: &a A\nguides: [*a]\nb: [[x], [y]]\n"},
		{"block list", "guides:\n- A\n\n# about the old one\n- Old Name # c\n\n- B\ntitle: T\n", "guides:\n- A\n\n# about the old one\n\n- B\ntitle: T\n"},
		{"block list, alias", "a: &a Old Name\nguides:\n    - *a\n    - A\n", "a: &a Old Name\nguides:\n    - A\n"},
		{"block list, only one", "guides: # c\n  - Old Name", "guides: [] # c\n"},
		{"windows line endings", "guides:\r\n  - Old Name\r\n  - A\r\n", "guides:\r\n  - A\r\n"},
		{
			"units",
			"units:\n  - id: u\n    guides:\n      - id: Old Name\n        optional: true\n      - {id: Old Name, note: \"a, }\"}\n      - A\n  - guides: [{id: A}, {id: Old Name, tags: [x, '}']}]\n  - id: v\n",
			"units:\n  - id: u\n    guides:\n      - A\n  - guides: [{id: A}]\n  - id: v\n",
		},
		{"nothing to remove", "guides: [Older,   B]\ntitle: Old Name\n", ""},
		{"not a list", "guides: Old Name\n", ""},
		{"empty file", "", ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := Remove([]byte(tt.before), "Old Name", "guides", parents)
			if err != nil || string(got) != tt.after {
				t.Errorf("err = %v, got:\n%s\nwant:\n%s", err, got, tt.after)
			}
		})
	}
}

// These layouts can't be changed in place, so the whole file is written again.
func TestRemoveWritesTheWholeFile(t *testing.T) {
	tests := []struct{ name, before, after string }{
		{"dash on its own line", "guides:\n  -\n    Old Name\n  - A\n", "guides: [A]"},
		{"list inside a list", "units:\n  - guides:\n      - - x\n      - Old Name\n    title: T\n", "units: [{guides: [[x]], title: T}]"},
		{"folded, before the last", "guides: [A\n  B, Old Name]\n", "guides: [A B]"},
		{"line separator", "# a\u2028# b\u2028# c\nguides: [A, Old Name]\n", "guides: [A]"},
		{"line separator, block list", "# a\u2028# b\u2028# c\nguides:\n  - Old Name\n", "guides: []"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := Remove([]byte(tt.before), "Old Name", "guides", parents)
			if err != nil {
				t.Fatal(err)
			}
			checkData(t, got, tt.after)
		})
	}
}

func TestRemoveFails(t *testing.T) {
	for name, content := range map[string]string{
		"unreadable":                   "guides: [Old Name\n",
		"an alias still needs it":      "guides:\n  - &a Old Name\n  - A\ntitle: *a\n",
		"an alias needs it, flow list": "guides: [&a Old Name]\ntitle: *a\n",
		// Without the second anchor, the alias would mean the first one.
		"an alias would change its meaning": "title: &a A\nguides: [&a Old Name]\nb: *a\n",
	} {
		if got, err := Remove([]byte(content), "Old Name", "guides", parents); err == nil || got != nil {
			t.Errorf("%s: err = %v, got:\n%s", name, err, got)
		}
	}
}

package guiderefs

import (
	"testing"

	"gopkg.in/yaml.v3"
)

// setNew sets the id of the file to newID, and of the entries in its items to a, b and so on.
func setNew(data, newID string) ([]byte, error) {
	return SetIDs([]byte(data), func(root *yaml.Node) []NewID {
		ids := []NewID{{root, newID}}
		for i, item := range Entries(Field(root, "items")) {
			ids = append(ids, NewID{item, string(rune('a' + i))})
		}
		return ids
	})
}

func TestSetIDs(t *testing.T) {
	// Writing this text again adds a blank line to it, so a test with it fails unless the file is changed in place.
	const text = "\n\ntext: >\n    one\n      two\n    three\n\n\n"
	tests := []struct{ name, newID, before, after string }{
		{"plain", "New", "# c\nid:   Old   # c" + text, "# c\nid:   New   # c" + text},
		{"needs quotes", "42", "id: Old" + text, "id: '42'" + text},
		{"was a number", "New", "id: 42" + text, "id: New" + text},
		{"already right", "New", "id: ' New '" + text, "id: ' New '" + text},
		{"no value", "New", "id:   # c" + text, "id: New   # c" + text},
		{"null", "New", "id: ~" + text, "id: New" + text},
		{"missing", "New: 1", "# c\n---\n# d\ntitle: T" + text, "# c\n---\n# d\nid: 'New: 1'\ntitle: T" + text},
		{"missing before a quoted field", "New", "\"title\": T" + text, "id: New\n\"title\": T" + text},
		{"missing in an indented file", "New", "  title: T\n  a: b\n", "  id: New\n  title: T\n  a: b\n"},
		{"missing in a flow mapping", "a, b", "{ title: T}\n", "{ id: 'a, b', title: T}\n"},
		{
			"entries", "New",
			"id: Old\nitems:\n-   é: 1\n    b: 2\n- id: b # c\n-\n  # d\n  b: 2\n- {b: 2}\n- &x\n  b: 3" + text,
			"id: New\nitems:\n-   id: a\n    é: 1\n    b: 2\n- id: b # c\n-\n  # d\n  id: c\n  b: 2\n- {id: d, b: 2}\n- &x\n  id: e\n  b: 3" + text,
		},
		{"second document", "New", "id: Old\n---\nid: Old\n", "id: New\n---\nid: Old\n"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got, err := setNew(tt.before, tt.newID); err != nil || string(got) != tt.after {
				t.Errorf("err = %v, got:\n%s\nwant:\n%s", err, got, tt.after)
			}
		})
	}
}

// These layouts can't be changed in place, so the whole file is written again.
func TestSetIDsWritesTheWholeFile(t *testing.T) {
	tests := []struct{ name, before, after string }{
		{"folded", "id: >-\n  Old\n  Name\ntitle: T\n", "id: '42'\ntitle: T"},
		{"alias", "title: &a Old\nid: *a\n", "title: Old\nid: '42'"},
		{"unused anchor", "id: &a Old\ntitle: T\n", "id: '42'\ntitle: T"},
		{"empty mapping", "{}\n", "id: '42'"},
		{"empty entry", "id: Old\nitems: [{}]\n", "id: '42'\nitems: [{id: a}]"},
		{"line separator", "# a\u2028# b\ntitle: T\n", "id: '42'\ntitle: T"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := setNew(tt.before, "42")
			if err != nil {
				t.Fatal(err)
			}
			checkData(t, got, tt.after)
		})
	}
}

func TestSetIDsRefuses(t *testing.T) {
	tests := []struct{ name, before string }{
		{"no fields", "# c\n"},
		{"a list", "- id: Old\n"},
		{"broken", "id: [Old\n"},
		{"id used elsewhere", "id: &a Old\ntitle: *a\n"},
		// Writing it again would add a blank line to the text.
		{"unusual id and folded text", "id: &a Old\ntext: >\n  one\n    two\n  three\n"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got, err := setNew(tt.before, "New"); err == nil {
				t.Errorf("expected an error, got:\n%s", got)
			}
		})
	}
}

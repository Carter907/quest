package guiderefs

import (
	"testing"

	"gopkg.in/yaml.v3"
)

func TestRemove(t *testing.T) {
	tests := []struct{ name, before, after string }{
		{"flow list", "# Mine\n- [A, Older, 'A', B] # c\n- title: A\n", "# Mine\n- [Older, B] # c\n- title: A\n"},
		{"block list", "-\n  - A\n  # about B\n  - B\n", "- # about B\n  - B\n"},
		{"mappings", "- [{id: A, note: x}, {id: B}]\n", "- [{id: B}]\n"},
		{"alias", "- [B]\n- [&a A, C]\n- [*a, D]\n", "- [B]\n- [C]\n- [D]\n"},
		{"only one", "-\n  - A\n", "- []\n"},
		{"nothing to remove", "- [Older,   B]\n- A\n", ""},
		{"empty file", "", ""},
	}
	lists := func(root *yaml.Node) []*yaml.Node { return append(root.Content, nil) }
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := Remove([]byte(tt.before), "A", lists)
			if err != nil || string(got) != tt.after {
				t.Errorf("err = %v, got:\n%s\nwant:\n%s", err, got, tt.after)
			}
		})
	}

	if _, err := Remove([]byte("- [&a A]\n- title: *a\n"), "A", lists); err == nil {
		t.Error("expected an error when an alias still needs the removed entry")
	}
}

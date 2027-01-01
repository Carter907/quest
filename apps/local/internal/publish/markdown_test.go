package publish

import (
	"slices"
	"testing"
)

func TestFindImages(t *testing.T) {
	const a = "https://example.com/a.png"
	for _, tt := range []struct {
		text string
		want []string
		html bool
	}{
		{text: "![alt](a.png) ![alt](../a.png#x) ![alt](data:image/png;base64,AAAA)"},
		{text: "[link](" + a + ") and " + a},
		{text: `\![alt](` + a + ")"},
		{text: "`![alt](" + a + ")`"},
		{text: "~~~\n![alt](" + a + ")\n~~~"},
		{text: "> ```\n> ![alt](" + a + ")\n> ```"},
		{text: "![alt][pic]\n\n[pic]: a.png\n\n[other]: " + a},
		{text: "![alt][pic]\n\n`[pic]: " + a + "`"},
		{text: "< img src=\"" + a + "\">"},

		{text: "![alt](" + a + ")", want: []string{a}},
		{text: "![](" + a + ")", want: []string{a}},
		{text: "[![alt](" + a + ")](https://example.com)", want: []string{a}},
		{text: "![a [nested] one](" + a + ` "title")`, want: []string{a}},
		{text: "![alt](\n  <" + a + ">\n  'title')", want: []string{a}},
		{text: "![alt](//example.com/a(1).png)", want: []string{"//example.com/a(1).png"}},
		{text: `![alt](http\://example.com/a.png)`, want: []string{`http\://example.com/a.png`}},
		{text: "![alt](https&colon;//example.com/a.png)", want: []string{"https&colon;//example.com/a.png"}},
		{text: "![alt](HTTPS://example.com/a.png)", want: []string{"HTTPS://example.com/a.png"}},
		{text: `\\![alt](` + a + ")", want: []string{a}},
		{text: "![`]`](" + a + ")", want: []string{a}},
		{text: "![alt](" + a + ") ![alt](" + a + ")", want: []string{a}},
		{text: "![x`y][]![alt](" + a + ")` z", want: []string{a}},

		{text: "![alt][pic]\n\n[pic]: " + a, want: []string{a}},
		{text: "![pic][]\n\n[pic]: <" + a + "> 'title'", want: []string{a}},
		{text: "![pic]\n\n[pic]: " + a, want: []string{a}},
		{text: "![alt][ My\n Pic ]\n\n   [my  PIC]:\n   " + a, want: []string{a}},
		{text: "![alt][pic]\n\n> [pic]: " + a, want: []string{a}},
		{text: "![alt][pic]\n\n- [pic]: " + a, want: []string{a}},
		{text: `![alt][a\]b]` + "\n\n" + `[a\]b]: ` + a, want: []string{a}},
		{text: "![pic](not an address)\n\n[pic]: " + a, want: []string{a}},

		// The list or quote ends, so the code sample does too.
		{text: "> ```\n> code\n\n![alt](" + a + ")", want: []string{a}},
		{text: "- ```\n  code\n\n![alt](" + a + ")", want: []string{a}},
		{text: "> ```\n\n> ![alt](" + a + ")\n> ```", want: []string{a}},
		// This fence isn't closed, so it may not be one.
		{text: "```\n![alt](" + a + ")\n~~~", want: []string{a}},
		// The fence is part of an HTML block, which ends at the blank line.
		{text: "<div>\n```\n\n![alt](" + a + ")\n```", want: []string{a}},
		// A heading is a paragraph of its own, so the backticks don't pair up.
		{text: "# One `\n![alt](" + a + ")\n# Two `", want: []string{a}},

		{text: `<img src="a.png">`, html: true},
		{text: `<IMG alt="a > b" SRC=` + a + `>`, want: []string{a}, html: true},
		{text: `<img alt="src=b.png" src='` + a + `'>`, want: []string{a}, html: true},
		{text: "<img\n  src=\"" + a + "\"\n/>", want: []string{a}, html: true},
		{text: "```html\n<img src=\"" + a + "\">\n```"},

		{text: "```mermaid\nflowchart\nA@{ img: \"" + a + "\" }\n```", want: []string{a}},
		{text: "```mermaid\nflowchart\nA[\"<img src='" + a + "'>\"]\n```", want: []string{a}},
		{text: "```mermaid\nflowchart\nclick A \"https://example.com\"\n```"},
	} {
		remote, html := findImages(tt.text, false)
		if !slices.Equal(remote, tt.want) || html != tt.html {
			t.Errorf("%q: got %q, HTML %v, want %q, HTML %v", tt.text, remote, html, tt.want, tt.html)
		}
	}

	tildes := "~~~\n![alt](" + a + ")\n~~~"
	if remote, _ := findImages(tildes, true); len(remote) != 1 {
		t.Errorf("%q as one line: got %q, want the image", tildes, remote)
	}
}

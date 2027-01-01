package publish

import (
	"strings"
	"testing"
)

func TestSVGDangers(t *testing.T) {
	for _, tt := range []struct {
		content, want string // want is part of the first danger, or empty
	}{
		{`<path fill="url(#a)" style="stroke: url('#b')"/>`, ""},
		{`<image href="data:image/png;base64,AAAA"/>`, ""},
		{`<metadata xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:RDF rdf:about=""/></metadata>`, ""},
		{`<!-- <script/> --><text>url(https://example.com)</text>`, ""},
		{`<style>@font-face { src: url(data:font/woff2;base64,AAAA) }</style>`, ""},

		{`<script href="a.js"/>`, "a script"},
		{`<x:script xmlns:x="http://www.w3.org/2000/svg"/>`, "a script"},
		{`<script xmlns="http://www.w3.org/1999/xhtml"/>`, "a script"},
		{`<body xmlns="http://www.w3.org/1999/xhtml"/>`, "HTML, <body>"},
		{`<g><foreignObject><p xmlns="http://www.w3.org/1999/xhtml"/></foreignObject></g>`, "a foreignObject"},
		{`<animate onbegin="alert(1)"/>`, "an event handler, onbegin"},
		{`<path ONLOAD="alert(1)"/>`, "an event handler, ONLOAD"},

		{`<a xlink:href="//example.com"/>`, "an outside link"},
		{`<a href="java&#115;cript:alert(1)"/>`, `an outside link, "javascript:alert(1)"`},
		{`<a href=" javascript:alert(1)"/>`, "an outside link"},
		{`<a href="data:text/html,x"/>`, "an outside link"},
		{`<use href="other.svg#a"/>`, "an outside link"},
		{`<image href="/graphs.json"/>`, "an outside link"},
		{`<set attributeName="xlink:href" to="javascript:alert(1)"/>`, "an animation that changes a link"},
		{`<path fill="url(https://example.com/a.svg#b)"/>`, "an outside link"},
		{`<path style="fill: u\72l( 'https://example.com/a' )"/>`, "an outside link"},
		{`<style>@import "https://example.com/a.css";</style>`, "an outside link, in @import"},
		{`<style><![CDATA[.a { fill: url("//example.com/a") }]]></style>`, "an outside link"},
		{`<style>.a { fill: url(//exam<!-- -->ple.com/a) }</style>`, "an outside link"},
		{`<path style="background: image-set('https://example.com/a' 1x)"/>`, "an outside link, in image-set"},
	} {
		dangers, err := svgDangers([]byte(svgOpen + tt.content + "</svg>"))
		if err != nil {
			t.Errorf("%s: %v", tt.content, err)
		} else if got := strings.Join(dangers, "; "); (tt.want == "") != (got == "") || !strings.Contains(got, tt.want) {
			t.Errorf("%s: got %q, want %q", tt.content, got, tt.want)
		}
	}

	for _, before := range []string{
		`<!DOCTYPE svg [<!ENTITY x "<script>alert(1)</script>">]>`,
		`<!DOCTYPE svg [<!ATTLIST svg onload CDATA "alert(1)">]>`,
		`<?xml-stylesheet href="https://example.com/a.css"?>`,
	} {
		if dangers, err := svgDangers([]byte(before + svgOpen + "</svg>")); err != nil || len(dangers) != 1 {
			t.Errorf("%s: got %q, %v, want one danger", before, dangers, err)
		}
	}
	for _, file := range []string{
		"", "text", "<svg/>", svgOpen + "</svg><g>", `<svg xmlns="http://www.w3.org/1999/xhtml"/>`,
		`<?xml version="1.0" encoding="UTF-7"?>` + svgOpen + "</svg>",
	} {
		if _, err := svgDangers([]byte(file)); err == nil {
			t.Errorf("%q counts as an SVG", file)
		}
	}
}

func TestImageSignatures(t *testing.T) {
	for ext, data := range map[string]string{
		".png":  png,
		".jpg":  "\xff\xd8\xff\xe0 rest",
		".jpeg": "\xff\xd8\xff\xe1 rest",
		".gif":  "GIF89a rest",
		".webp": "RIFF\x04\x00\x00\x00WEBPVP8 ",
		".avif": "\x00\x00\x00\x18ftypmif1\x00\x00\x00\x00mif1avif rest",
	} {
		for other, matches := range imageSignatures {
			same := ext == other || strings.HasPrefix(ext, ".jp") && strings.HasPrefix(other, ".jp")
			if matches([]byte(data)) != same {
				t.Errorf("the data of %s as %s: got %v", ext, other, !same)
			}
			for end := range len(data) {
				matches([]byte(data[:end])) // doesn't panic
			}
		}
	}
}

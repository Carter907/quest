package publish

import (
	"bytes"
	"encoding/binary"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"path"
	"regexp"
	"strconv"
	"strings"
)

// imageSignatures recognize each type of picture that quest publishes by its first bytes, apart from SVG.
var imageSignatures = map[string]func(data []byte) bool{
	".avif": isAVIF,
	".gif": func(data []byte) bool {
		return bytes.HasPrefix(data, []byte("GIF87a")) || bytes.HasPrefix(data, []byte("GIF89a"))
	},
	".jpeg": isJPEG,
	".jpg":  isJPEG,
	".png":  func(data []byte) bool { return bytes.HasPrefix(data, []byte("\x89PNG\r\n\x1a\n")) },
	".webp": func(data []byte) bool {
		return len(data) >= 12 && string(data[:4]) == "RIFF" && string(data[8:12]) == "WEBP"
	},
}

func isJPEG(data []byte) bool {
	return bytes.HasPrefix(data, []byte{0xff, 0xd8, 0xff})
}

// isAVIF looks for an AVIF brand in the file type box, which starts the file with its size, "ftyp", the main brand, a
// version and other brands.
func isAVIF(data []byte) bool {
	if len(data) < 16 || string(data[4:8]) != "ftyp" {
		return false
	}
	size := min(uint64(binary.BigEndian.Uint32(data)), uint64(len(data)))
	for at := uint64(8); at+4 <= size; at += 4 {
		if brand := string(data[at : at+4]); at != 12 && (brand == "avif" || brand == "avis") {
			return true
		}
	}
	return false
}

// checkImage checks that an image is what its name says, and that an SVG can't run or load anything.
func (c *checker) checkImage(file string, data []byte) {
	ext := strings.ToLower(path.Ext(file))
	if ext != ".svg" {
		if matches := imageSignatures[ext]; matches == nil || !matches(data) {
			c.fail("image_type", "%s isn't a real %s image", file, strings.ToUpper(strings.TrimPrefix(ext, ".")))
		}
		return
	}
	dangers, err := svgDangers(data)
	if err != nil {
		c.fail("image_type", "%s isn't a real SVG image: %v", file, err)
	}
	for _, danger := range dangers {
		c.fail("unsafe_svg", "%s %s: opening the image by its address could run it", file, danger)
	}
}

const (
	svgNamespace  = "http://www.w3.org/2000/svg"
	htmlNamespace = "http://www.w3.org/1999/xhtml"
)

var (
	cssHexEscapeRe = regexp.MustCompile(`\\([0-9a-fA-F]{1,6})\s?`)
	cssEscapeRe    = regexp.MustCompile(`\\(.)`)
	cssAddressRe   = regexp.MustCompile(`(?i)\b(?:url|src)\(\s*["']?\s*([^"')]*)`)
	cssImportRe    = regexp.MustCompile(`(?i)@import|image-set\(`)
)

// svgDangers returns what in an SVG could run or load something, as the rest of a sentence about the file. It returns an
// error if the file isn't an SVG that a browser would show.
func svgDangers(data []byte) ([]string, error) {
	var dangers []string
	decoder := xml.NewDecoder(bytes.NewReader(data))
	decoder.CharsetReader = func(charset string, _ io.Reader) (io.Reader, error) {
		return nil, fmt.Errorf("save it as UTF-8, not %s", charset)
	}
	type element struct {
		name string
		text strings.Builder // only what is directly in it, which is all that counts as CSS
	}
	var open []*element
	seenRoot := false
	for {
		token, err := decoder.Token()
		if err == io.EOF {
			break
		} else if err != nil {
			return dangers, err
		}
		switch token := token.(type) {
		case xml.Directive:
			// A browser uses entities and default attributes that are defined here, but this parser doesn't.
			if bytes.ContainsRune(token, '[') {
				dangers = append(dangers, "has definitions in its DOCTYPE, which can hide scripts")
				return dangers, nil
			}
		case xml.ProcInst:
			if strings.EqualFold(token.Target, "xml-stylesheet") {
				dangers = append(dangers, "has an outside link, to a stylesheet")
			}
		case xml.StartElement:
			if !seenRoot && (token.Name.Local != "svg" || token.Name.Space != svgNamespace) {
				return nil, fmt.Errorf(`it must start with <svg xmlns="%s">`, svgNamespace)
			}
			seenRoot = true
			dangers = append(dangers, elementDangers(token)...)
			open = append(open, &element{name: token.Name.Local})
		case xml.CharData:
			if len(open) > 0 {
				open[len(open)-1].text.Write(token)
			}
		case xml.EndElement:
			last := open[len(open)-1]
			open = open[:len(open)-1]
			if strings.EqualFold(last.name, "style") {
				dangers = append(dangers, cssDangers(last.text.String())...)
			}
		}
	}
	if !seenRoot {
		return nil, errors.New("it has no <svg>")
	}
	return dangers, nil
}

func elementDangers(element xml.StartElement) []string {
	var dangers []string
	name := strings.ToLower(element.Name.Local)
	switch {
	case name == "script":
		dangers = append(dangers, "has a script")
	case name == "foreignobject":
		dangers = append(dangers, "has a foreignObject")
	case element.Name.Space == htmlNamespace:
		dangers = append(dangers, fmt.Sprintf("has HTML, <%s>", element.Name.Local))
	}
	for _, attr := range element.Attr {
		local := strings.ToLower(attr.Name.Local)
		value := strings.TrimSpace(attr.Value)
		switch {
		case attr.Name.Space == "xmlns" || attr.Name.Space == "" && local == "xmlns":
			continue // the name of a vocabulary, which browsers don't load
		case strings.HasPrefix(local, "on"):
			dangers = append(dangers, fmt.Sprintf("has an event handler, %s", attr.Name.Local))
		case local == "href":
			embedded := (name == "image" || name == "feimage") && strings.HasPrefix(strings.ToLower(value), "data:image/")
			if value != "" && !strings.HasPrefix(value, "#") && !embedded {
				dangers = append(dangers, outsideLink(value))
			}
		case local == "attributename" && strings.HasSuffix(strings.ToLower(value), "href"):
			dangers = append(dangers, "has an animation that changes a link")
		}
		dangers = append(dangers, cssDangers(attr.Value)...)
	}
	return dangers
}

// cssDangers finds outside links in CSS. Most of an SVG's attributes can have CSS.
func cssDangers(css string) []string {
	css = cssHexEscapeRe.ReplaceAllStringFunc(css, func(escape string) string {
		code, err := strconv.ParseInt(strings.TrimSpace(escape[1:]), 16, 32)
		if err != nil {
			return escape
		}
		return string(rune(code))
	})
	css = cssEscapeRe.ReplaceAllString(css, "$1")
	var dangers []string
	if found := cssImportRe.FindString(css); found != "" {
		dangers = append(dangers, fmt.Sprintf("has an outside link, in %s", strings.TrimSuffix(strings.ToLower(found), "(")))
	}
	for _, m := range cssAddressRe.FindAllStringSubmatch(css, -1) {
		address := strings.TrimSpace(m[1])
		if address != "" && !strings.HasPrefix(address, "#") && !strings.HasPrefix(strings.ToLower(address), "data:") {
			dangers = append(dangers, outsideLink(address))
		}
	}
	return dangers
}

func outsideLink(address string) string {
	if runes := []rune(address); len(runes) > 80 {
		address = string(runes[:80]) + "…"
	}
	return fmt.Sprintf("has an outside link, %q", address)
}

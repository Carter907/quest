package graph

import (
	"fmt"

	"gopkg.in/yaml.v3"
)

// SupportedFormat is the newest manifest format this version can read. The qst CLI defines
// the formats, so change it there first.
const SupportedFormat = 4

// newGraphFormat is the format written to new graphs, unless their fields need a later one.
const newGraphFormat = 1

// checkFormat returns an error if a manifest declares an invalid format or one that is too new.
// It looks at nothing else, because a newer format may have changed the other fields. A manifest
// that isn't valid YAML passes, and is left for the full parse to report.
func checkFormat(data []byte) error {
	var header struct {
		Format yaml.Node `yaml:"format"`
	}
	if err := yaml.Unmarshal(data, &header); err != nil || header.Format.IsZero() {
		return nil
	}

	var format int
	if header.Format.Tag != "!!int" || header.Format.Decode(&format) != nil || format < 1 {
		return fmt.Errorf("invalid format in manifest: must be a whole number, 1 or higher")
	}
	if format > SupportedFormat {
		return fmt.Errorf("this graph uses format %d, but this version supports only up to format %d. Update to a newer version to open it", format, SupportedFormat)
	}
	return nil
}

package curriculum

import (
	"fmt"
	"os"
	"path/filepath"
	"testing"
)

const cascadeBefore = `# My course
title:   Old

units:
    - id: a
      guides:
          - Older

          # why
          - Old   # c
          - id: 'Old'
            optional: true

          - {id: "Old",  note: x}
      quizzes: [ Old,  Other ]

    - id: b
      guides: ['Old']
      quizzes:
      - Old

      - Other
`

func TestCascade(t *testing.T) {
	tests := []struct {
		name   string
		change func(dir string) error
		after  string
	}{
		{"rename a guide", func(dir string) error {
			return wantCount(4)(RenameGuideRefs(dir, "Old", "New, it's"))
		}, `# My course
title:   Old

units:
    - id: a
      guides:
          - Older

          # why
          - 'New, it''s'   # c
          - id: 'New, it''s'
            optional: true

          - {id: "New, it's",  note: x}
      quizzes: [ Old,  Other ]

    - id: b
      guides: ['New, it''s']
      quizzes:
      - Old

      - Other
`},
		{"rename a quiz", func(dir string) error {
			return wantCount(2)(RenameQuizRefs(dir, "Old", "unit/new"))
		}, `# My course
title:   Old

units:
    - id: a
      guides:
          - Older

          # why
          - Old   # c
          - id: 'Old'
            optional: true

          - {id: "Old",  note: x}
      quizzes: [ unit/new,  Other ]

    - id: b
      guides: ['Old']
      quizzes:
      - unit/new

      - Other
`},
		{"remove a guide", func(dir string) error {
			return writePlan(PlanGuideRemoval(dir, "Old"))
		}, `# My course
title:   Old

units:
    - id: a
      guides:
          - Older

          # why

      quizzes: [ Old,  Other ]

    - id: b
      guides: []
      quizzes:
      - Old

      - Other
`},
		{"remove a quiz", func(dir string) error {
			return writePlan(PlanQuizRemoval(dir, "Old"))
		}, `# My course
title:   Old

units:
    - id: a
      guides:
          - Older

          # why
          - Old   # c
          - id: 'Old'
            optional: true

          - {id: "Old",  note: x}
      quizzes: [ Other ]

    - id: b
      guides: ['Old']
      quizzes:

      - Other
`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			dir := t.TempDir()
			path := filepath.Join(dir, "curriculums", "course.yaml")
			if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(path, []byte(cascadeBefore), 0o644); err != nil {
				t.Fatal(err)
			}
			if err := tt.change(dir); err != nil {
				t.Fatal(err)
			}
			got, err := os.ReadFile(path)
			if err != nil {
				t.Fatal(err)
			}
			if string(got) != tt.after {
				t.Errorf("got:\n%s\nwant:\n%s", got, tt.after)
			}
		})
	}
}

func wantCount(want int) func(got int, err error) error {
	return func(got int, err error) error {
		if err == nil && got != want {
			err = fmt.Errorf("count = %d, want %d", got, want)
		}
		return err
	}
}

func writePlan(files map[string][]byte, err error) error {
	for path, content := range files {
		if err := os.WriteFile(path, content, 0o644); err != nil {
			return err
		}
	}
	return err
}

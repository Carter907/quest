package quizzes

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

func TestListMissingQuizzesDirReturnsEmpty(t *testing.T) {
	tmpDir := t.TempDir()
	list, err := List(tmpDir)
	if err != nil {
		t.Fatalf("List() unexpected error: %v", err)
	}
	if len(list) != 0 {
		t.Fatalf("expected 0 quizzes, got %d", len(list))
	}
}

func TestListAndGetStandaloneQuizzes(t *testing.T) {
	tmpDir := t.TempDir()
	mathDir := filepath.Join(tmpDir, "quizzes", "math")
	if err := os.MkdirAll(mathDir, 0755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}

	// Hidden file should be ignored.
	if err := os.WriteFile(filepath.Join(tmpDir, "quizzes", ".draft.yaml"), []byte("title: Ignored\n"), 0644); err != nil {
		t.Fatalf("write hidden yaml: %v", err)
	}

	// Quiz with omitted id and omitted item ids (exercises defaults + normalization).
	quadYaml := `title: Quadratic Roots
description: Drill factoring and discriminant problems.
tags:
  - algebra
related_guides:
  - polynomials
items:
  - prompt: "Solve $x^2 - 9 = 0$ for $x > 0$: [b1]"
    type: fill_in_the_blank
    blanks:
      b1:
        type: text
        answers: ["3"]
  - prompt: "The discriminant of $x^2 + 2x + 1 = 0$ is $0$."
    choices:
      - text: "True"
        correct: true
      - text: "False"
        correct: false
`
	if err := os.WriteFile(filepath.Join(mathDir, "quadratics.yml"), []byte(quadYaml), 0644); err != nil {
		t.Fatalf("write quadratics.yml: %v", err)
	}

	summaries, err := List(tmpDir)
	if err != nil {
		t.Fatalf("List() failed: %v", err)
	}
	if len(summaries) != 1 {
		t.Fatalf("expected 1 quiz summary, got %d", len(summaries))
	}
	if summaries[0].ID != "math/quadratics" {
		t.Fatalf("expected derived id 'math/quadratics', got %q", summaries[0].ID)
	}
	if summaries[0].FolderPath != "math" {
		t.Fatalf("expected FolderPath 'math', got %q", summaries[0].FolderPath)
	}
	if summaries[0].ItemCount != 2 {
		t.Fatalf("expected ItemCount=2, got %d", summaries[0].ItemCount)
	}
	if got, want := summaries[0].ItemIDs, []string{"math/quadratics__1", "math/quadratics__2"}; !slices.Equal(got, want) {
		t.Fatalf("expected ItemIDs=%v, got %v", want, got)
	}

	detail, err := Get(tmpDir, "math/quadratics")
	if err != nil {
		t.Fatalf("Get() failed: %v", err)
	}
	if detail.FolderPath != "math" {
		t.Fatalf("expected detail FolderPath 'math', got %q", detail.FolderPath)
	}
	if detail.Items[0].ID != "math/quadratics__1" || detail.Items[1].ID != "math/quadratics__2" {
		t.Fatalf("unexpected fallback item IDs: %q, %q", detail.Items[0].ID, detail.Items[1].ID)
	}
	if detail.Items[1].Type != "multiple_choice" {
		t.Fatalf("expected defaulted type 'multiple_choice', got %q", detail.Items[1].Type)
	}
	if detail.Items[1].Choices[0].ID != "c1" {
		t.Fatalf("expected defaulted choice ID 'c1', got %q", detail.Items[1].Choices[0].ID)
	}
}

func TestGetStandaloneQuizValidationErrors(t *testing.T) {
	tmpDir := t.TempDir()
	qDir := filepath.Join(tmpDir, "quizzes")
	if err := os.MkdirAll(qDir, 0755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}

	// Duplicate item IDs should fail cleanly.
	dupYaml := `id: dup-items
title: Duplicate Items
items:
  - id: Q1
    prompt: First
    choices:
      - text: A
        correct: true
      - text: B
        correct: false
  - id: Q1
    prompt: Second
    choices:
      - text: A
        correct: true
      - text: B
        correct: false
`
	if err := os.WriteFile(filepath.Join(qDir, "dup.yaml"), []byte(dupYaml), 0644); err != nil {
		t.Fatalf("write dup.yaml: %v", err)
	}

	if _, err := List(tmpDir); err == nil || !strings.Contains(err.Error(), "duplicate item id") {
		t.Fatalf("expected duplicate item id error, got %v", err)
	}
}

func TestListFolderPathsAndEmptyDirs(t *testing.T) {
	tmpDir := t.TempDir()
	qDir := filepath.Join(tmpDir, "quizzes")
	nestedDir := filepath.Join(qDir, "unit-1", "week-2")
	emptyDir := filepath.Join(qDir, "empty-unit", "empty-sub")

	if err := os.MkdirAll(nestedDir, 0755); err != nil {
		t.Fatalf("mkdir nested: %v", err)
	}
	if err := os.MkdirAll(emptyDir, 0755); err != nil {
		t.Fatalf("mkdir empty: %v", err)
	}

	rootQuiz := `id: root-drill
title: Root Drill
items:
  - prompt: "2 + 2 = ?"
    choices:
      - text: "4"
        correct: true
      - text: "5"
        correct: false
`
	nestedQuiz := `id: deriv-drill
title: Derivatives Drill
items:
  - prompt: "d/dx (x^2) = ?"
    choices:
      - text: "2x"
        correct: true
      - text: "x"
        correct: false
`

	if err := os.WriteFile(filepath.Join(qDir, "root.yaml"), []byte(rootQuiz), 0644); err != nil {
		t.Fatalf("write root.yaml: %v", err)
	}
	if err := os.WriteFile(filepath.Join(nestedDir, "derivatives.yaml"), []byte(nestedQuiz), 0644); err != nil {
		t.Fatalf("write derivatives.yaml: %v", err)
	}

	summaries, err := List(tmpDir)
	if err != nil {
		t.Fatalf("List() failed: %v", err)
	}
	if len(summaries) != 2 {
		t.Fatalf("expected 2 quizzes (empty dirs ignored), got %d", len(summaries))
	}

	byID := make(map[string]StandaloneQuizSummaryDTO, len(summaries))
	for _, s := range summaries {
		byID[s.ID] = s
	}

	if got := byID["root-drill"].FolderPath; got != "" {
		t.Fatalf("expected root-drill FolderPath '', got %q", got)
	}
	if got := byID["deriv-drill"].FolderPath; got != "unit-1/week-2" {
		t.Fatalf("expected deriv-drill FolderPath 'unit-1/week-2', got %q", got)
	}

	detail, err := Get(tmpDir, "deriv-drill")
	if err != nil {
		t.Fatalf("Get(deriv-drill) failed: %v", err)
	}
	if detail.FolderPath != "unit-1/week-2" {
		t.Fatalf("expected Get() FolderPath 'unit-1/week-2', got %q", detail.FolderPath)
	}
}

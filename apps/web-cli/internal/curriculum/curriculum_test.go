package curriculum

import (
	"os"
	"path/filepath"
	"testing"

	"qst-web/cli/internal/graph"
	"qst-web/cli/internal/quiz"
	"qst-web/cli/internal/quizzes"
)

func writeCurriculumFile(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
		t.Fatalf("mkdir %s: %v", path, err)
	}
	if err := os.WriteFile(path, []byte(content), 0644); err != nil {
		t.Fatalf("write %s: %v", path, err)
	}
}

func TestLoadAllParsesShorthandAndResolvesStaticMetadata(t *testing.T) {
	root := t.TempDir()
	writeCurriculumFile(t, filepath.Join(root, "curriculums", "systems", "intro.yaml"), `title: Systems Intro
subtitle: Core foundations
tags:
  - systems
units:
  - id: u1
    title: Memory Basics
    guides:
      - variables
      - id: pointers
        title: Pointers Deep Dive
    quizzes:
      - basics-drill
      - id: upcoming-quiz
        mastery_threshold: 0.9
    readings:
      - title: Chapter 1
        url: https://example.com/ch1
      - title: Bonus Reading
        url: https://example.com/bonus
        optional: true
    projects:
      - title: Allocator Lab
        path: labs/alloc
        commands:
          test: go test ./...
    materials:
      - title: Cheat Sheet
        path: .materials/sheet.pdf
    done_criteria:
      - Explain stack vs heap
signoff_checklist:
  - Pass capstone review
`)

	g := &graph.GraphDTO{
		Guides: []graph.GuideSummaryDTO{
			{ID: "variables", Scope: "definition", LineCount: 24},
		},
	}
	qs := []quizzes.StandaloneQuizDetailDTO{
		{
			ID:    "basics-drill",
			Title: "Basics Drill",
			Items: []quiz.QuizItemDTO{{ID: "QZ1"}, {ID: "QZ2"}},
		},
	}

	list, err := LoadAll(root, g, qs, map[string]int{"variables": 3})
	if err != nil {
		t.Fatalf("LoadAll failed: %v", err)
	}
	if len(list) != 1 {
		t.Fatalf("expected 1 curriculum, got %d", len(list))
	}

	c := list[0]
	if c.ID != "systems/intro" {
		t.Fatalf("expected id 'systems/intro', got %q", c.ID)
	}
	if c.FolderPath != "systems" {
		t.Fatalf("expected folder_path 'systems', got %q", c.FolderPath)
	}
	if len(c.Units) != 1 {
		t.Fatalf("expected 1 unit, got %d", len(c.Units))
	}

	u := c.Units[0]
	if u.Guides[0].Status != "available" || u.Guides[0].ItemCount != 3 || u.Guides[0].LineCount != 24 {
		t.Fatalf("unexpected available guide ref: %+v", u.Guides[0])
	}
	if u.Guides[1].Status != "planned" || u.Guides[1].Title != "Pointers Deep Dive" {
		t.Fatalf("unexpected planned guide ref: %+v", u.Guides[1])
	}
	if u.Quizzes[0].Status != "available" || u.Quizzes[0].ItemCount != 2 || u.Quizzes[0].MasteryThreshold != DefaultQuizMasteryThreshold {
		t.Fatalf("unexpected available quiz ref: %+v", u.Quizzes[0])
	}
	if u.Quizzes[1].Status != "planned" || u.Quizzes[1].MasteryThreshold != 0.9 {
		t.Fatalf("unexpected planned quiz ref: %+v", u.Quizzes[1])
	}
	if u.Progress.ReadingsTotal != 1 || u.Progress.QuizzesTotal != 1 || u.Progress.ProjectsTotal != 1 || u.Progress.CriteriaTotal != 1 {
		t.Fatalf("unexpected unit required totals: %+v", u.Progress)
	}
	if c.Progress.Total != 5 || c.Progress.SignoffTotal != 1 || c.Progress.PlannedGuides != 1 || c.Progress.PlannedQuizzes != 1 {
		t.Fatalf("unexpected track progress summary: %+v", c.Progress)
	}
	if u.DoneCriteria[0].CheckKey != "curriculum:systems/intro:unit:u1:criterion:item_1" {
		t.Fatalf("unexpected criterion check_key: %q", u.DoneCriteria[0].CheckKey)
	}
	if c.SignoffChecklist[0].CheckKey != "curriculum:systems/intro:signoff:item_1" {
		t.Fatalf("unexpected signoff check_key: %q", c.SignoffChecklist[0].CheckKey)
	}
}

func TestLoadAllRejectsDuplicateIDs(t *testing.T) {
	root := t.TempDir()
	writeCurriculumFile(t, filepath.Join(root, "curriculums", "a.yaml"), "id: dup\ntitle: A\n")
	writeCurriculumFile(t, filepath.Join(root, "curriculums", "b.yaml"), "id: dup\ntitle: B\n")

	if _, err := LoadAll(root, nil, nil, nil); err == nil {
		t.Fatalf("expected duplicate curriculum ID error")
	}
}

package curriculum

import (
	"os"
	"path/filepath"
	"testing"

	"qst-studio/internal/practice"
)

func setupTestGraph(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()

	// Manifest
	if err := os.WriteFile(filepath.Join(dir, "manifest.yaml"), []byte("title: Test Graph\nscopes:\n  - definition\n"), 0644); err != nil {
		t.Fatalf("write manifest: %v", err)
	}

	// Guide
	if err := os.MkdirAll(filepath.Join(dir, "Core"), 0755); err != nil {
		t.Fatalf("mkdir Core: %v", err)
	}
	if err := os.WriteFile(filepath.Join(dir, "Core", "Variables.md"), []byte("---\nscope: definition\n---\nVariables guide body\n"), 0644); err != nil {
		t.Fatalf("write guide: %v", err)
	}

	// items.yaml for guide mastery check
	itemsYAML := `items:
  - id: Q_VAR_1
    guide_id: Variables
    segment: "1-1"
    scope: definition
    type: true_false
    prompt: "Is x a variable?"
    choices:
      - id: c1
        text: "True"
        correct: true
      - id: c2
        text: "False"
        correct: false
`
	if err := os.WriteFile(filepath.Join(dir, "items.yaml"), []byte(itemsYAML), 0644); err != nil {
		t.Fatalf("write items.yaml: %v", err)
	}

	// Standalone quiz (5 items)
	if err := os.MkdirAll(filepath.Join(dir, "quizzes"), 0755); err != nil {
		t.Fatalf("mkdir quizzes: %v", err)
	}
	quizYAML := `id: vars-drill
title: "Variables Drill"
items:
  - id: Q1
    type: true_false
    prompt: "Q1"
    choices:
      - { id: c1, text: "True", correct: true }
      - { id: c2, text: "False", correct: false }
  - id: Q2
    type: true_false
    prompt: "Q2"
    choices:
      - { id: c1, text: "True", correct: true }
      - { id: c2, text: "False", correct: false }
  - id: Q3
    type: true_false
    prompt: "Q3"
    choices:
      - { id: c1, text: "True", correct: true }
      - { id: c2, text: "False", correct: false }
  - id: Q4
    type: true_false
    prompt: "Q4"
    choices:
      - { id: c1, text: "True", correct: true }
      - { id: c2, text: "False", correct: false }
  - id: Q5
    type: true_false
    prompt: "Q5"
    choices:
      - { id: c1, text: "True", correct: true }
      - { id: c2, text: "False", correct: false }
`
	if err := os.WriteFile(filepath.Join(dir, "quizzes", "vars-drill.yaml"), []byte(quizYAML), 0644); err != nil {
		t.Fatalf("write quiz: %v", err)
	}

	// .materials/ and .micro-projects/
	if err := os.MkdirAll(filepath.Join(dir, ".materials", "study-guides"), 0755); err != nil {
		t.Fatalf("mkdir .materials: %v", err)
	}
	if err := os.WriteFile(filepath.Join(dir, ".materials", "study-guides", "week1.pdf"), []byte("%PDF-1.4\n"), 0644); err != nil {
		t.Fatalf("write material pdf: %v", err)
	}
	if err := os.MkdirAll(filepath.Join(dir, ".micro-projects", "proj1"), 0755); err != nil {
		t.Fatalf("mkdir .micro-projects: %v", err)
	}

	// curriculums/
	if err := os.MkdirAll(filepath.Join(dir, "curriculums", "tracks"), 0755); err != nil {
		t.Fatalf("mkdir curriculums: %v", err)
	}
	currYAML := `id: core-track
title: "Core Track"
subtitle: "Test Sprint"
timeline: "1 week"
tags: [test]
units:
  - id: week-1
    title: "Week 1"
    goal: "Learn variables"
    time_budget: "5 hrs"
    guides:
      - Variables
      - id: Closures
        suggested_path: "Core/Closures.md"
    quizzes:
      - vars-drill
      - id: planned-quiz
        suggested_path: "quizzes/planned-quiz.yaml"
    readings:
      - id: r1
        title: "Required Reading"
        url: "https://example.com/r1"
      - id: r2
        title: "Optional Reading"
        url: "https://example.com/r2"
        optional: true
    projects:
      - id: p1
        title: "Project 1"
        path: ".micro-projects/proj1"
        commands:
          test: "npm test"
    materials:
      - title: "Week 1 PDF"
        path: ".materials/study-guides/week1.pdf"
      - title: "Missing PDF"
        path: ".materials/study-guides/missing.pdf"
    done_criteria:
      - "Bare string criterion"
      - id: c-explicit
        text: "Explicit criterion"
signoff_checklist:
  - id: s1
    text: "Capstone ready"
`
	if err := os.WriteFile(filepath.Join(dir, "curriculums", "tracks", "core.yaml"), []byte(currYAML), 0644); err != nil {
		t.Fatalf("write curriculum: %v", err)
	}
	return dir
}

func TestCurriculumResolutionAndCompositeProgress(t *testing.T) {
	dir := setupTestGraph(t)

	// Record 1 guide practice hit and 4/5 quiz hits (80% -> auto-completes quiz!)
	if err := practice.RecordAttempt(dir, "Q_VAR_1", "Variables", true); err != nil {
		t.Fatalf("RecordAttempt: %v", err)
	}
	for _, qid := range []string{"Q1", "Q2", "Q3", "Q4"} {
		if err := practice.RecordQuizAttempt(dir, "vars-drill", qid, true); err != nil {
			t.Fatalf("RecordQuizAttempt %s: %v", qid, err)
		}
	}
	if err := practice.RecordQuizAttempt(dir, "vars-drill", "Q5", false); err != nil {
		t.Fatalf("RecordQuizAttempt Q5: %v", err)
	}

	// Manually check off r1 (required reading) and r2 (optional reading - should NOT affect total/completed)
	if _, err := practice.SetCurriculumCheck(dir, practice.CurriculumUnitItemKey("core-track", "week-1", "reading", "r1"), true); err != nil {
		t.Fatalf("SetCurriculumCheck r1: %v", err)
	}
	if _, err := practice.SetCurriculumCheck(dir, practice.CurriculumUnitItemKey("core-track", "week-1", "reading", "r2"), true); err != nil {
		t.Fatalf("SetCurriculumCheck r2: %v", err)
	}

	summaries, err := List(dir)
	if err != nil {
		t.Fatalf("List failed: %v", err)
	}
	if len(summaries) != 1 {
		t.Fatalf("expected 1 curriculum summary, got %d", len(summaries))
	}
	if summaries[0].FolderPath != "tracks" {
		t.Fatalf("expected folder_path 'tracks', got %q", summaries[0].FolderPath)
	}

	detail, err := Get(dir, "core-track")
	if err != nil {
		t.Fatalf("Get failed: %v", err)
	}
	if len(detail.Units) != 1 {
		t.Fatalf("expected 1 unit, got %d", len(detail.Units))
	}

	u := detail.Units[0]

	// Guides: Variables available with 1/1 mastered; Closures planned
	if len(u.Guides) != 2 {
		t.Fatalf("expected 2 guides, got %d", len(u.Guides))
	}
	if u.Guides[0].Status != "available" || u.Guides[0].MasteredCount != 1 || u.Guides[0].ItemCount != 1 {
		t.Fatalf("unexpected guide[0]: %+v", u.Guides[0])
	}
	if u.Guides[1].Status != "planned" || u.Guides[1].SuggestedPath != "Core/Closures.md" {
		t.Fatalf("unexpected guide[1]: %+v", u.Guides[1])
	}

	// Quizzes: vars-drill available & auto-completed at 4/5 = 0.80; planned-quiz planned
	if len(u.Quizzes) != 2 {
		t.Fatalf("expected 2 quizzes, got %d", len(u.Quizzes))
	}
	if u.Quizzes[0].Status != "available" || !u.Quizzes[0].AutoCompleted || !u.Quizzes[0].Completed {
		t.Fatalf("expected vars-drill auto-completed at 80%%, got %+v", u.Quizzes[0])
	}
	if u.Quizzes[1].Status != "planned" {
		t.Fatalf("expected planned-quiz to be planned, got %+v", u.Quizzes[1])
	}

	// Materials & Projects existence
	if !u.Projects[0].Exists {
		t.Fatalf("expected project path to exist")
	}
	if !u.Materials[0].Exists || u.Materials[1].Exists {
		t.Fatalf("unexpected materials existence: %+v", u.Materials)
	}

	// Bare string criterion gets deterministic fallback ID item_1
	if u.DoneCriteria[0].ID != "item_1" || u.DoneCriteria[1].ID != "c-explicit" {
		t.Fatalf("unexpected criteria IDs: %+v", u.DoneCriteria)
	}

	// Composite unit progress denominator:
	// 1 required reading (r1, done) + 1 required project (p1, not done) + 2 done_criteria (not done) + 1 required available quiz (vars-drill, auto-done)
	// = 5 total, 2 completed -> 40% (r2 optional reading and planned-quiz excluded!)
	if u.Progress.Total != 5 || u.Progress.Completed != 2 || u.Progress.Percent != 40 {
		t.Fatalf("expected unit progress 2/5 (40%%), got %+v", u.Progress)
	}

	// Track progress includes 1 signoff item (not done) -> 2/6 = 33%
	if detail.Progress.Total != 6 || detail.Progress.Completed != 2 || detail.Progress.Percent != 33 {
		t.Fatalf("expected track progress 2/6 (33%%), got %+v", detail.Progress)
	}
	if detail.Progress.PlannedGuides != 1 || detail.Progress.PlannedQuizzes != 1 {
		t.Fatalf("expected 1 planned guide & 1 planned quiz, got %+v", detail.Progress)
	}
}

func TestValidateMaterialPathSecurity(t *testing.T) {
	dir := setupTestGraph(t)

	// Valid .materials file
	if _, err := ValidateMaterialPath(dir, ".materials/study-guides/week1.pdf"); err != nil {
		t.Fatalf("expected valid material path to pass, got %v", err)
	}

	// Traversal attempts must fail
	badPaths := []string{
		"../etc/passwd",
		".materials/../../etc/passwd",
		"/etc/passwd",
		"manifest.yaml",                        // inside workspace, but outside .materials/.references
		".materials/study-guides",              // directory, not file
		".materials/study-guides/missing.pdf",  // does not exist
	}
	for _, p := range badPaths {
		if _, err := ValidateMaterialPath(dir, p); err == nil {
			t.Fatalf("expected ValidateMaterialPath(%q) to fail, but it succeeded", p)
		}
	}

	// Disallowed extension inside .materials/ must fail
	if err := os.WriteFile(filepath.Join(dir, ".materials", "script.sh"), []byte("#!/bin/sh\n"), 0644); err != nil {
		t.Fatalf("write script.sh: %v", err)
	}
	if _, err := ValidateMaterialPath(dir, ".materials/script.sh"); err == nil {
		t.Fatalf("expected .sh extension inside .materials/ to be rejected")
	}

	// Symlink escaping workspace must fail
	outside := filepath.Join(t.TempDir(), "secret.pdf")
	if err := os.WriteFile(outside, []byte("%PDF-1.4\n"), 0644); err != nil {
		t.Fatalf("write outside file: %v", err)
	}
	linkPath := filepath.Join(dir, ".materials", "escape.pdf")
	if err := os.Symlink(outside, linkPath); err == nil {
		if _, err := ValidateMaterialPath(dir, ".materials/escape.pdf"); err == nil {
			t.Fatalf("expected symlink escaping workspace to be rejected")
		}
	}
}

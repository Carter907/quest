package workspace

import (
	"fmt"
	"maps"
	"strings"

	"github.com/Carter907/quest/packages/qst-core/curriculum"
	"github.com/Carter907/quest/packages/qst-core/graph"
	"github.com/Carter907/quest/packages/qst-core/internal/atomicfile"
	"github.com/Carter907/quest/packages/qst-core/internal/graphlock"
	"github.com/Carter907/quest/packages/qst-core/journal"
	"github.com/Carter907/quest/packages/qst-core/practice"
	"github.com/Carter907/quest/packages/qst-core/quiz"
	"github.com/Carter907/quest/packages/qst-core/quizzes"
)

type ImpactPreviewDTO struct {
	GuideID                    string                         `json:"guide_id"`
	NewGuideID                 string                         `json:"new_guide_id,omitempty"`
	ReferencingPrereqGuides    []string                       `json:"referencing_prereq_guides"`
	ReferencingSubGuideParents []graph.SubGuideRefImpactDTO   `json:"referencing_sub_guide_parents"`
	ReferencingTours           []string                       `json:"referencing_tours"`
	QuizItemCount              int                            `json:"quiz_item_count"`
	CurriculumRefs             []curriculum.GuideRefImpactDTO `json:"curriculum_refs"`
	QuizRefs                   []quizzes.GuideRefImpactDTO    `json:"quiz_refs"`
	PracticeRecordCount        int                            `json:"practice_record_count"`
	NoteCount                  int                            `json:"note_count"`
	BlockingErrors             []graph.ValidationIssueDTO     `json:"blocking_errors"`
	CanProceed                 bool                           `json:"can_proceed"`
}

type DeleteGuideOptions struct {
	UnlinkReferences bool   `json:"unlink_references"`
	ItemAction       string `json:"item_action"` // "delete" | "orphan"
}

func collectCrossWorkspaceImpact(dirPath string, snap *graph.GraphSnapshot, guideID string) (*ImpactPreviewDTO, error) {
	graphImpact := graph.InspectGraphImpact(snap, guideID)

	quizCount, err := quiz.CountItemsForGuide(dirPath, guideID)
	if err != nil {
		return nil, err
	}
	currRefs, err := curriculum.FindGuideRefs(dirPath, guideID)
	if err != nil {
		return nil, err
	}
	if currRefs == nil {
		currRefs = []curriculum.GuideRefImpactDTO{}
	}
	quizRefs, err := quizzes.FindGuideRefs(dirPath, guideID)
	if err != nil {
		return nil, err
	}
	practiceCount, err := practice.CountRecordsForGuide(dirPath, guideID)
	if err != nil {
		return nil, err
	}
	noteCounts, err := journal.CountByGuide(dirPath)
	if err != nil {
		return nil, err
	}

	return &ImpactPreviewDTO{
		GuideID:                    guideID,
		ReferencingPrereqGuides:    graphImpact.ReferencingPrereqGuides,
		ReferencingSubGuideParents: graphImpact.ReferencingSubGuideParents,
		ReferencingTours:           graphImpact.ReferencingTours,
		QuizItemCount:              quizCount,
		CurriculumRefs:             currRefs,
		QuizRefs:                   quizRefs,
		PracticeRecordCount:        practiceCount,
		NoteCount:                  noteCounts[guideID],
		BlockingErrors:             []graph.ValidationIssueDTO{},
		CanProceed:                 true,
	}, nil
}

// PreviewRenameGuide computes all workspace references and validation errors for renaming oldID -> newID.
func PreviewRenameGuide(dirPath string, oldID string, newID string) (*ImpactPreviewDTO, error) {
	snap, err := graph.LoadSnapshot(dirPath)
	if err != nil {
		return nil, err
	}
	if _, exists := snap.Guides[oldID]; !exists {
		return nil, fmt.Errorf("guide %q not found", oldID)
	}

	preview, err := collectCrossWorkspaceImpact(dirPath, snap, oldID)
	if err != nil {
		return nil, err
	}
	preview.NewGuideID = strings.TrimSpace(newID)

	plan, err := graph.PlanRename(snap, oldID, newID)
	if err != nil {
		return nil, err
	}
	if plan.BlockingErrors != nil {
		preview.BlockingErrors = plan.BlockingErrors
	}
	preview.CanProceed = plan.CanProceed
	return preview, nil
}

// RenameGuide validates and atomically renames a guide across the graph, manifest tours,
// items.yaml, curriculums/*.yaml, .practice_history.json, .notes.json, and quizzes/*.yaml.
func RenameGuide(dirPath string, oldID string, newID string) (*graph.GraphMutationResultDTO, error) {
	unlock, err := graphlock.Lock(dirPath)
	if err != nil {
		return nil, err
	}
	defer unlock()

	snap, err := graph.LoadSnapshot(dirPath)
	if err != nil {
		return nil, err
	}

	cleanNew := strings.TrimSpace(newID)
	plan, err := graph.PlanRename(snap, oldID, cleanNew)
	if err != nil {
		return nil, err
	}
	if !plan.CanProceed {
		return &graph.GraphMutationResultDTO{
			Saved:      false,
			DirPath:    dirPath,
			Validation: graph.FinalizeValidation(plan.BlockingErrors),
		}, nil
	}

	res, err := graph.ExecuteRename(dirPath, snap, plan, cleanNew)
	if err != nil {
		return nil, err
	}

	if _, err := quiz.RenameGuideRefs(dirPath, oldID, cleanNew); err != nil {
		return nil, fmt.Errorf("renamed guide in graph, but failed updating items.yaml: %w", err)
	}
	if _, err := curriculum.RenameGuideRefs(dirPath, oldID, cleanNew); err != nil {
		return nil, fmt.Errorf("renamed guide in graph, but failed updating curriculums: %w", err)
	}
	if _, err := practice.RenameGuideRefs(dirPath, oldID, cleanNew); err != nil {
		return nil, fmt.Errorf("renamed guide in graph, but failed updating practice history: %w", err)
	}
	if err := journal.RenameGuideRefs(dirPath, oldID, cleanNew); err != nil {
		return nil, fmt.Errorf("renamed guide in graph, but failed updating notes: %w", err)
	}
	if _, err := quizzes.RenameGuideRefs(dirPath, oldID, cleanNew); err != nil {
		return nil, fmt.Errorf("renamed guide in graph, but failed updating quizzes: %w", err)
	}

	res.Validation = graph.AddQuestionIssues(dirPath, plan.UpdatedGuides, res.Validation)
	return res, nil
}

// PreviewDeleteGuide computes all workspace references and blocking errors for deleting guideID.
func PreviewDeleteGuide(dirPath string, guideID string, unlinkReferences bool) (*ImpactPreviewDTO, error) {
	snap, err := graph.LoadSnapshot(dirPath)
	if err != nil {
		return nil, err
	}
	if _, exists := snap.Guides[guideID]; !exists {
		return nil, fmt.Errorf("guide %q not found", guideID)
	}

	preview, err := collectCrossWorkspaceImpact(dirPath, snap, guideID)
	if err != nil {
		return nil, err
	}

	plan, err := graph.PlanDelete(snap, guideID, unlinkReferences)
	if err != nil {
		return nil, err
	}
	if plan.BlockingErrors != nil {
		preview.BlockingErrors = plan.BlockingErrors
	}
	preview.CanProceed = plan.CanProceed
	return preview, nil
}

// DeleteGuide validates and atomically deletes a guide, optionally unlinking graph, tour, quiz and curriculum
// references and deleting or orphaning linked items.yaml questions. Questions inside a quiz always stay.
func DeleteGuide(dirPath string, guideID string, opts DeleteGuideOptions) (*graph.GraphMutationResultDTO, error) {
	unlock, err := graphlock.Lock(dirPath)
	if err != nil {
		return nil, err
	}
	defer unlock()

	snap, err := graph.LoadSnapshot(dirPath)
	if err != nil {
		return nil, err
	}

	itemAction := strings.ToLower(strings.TrimSpace(opts.ItemAction))
	if itemAction == "" {
		itemAction = "orphan"
	}
	if itemAction != "delete" && itemAction != "orphan" {
		return nil, fmt.Errorf("unsupported item_action %q (expected \"delete\" or \"orphan\")", opts.ItemAction)
	}

	plan, err := graph.PlanDelete(snap, guideID, opts.UnlinkReferences)
	if err != nil {
		return nil, err
	}
	if !plan.CanProceed {
		return &graph.GraphMutationResultDTO{
			Saved:      false,
			DirPath:    dirPath,
			Validation: graph.FinalizeValidation(plan.BlockingErrors),
		}, nil
	}

	// Plan these before the first write, so that a file that can't be read changes nothing.
	studyFiles := make(map[string][]byte)
	if opts.UnlinkReferences {
		if studyFiles, err = quizzes.PlanGuideRemoval(dirPath, guideID); err != nil {
			return nil, err
		}
		curriculumFiles, err := curriculum.PlanGuideRemoval(dirPath, guideID)
		if err != nil {
			return nil, err
		}
		maps.Copy(studyFiles, curriculumFiles)
	}

	res, err := graph.ExecuteDelete(dirPath, snap, plan)
	if err != nil {
		return nil, err
	}

	for path, data := range studyFiles {
		if err := atomicfile.Write(path, data); err != nil {
			return nil, fmt.Errorf("deleted guide from graph, but failed updating %s: %w", path, err)
		}
	}

	if itemAction == "delete" {
		if _, err := quiz.DeleteItemsForGuide(dirPath, guideID); err != nil {
			return nil, fmt.Errorf("deleted guide from graph, but failed deleting items.yaml entries: %w", err)
		}
		if _, err := practice.DeleteRecordsForGuide(dirPath, guideID); err != nil {
			return nil, fmt.Errorf("deleted guide from graph, but failed cleaning practice history: %w", err)
		}
	}

	res.Validation = graph.AddQuestionIssues(dirPath, plan.UpdatedGuides, res.Validation)
	return res, nil
}

import type {
  curriculum as uiCurriculum,
  graph as uiGraph,
  quiz as uiQuiz,
  quizzes as uiQuizzes
} from '@qst/ui/models';

export type { practice } from '@qst/ui/models';

// What Studio reads and saves beyond the learner's types in @qst/ui. `WailsClient` returns these from the generated
// bindings without casts, so `make check` fails if a Go type stops matching.

export namespace graph {
  export type SubGuideDTO = uiGraph.SubGuideDTO;
  export type TourDTO = uiGraph.TourDTO;

  export interface GuideSummaryDTO extends uiGraph.GuideSummaryDTO {
    folder_path: string;
    has_frontmatter: boolean;
    parse_error?: string;
  }

  export interface GraphDTO extends uiGraph.GraphDTO {
    authors: string[];
    license: string;
    manifest_file: string;
    manifest_revision: string;
    guides: GuideSummaryDTO[];
  }

  export interface GuideDetailDTO extends uiGraph.GuideDetailDTO {
    path: string;
    folder_path: string;
    raw_content: string;
    modified_at: number;
    revision: string;
    has_frontmatter: boolean;
    parse_error?: string;
  }

  export interface GraphStatsDTO {
    total_guides: number;
    total_prereq_edges: number;
    total_sub_guide_edges: number;
    scope_distribution: Record<string, number>;
    max_prereq_depth: number;
    max_hierarchy_depth: number;
    orphan_guide_ids: string[];
    tour_count: number;
  }

  export interface ValidationIssueDTO {
    severity: string;
    code: string;
    guide_id?: string;
    field?: string;
    line?: number;
    message: string;
  }

  export interface ValidationResultDTO {
    valid: boolean;
    error_count: number;
    warning_count: number;
    issues: ValidationIssueDTO[];
  }

  /** The result of an edit. `saved` is false when validation refused it. */
  export interface GraphMutationResultDTO {
    saved: boolean;
    dir_path?: string;
    validation: ValidationResultDTO;
    graph?: GraphDTO;
    guide?: GuideDetailDTO;
    stats?: GraphStatsDTO;
  }

  export interface ManifestInputDTO {
    title: string;
    description: string;
    authors?: string[];
    license?: string;
    scopes: string[];
    relaxed_subguides: boolean;
    strict_coverage: boolean;
    require_subguides: boolean;
    tours: TourDTO[];
    /** The `manifest_revision` the edit started from. Leave it out to create a graph. */
    base_revision?: string;
  }

  export interface CreateGuideRequest {
    id: string;
    folder_path: string;
    scope: string;
    body: string;
    prerequisites: string[];
    sub_guides: SubGuideDTO[];
    tags: string[];
  }

  export interface SaveGuideRequest {
    id: string;
    raw_mode: boolean;
    raw_content: string;
    scope: string;
    body: string;
    prerequisites: string[];
    sub_guides: SubGuideDTO[];
    tags: string[];
    /** The `revision` the edit started from. */
    base_revision: string;
  }

  export interface SubGuideRefImpactDTO {
    parent_guide_id: string;
    segment: string;
    remaining_sub_guide_count: number;
    would_violate_require_subguides: boolean;
  }
}

export namespace quiz {
  export type QuizItemDTO = uiQuiz.QuizItemDTO;
  export type NumericSpecDTO = uiQuiz.NumericSpecDTO;
  export type MathSpecDTO = uiQuiz.MathSpecDTO;
  export type SpellingSpecDTO = uiQuiz.SpellingSpecDTO;

  /** A question with the revision to pass back when saving it. */
  export interface EditableItem extends QuizItemDTO {
    revision: string;
  }
}

export namespace quizzes {
  export type StandaloneQuizSummaryDTO = uiQuizzes.StandaloneQuizSummaryDTO;
  export type StandaloneQuizDetailDTO = uiQuizzes.StandaloneQuizDetailDTO;

  export interface GuideRefImpactDTO {
    quiz_title: string;
    file_path: string;
    related: boolean;
    question_count: number;
  }
}

export namespace curriculum {
  export type CurriculumSummaryDTO = uiCurriculum.CurriculumSummaryDTO;

  export interface CurriculumDetailDTO extends uiCurriculum.CurriculumDetailDTO {
    revision: string;
  }

  export interface CriterionInputDTO {
    id: string;
    text: string;
  }

  export interface MaterialInputDTO {
    title: string;
    path: string;
  }

  export interface ProjectInputDTO {
    id: string;
    title: string;
    summary: string;
    path: string;
    commands: Record<string, string>;
    optional: boolean;
  }

  export interface ReadingInputDTO {
    id: string;
    title: string;
    url: string;
    source: string;
    optional: boolean;
  }

  export interface QuizRefInputDTO {
    id: string;
    title: string;
    suggested_path: string;
    mastery_threshold: number;
    optional: boolean;
  }

  export interface GuideRefInputDTO {
    id: string;
    title: string;
    suggested_path: string;
    optional: boolean;
  }

  export interface UnitInputDTO {
    id: string;
    title: string;
    goal: string;
    time_budget: string;
    topics: string[];
    guides: GuideRefInputDTO[];
    quizzes: QuizRefInputDTO[];
    readings: ReadingInputDTO[];
    projects: ProjectInputDTO[];
    materials: MaterialInputDTO[];
    done_criteria: CriterionInputDTO[];
  }

  export interface CurriculumInputDTO {
    id: string;
    title: string;
    subtitle: string;
    description: string;
    profile: string;
    target_outcome: string;
    timeline: string;
    tags: string[];
    resources: uiCurriculum.CurriculumResourcesDTO;
    units: UnitInputDTO[];
    signoff_checklist: CriterionInputDTO[];
    /** The `revision` the edit started from. Leave it out to create a curriculum. */
    base_revision?: string;
  }

  export interface CreateCurriculumRequest {
    folder_path: string;
    curriculum: CurriculumInputDTO;
  }

  export interface RenameCurriculumResultDTO {
    new_id: string;
    new_file_path: string;
    migrated_checks: number;
  }

  export interface DeleteCurriculumResultDTO {
    deleted_file_path: string;
    cleared_checks: number;
  }

  export interface GuideRefImpactDTO {
    curriculum_id: string;
    curriculum_title: string;
    unit_id: string;
    unit_title: string;
    file_path: string;
  }
}

export namespace workspace {
  export interface DeleteGuideOptions {
    unlink_references: boolean;
    item_action: 'delete' | 'orphan';
  }

  /** What renaming or deleting a guide would change. */
  export interface ImpactPreviewDTO {
    guide_id: string;
    new_guide_id?: string;
    referencing_prereq_guides: string[];
    referencing_sub_guide_parents: graph.SubGuideRefImpactDTO[];
    referencing_tours: string[];
    quiz_item_count: number;
    curriculum_refs: curriculum.GuideRefImpactDTO[];
    quiz_refs: quizzes.GuideRefImpactDTO[];
    practice_record_count: number;
    blocking_errors: graph.ValidationIssueDTO[];
    can_proceed: boolean;
  }
}

export namespace stt {
  export interface Status {
    ready: boolean;
    binary_path: string;
    model_path: string;
    model_name: string;
    setup_dir: string;
    missing: string[];
  }

  export interface TranscribeResult {
    text: string;
    duration_sec: number;
  }
}

export namespace graph {
  export interface SubGuideDTO {
    guide: string;
    segment: string;
  }

  export interface GuideSummaryDTO {
    id: string;
    scope: string;
    folder_path?: string;
    line_count: number;
    prerequisites: string[];
    sub_guides: SubGuideDTO[];
    data_path?: string;
  }

  /** A work that a graph is based on. */
  export interface SourceDTO {
    title: string;
    by?: string;
    url?: string;
    note?: string;
  }

  export interface TourDTO {
    name: string;
    guides: string[];
  }

  export interface GraphDTO {
    title: string;
    description: string;
    scopes: string[];
    relaxed_subguides?: boolean;
    strict_coverage?: boolean;
    require_subguides?: boolean;
    guides: GuideSummaryDTO[];
    tours: TourDTO[];
  }

  export interface GuideDetailDTO {
    id: string;
    scope: string;
    folder_path?: string;
    body: string;
    line_count: number;
    prerequisites: string[];
    sub_guides: SubGuideDTO[];
    tags: string[];
  }
}

export namespace quiz {
  export interface QuizChoiceDTO {
    id: string;
    text: string;
    correct: boolean;
    feedback?: string;
  }

  export interface NumericSpecDTO {
    value?: number;
    tolerance?: number;
    tolerance_type?: string;
    min?: number;
    max?: number;
    unit?: string;
    display_answer?: string;
  }

  export interface MathSpecDTO {
    answer?: string;
    answers?: string[];
    grading_mode?: string;
    variables?: string[];
  }

  export interface SpellingSpecDTO {
    answer: string;
    accepted_answers?: string[];
    mask?: string;
    reveal_ratio?: number;
    case_sensitive?: boolean;
    hint?: string;
  }

  export interface BlankDTO {
    type: string;
    answers?: string[];
    options?: string[];
    correct?: string;
    value?: number;
    tolerance?: number;
    tolerance_type?: string;
    min?: number;
    max?: number;
    unit?: string;
    display_answer?: string;
    answer?: string;
    grading_mode?: string;
    variables?: string[];
  }

  export interface MatchingPairDTO {
    prompt: string;
    target: string;
  }

  export interface QuizItemDTO {
    id: string;
    title?: string;
    guide_id: string;
    segment: string;
    scope: string;
    type: string;
    points?: number;
    prompt: string;
    feedback?: string;
    choices?: QuizChoiceDTO[];
    blanks?: Record<string, BlankDTO>;
    numeric?: NumericSpecDTO;
    math?: MathSpecDTO;
    spelling?: SpellingSpecDTO;
    pairs?: MatchingPairDTO[];
    distractors?: string[];
    items?: string[];
    top_label?: string;
    bottom_label?: string;
    solution?: string;
    created_at?: string;
  }

  export interface PracticeDeckOptions {
    scope: string;
    anchor_guide_id: string;
    tour_name: string;
    filter_scopes: string[];
  }
}

export namespace practice {
  export interface PracticeRecordDTO {
    item_id: string;
    guide_id: string;
    attempts: number;
    correct_count: number;
    last_correct: boolean;
    last_attempted_at: string;
  }

  export interface QuizPracticeRecordDTO {
    key: string;
    quiz_id: string;
    item_id: string;
    attempts: number;
    correct_count: number;
    last_correct: boolean;
    last_attempted_at: string;
  }
}

export namespace journal {
  /** Matches Note in engine/journal in the qst repository. */
  export interface NoteDTO {
    id: string;
    guide_id: string;
    /** What the note is about. Left out if it's the whole guide. */
    passages?: PassageDTO[];
    /** Markdown. */
    text: string;
    created_at: string;
    /** Also identifies this version of the note. */
    updated_at: string;
  }

  export interface PassageDTO {
    start: number;
    end: number;
    /** What the lines said, to find them again after the guide is edited. */
    quote: string;
  }
}

export namespace quizzes {
  export interface StandaloneQuizSummaryDTO {
    id: string;
    title: string;
    description: string;
    folder_path: string;
    tags: string[];
    related_guides: string[];
    item_count: number;
    /** Missing from graphs published before summaries listed their questions. */
    item_ids?: string[];
    data_path?: string;
  }

  export interface StandaloneQuizDetailDTO {
    id: string;
    title: string;
    description: string;
    folder_path: string;
    tags: string[];
    related_guides: string[];
    items: quiz.QuizItemDTO[];
  }
}

export namespace curriculum {
  export interface ResourceLinkDTO {
    title: string;
    url: string;
    note: string;
  }

  export interface TriageRowDTO {
    priority: string;
    section: string;
    note: string;
  }

  export interface ResourceTriageDTO {
    source: string;
    path: string;
    rows: TriageRowDTO[];
  }

  export interface CurriculumResourcesDTO {
    primary_spine: ResourceLinkDTO[];
    triage: ResourceTriageDTO[];
  }

  export interface CurriculumGuideRefDTO {
    id: string;
    title: string;
    suggested_path: string;
    optional: boolean;
    status: string; // "available" | "planned"
    scope: string;
    line_count: number;
    item_count: number;
    mastered_count: number;
    attempted_count: number;
    check_key: string;
    completed: boolean;
  }

  export interface CurriculumQuizRefDTO {
    id: string;
    title: string;
    suggested_path: string;
    mastery_threshold: number;
    optional: boolean;
    status: string; // "available" | "planned"
    item_count: number;
    mastered_count: number;
    attempted_count: number;
    mastery_ratio: number;
    auto_completed: boolean;
    manual_completed: boolean;
    completed: boolean;
    check_key: string;
  }

  export interface CurriculumReadingDTO {
    id: string;
    title: string;
    url: string;
    source: string;
    optional: boolean;
    check_key: string;
    completed: boolean;
  }

  export interface CurriculumProjectDTO {
    id: string;
    title: string;
    summary: string;
    path: string;
    exists: boolean;
    commands: Record<string, string>;
    optional: boolean;
    check_key: string;
    completed: boolean;
  }

  export interface CurriculumMaterialDTO {
    title: string;
    path: string;
    exists: boolean;
    data_path?: string;
  }

  export interface CurriculumCriterionDTO {
    id: string;
    text: string;
    check_key: string;
    completed: boolean;
  }

  export interface UnitProgressDTO {
    completed: number;
    total: number;
    percent: number;
    readings_completed: number;
    readings_total: number;
    projects_completed: number;
    projects_total: number;
    criteria_completed: number;
    criteria_total: number;
    quizzes_completed: number;
    quizzes_total: number;
    guides_available: number;
    guides_planned: number;
    quizzes_available: number;
    quizzes_planned: number;
  }

  export interface CurriculumUnitDTO {
    id: string;
    title: string;
    goal: string;
    time_budget: string;
    topics: string[];
    guides: CurriculumGuideRefDTO[];
    quizzes: CurriculumQuizRefDTO[];
    readings: CurriculumReadingDTO[];
    projects: CurriculumProjectDTO[];
    materials: CurriculumMaterialDTO[];
    done_criteria: CurriculumCriterionDTO[];
    progress: UnitProgressDTO;
  }

  export interface CurriculumProgressSummaryDTO {
    completed: number;
    total: number;
    percent: number;
    signoff_completed: number;
    signoff_total: number;
    planned_guides: number;
    planned_quizzes: number;
  }

  export interface CurriculumSummaryDTO {
    id: string;
    title: string;
    subtitle: string;
    description: string;
    profile: string;
    target_outcome: string;
    timeline: string;
    file_path?: string;
    folder_path: string;
    tags: string[];
    unit_count: number;
    data_path?: string;
    progress?: CurriculumProgressSummaryDTO;
  }

  export interface CurriculumDetailDTO {
    id: string;
    title: string;
    subtitle: string;
    description: string;
    profile: string;
    target_outcome: string;
    timeline: string;
    folder_path: string;
    tags: string[];
    resources: CurriculumResourcesDTO;
    units: CurriculumUnitDTO[];
    signoff_checklist: CurriculumCriterionDTO[];
    progress: CurriculumProgressSummaryDTO;
  }
}

/** A graph with its credits ready to show. */
export interface BundleGraphDTO extends graph.GraphDTO {
  subjects: string[];
  authors: string[];
  license: { name: string; url?: string } | null;
  sources: graph.SourceDTO[];
}

/** What the viewer needs to know about a graph before it opens a guide. */
export interface GraphOverview {
  graph: BundleGraphDTO;
  standalone_quizzes: quizzes.StandaloneQuizSummaryDTO[];
  curriculums?: curriculum.CurriculumSummaryDTO[];
  item_counts_by_guide: Record<string, number>;
}

export interface BundleManifest extends GraphOverview {
  schema_version: number;
  release_hash: string;
  built_at: string;
}

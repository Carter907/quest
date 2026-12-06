export namespace graph {
  export interface SubGuideDTO {
    guide: string;
    adherence: string;
    segment: string;
  }

  export interface GuideSummaryDTO {
    id: string;
    scope: string;
    line_count: number;
    prerequisites: string[];
    sub_guides: SubGuideDTO[];
    data_path?: string;
  }

  export interface TourDTO {
    name: string;
    guides: string[];
  }

  export interface GraphDTO {
    title: string;
    description: string;
    scopes: string[];
    adherences: string[];
    relaxed_subguides?: boolean;
    strict_coverage?: boolean;
    require_subguides?: boolean;
    guides: GuideSummaryDTO[];
    tours: TourDTO[];
  }

  export interface GuideDetailDTO {
    id: string;
    scope: string;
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

export namespace quizzes {
  export interface StandaloneQuizSummaryDTO {
    id: string;
    title: string;
    description: string;
    folder_path: string;
    tags: string[];
    related_guides: string[];
    item_count: number;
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

export interface BundleManifest {
  schema_version: number;
  release_hash: string;
  built_at: string;
  graph: graph.GraphDTO;
  standalone_quizzes: quizzes.StandaloneQuizSummaryDTO[];
  item_counts_by_guide: Record<string, number>;
}

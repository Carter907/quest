export namespace curriculum {
	
	export class CriterionInputDTO {
	    id: string;
	    text: string;
	
	    static createFrom(source: any = {}) {
	        return new CriterionInputDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.text = source["text"];
	    }
	}
	export class MaterialInputDTO {
	    title: string;
	    path: string;
	
	    static createFrom(source: any = {}) {
	        return new MaterialInputDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.title = source["title"];
	        this.path = source["path"];
	    }
	}
	export class ProjectInputDTO {
	    id: string;
	    title: string;
	    summary: string;
	    path: string;
	    commands: Record<string, string>;
	    optional: boolean;
	
	    static createFrom(source: any = {}) {
	        return new ProjectInputDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.summary = source["summary"];
	        this.path = source["path"];
	        this.commands = source["commands"];
	        this.optional = source["optional"];
	    }
	}
	export class ReadingInputDTO {
	    id: string;
	    title: string;
	    url: string;
	    source: string;
	    optional: boolean;
	
	    static createFrom(source: any = {}) {
	        return new ReadingInputDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.url = source["url"];
	        this.source = source["source"];
	        this.optional = source["optional"];
	    }
	}
	export class QuizRefInputDTO {
	    id: string;
	    title: string;
	    suggested_path: string;
	    mastery_threshold: number;
	    optional: boolean;
	
	    static createFrom(source: any = {}) {
	        return new QuizRefInputDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.suggested_path = source["suggested_path"];
	        this.mastery_threshold = source["mastery_threshold"];
	        this.optional = source["optional"];
	    }
	}
	export class GuideRefInputDTO {
	    id: string;
	    title: string;
	    suggested_path: string;
	    optional: boolean;
	
	    static createFrom(source: any = {}) {
	        return new GuideRefInputDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.suggested_path = source["suggested_path"];
	        this.optional = source["optional"];
	    }
	}
	export class UnitInputDTO {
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
	
	    static createFrom(source: any = {}) {
	        return new UnitInputDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.goal = source["goal"];
	        this.time_budget = source["time_budget"];
	        this.topics = source["topics"];
	        this.guides = this.convertValues(source["guides"], GuideRefInputDTO);
	        this.quizzes = this.convertValues(source["quizzes"], QuizRefInputDTO);
	        this.readings = this.convertValues(source["readings"], ReadingInputDTO);
	        this.projects = this.convertValues(source["projects"], ProjectInputDTO);
	        this.materials = this.convertValues(source["materials"], MaterialInputDTO);
	        this.done_criteria = this.convertValues(source["done_criteria"], CriterionInputDTO);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class TriageRowDTO {
	    priority: string;
	    section: string;
	    note: string;
	
	    static createFrom(source: any = {}) {
	        return new TriageRowDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.priority = source["priority"];
	        this.section = source["section"];
	        this.note = source["note"];
	    }
	}
	export class ResourceTriageDTO {
	    source: string;
	    path: string;
	    rows: TriageRowDTO[];
	
	    static createFrom(source: any = {}) {
	        return new ResourceTriageDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.source = source["source"];
	        this.path = source["path"];
	        this.rows = this.convertValues(source["rows"], TriageRowDTO);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ResourceLinkDTO {
	    title: string;
	    url: string;
	    note: string;
	
	    static createFrom(source: any = {}) {
	        return new ResourceLinkDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.title = source["title"];
	        this.url = source["url"];
	        this.note = source["note"];
	    }
	}
	export class CurriculumResourcesDTO {
	    primary_spine: ResourceLinkDTO[];
	    triage: ResourceTriageDTO[];
	
	    static createFrom(source: any = {}) {
	        return new CurriculumResourcesDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.primary_spine = this.convertValues(source["primary_spine"], ResourceLinkDTO);
	        this.triage = this.convertValues(source["triage"], ResourceTriageDTO);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class CurriculumInputDTO {
	    id: string;
	    title: string;
	    subtitle: string;
	    description: string;
	    profile: string;
	    target_outcome: string;
	    timeline: string;
	    tags: string[];
	    resources: CurriculumResourcesDTO;
	    units: UnitInputDTO[];
	    signoff_checklist: CriterionInputDTO[];
	    base_revision?: string;
	
	    static createFrom(source: any = {}) {
	        return new CurriculumInputDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.subtitle = source["subtitle"];
	        this.description = source["description"];
	        this.profile = source["profile"];
	        this.target_outcome = source["target_outcome"];
	        this.timeline = source["timeline"];
	        this.tags = source["tags"];
	        this.resources = this.convertValues(source["resources"], CurriculumResourcesDTO);
	        this.units = this.convertValues(source["units"], UnitInputDTO);
	        this.signoff_checklist = this.convertValues(source["signoff_checklist"], CriterionInputDTO);
	        this.base_revision = source["base_revision"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class CreateCurriculumRequest {
	    folder_path: string;
	    curriculum: CurriculumInputDTO;
	
	    static createFrom(source: any = {}) {
	        return new CreateCurriculumRequest(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.folder_path = source["folder_path"];
	        this.curriculum = this.convertValues(source["curriculum"], CurriculumInputDTO);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class CurriculumCriterionDTO {
	    id: string;
	    text: string;
	    check_key: string;
	    completed: boolean;
	
	    static createFrom(source: any = {}) {
	        return new CurriculumCriterionDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.text = source["text"];
	        this.check_key = source["check_key"];
	        this.completed = source["completed"];
	    }
	}
	export class CurriculumProgressSummaryDTO {
	    completed: number;
	    total: number;
	    percent: number;
	    signoff_completed: number;
	    signoff_total: number;
	    planned_guides: number;
	    planned_quizzes: number;
	
	    static createFrom(source: any = {}) {
	        return new CurriculumProgressSummaryDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.completed = source["completed"];
	        this.total = source["total"];
	        this.percent = source["percent"];
	        this.signoff_completed = source["signoff_completed"];
	        this.signoff_total = source["signoff_total"];
	        this.planned_guides = source["planned_guides"];
	        this.planned_quizzes = source["planned_quizzes"];
	    }
	}
	export class UnitProgressDTO {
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
	
	    static createFrom(source: any = {}) {
	        return new UnitProgressDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.completed = source["completed"];
	        this.total = source["total"];
	        this.percent = source["percent"];
	        this.readings_completed = source["readings_completed"];
	        this.readings_total = source["readings_total"];
	        this.projects_completed = source["projects_completed"];
	        this.projects_total = source["projects_total"];
	        this.criteria_completed = source["criteria_completed"];
	        this.criteria_total = source["criteria_total"];
	        this.quizzes_completed = source["quizzes_completed"];
	        this.quizzes_total = source["quizzes_total"];
	        this.guides_available = source["guides_available"];
	        this.guides_planned = source["guides_planned"];
	        this.quizzes_available = source["quizzes_available"];
	        this.quizzes_planned = source["quizzes_planned"];
	    }
	}
	export class CurriculumMaterialDTO {
	    title: string;
	    path: string;
	    exists: boolean;
	    data_path?: string;
	
	    static createFrom(source: any = {}) {
	        return new CurriculumMaterialDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.title = source["title"];
	        this.path = source["path"];
	        this.exists = source["exists"];
	        this.data_path = source["data_path"];
	    }
	}
	export class CurriculumProjectDTO {
	    id: string;
	    title: string;
	    summary: string;
	    path: string;
	    exists: boolean;
	    commands: Record<string, string>;
	    optional: boolean;
	    check_key: string;
	    completed: boolean;
	
	    static createFrom(source: any = {}) {
	        return new CurriculumProjectDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.summary = source["summary"];
	        this.path = source["path"];
	        this.exists = source["exists"];
	        this.commands = source["commands"];
	        this.optional = source["optional"];
	        this.check_key = source["check_key"];
	        this.completed = source["completed"];
	    }
	}
	export class CurriculumReadingDTO {
	    id: string;
	    title: string;
	    url: string;
	    source: string;
	    optional: boolean;
	    check_key: string;
	    completed: boolean;
	
	    static createFrom(source: any = {}) {
	        return new CurriculumReadingDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.url = source["url"];
	        this.source = source["source"];
	        this.optional = source["optional"];
	        this.check_key = source["check_key"];
	        this.completed = source["completed"];
	    }
	}
	export class CurriculumQuizRefDTO {
	    id: string;
	    title: string;
	    suggested_path: string;
	    mastery_threshold: number;
	    optional: boolean;
	    status: string;
	    item_count: number;
	    mastered_count: number;
	    attempted_count: number;
	    mastery_ratio: number;
	    auto_completed: boolean;
	    manual_completed: boolean;
	    completed: boolean;
	    check_key: string;
	
	    static createFrom(source: any = {}) {
	        return new CurriculumQuizRefDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.suggested_path = source["suggested_path"];
	        this.mastery_threshold = source["mastery_threshold"];
	        this.optional = source["optional"];
	        this.status = source["status"];
	        this.item_count = source["item_count"];
	        this.mastered_count = source["mastered_count"];
	        this.attempted_count = source["attempted_count"];
	        this.mastery_ratio = source["mastery_ratio"];
	        this.auto_completed = source["auto_completed"];
	        this.manual_completed = source["manual_completed"];
	        this.completed = source["completed"];
	        this.check_key = source["check_key"];
	    }
	}
	export class CurriculumGuideRefDTO {
	    id: string;
	    title: string;
	    suggested_path: string;
	    optional: boolean;
	    status: string;
	    scope: string;
	    line_count: number;
	    item_count: number;
	    mastered_count: number;
	    attempted_count: number;
	    check_key: string;
	    completed: boolean;
	
	    static createFrom(source: any = {}) {
	        return new CurriculumGuideRefDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.suggested_path = source["suggested_path"];
	        this.optional = source["optional"];
	        this.status = source["status"];
	        this.scope = source["scope"];
	        this.line_count = source["line_count"];
	        this.item_count = source["item_count"];
	        this.mastered_count = source["mastered_count"];
	        this.attempted_count = source["attempted_count"];
	        this.check_key = source["check_key"];
	        this.completed = source["completed"];
	    }
	}
	export class CurriculumUnitDTO {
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
	
	    static createFrom(source: any = {}) {
	        return new CurriculumUnitDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.goal = source["goal"];
	        this.time_budget = source["time_budget"];
	        this.topics = source["topics"];
	        this.guides = this.convertValues(source["guides"], CurriculumGuideRefDTO);
	        this.quizzes = this.convertValues(source["quizzes"], CurriculumQuizRefDTO);
	        this.readings = this.convertValues(source["readings"], CurriculumReadingDTO);
	        this.projects = this.convertValues(source["projects"], CurriculumProjectDTO);
	        this.materials = this.convertValues(source["materials"], CurriculumMaterialDTO);
	        this.done_criteria = this.convertValues(source["done_criteria"], CurriculumCriterionDTO);
	        this.progress = this.convertValues(source["progress"], UnitProgressDTO);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class CurriculumDetailDTO {
	    id: string;
	    title: string;
	    subtitle: string;
	    description: string;
	    profile: string;
	    target_outcome: string;
	    timeline: string;
	    file_path: string;
	    folder_path: string;
	    tags: string[];
	    resources: CurriculumResourcesDTO;
	    units: CurriculumUnitDTO[];
	    signoff_checklist: CurriculumCriterionDTO[];
	    progress: CurriculumProgressSummaryDTO;
	    revision: string;
	
	    static createFrom(source: any = {}) {
	        return new CurriculumDetailDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.subtitle = source["subtitle"];
	        this.description = source["description"];
	        this.profile = source["profile"];
	        this.target_outcome = source["target_outcome"];
	        this.timeline = source["timeline"];
	        this.file_path = source["file_path"];
	        this.folder_path = source["folder_path"];
	        this.tags = source["tags"];
	        this.resources = this.convertValues(source["resources"], CurriculumResourcesDTO);
	        this.units = this.convertValues(source["units"], CurriculumUnitDTO);
	        this.signoff_checklist = this.convertValues(source["signoff_checklist"], CurriculumCriterionDTO);
	        this.progress = this.convertValues(source["progress"], CurriculumProgressSummaryDTO);
	        this.revision = source["revision"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	
	
	
	
	
	
	export class CurriculumSummaryDTO {
	    id: string;
	    title: string;
	    subtitle: string;
	    description: string;
	    profile: string;
	    target_outcome: string;
	    timeline: string;
	    file_path: string;
	    folder_path: string;
	    tags: string[];
	    unit_count: number;
	    progress: CurriculumProgressSummaryDTO;
	
	    static createFrom(source: any = {}) {
	        return new CurriculumSummaryDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.subtitle = source["subtitle"];
	        this.description = source["description"];
	        this.profile = source["profile"];
	        this.target_outcome = source["target_outcome"];
	        this.timeline = source["timeline"];
	        this.file_path = source["file_path"];
	        this.folder_path = source["folder_path"];
	        this.tags = source["tags"];
	        this.unit_count = source["unit_count"];
	        this.progress = this.convertValues(source["progress"], CurriculumProgressSummaryDTO);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class DeleteCurriculumResultDTO {
	    deleted_file_path: string;
	    cleared_checks: number;
	
	    static createFrom(source: any = {}) {
	        return new DeleteCurriculumResultDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.deleted_file_path = source["deleted_file_path"];
	        this.cleared_checks = source["cleared_checks"];
	    }
	}
	export class GuideRefImpactDTO {
	    curriculum_id: string;
	    curriculum_title: string;
	    unit_id: string;
	    unit_title: string;
	    file_path: string;
	
	    static createFrom(source: any = {}) {
	        return new GuideRefImpactDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.curriculum_id = source["curriculum_id"];
	        this.curriculum_title = source["curriculum_title"];
	        this.unit_id = source["unit_id"];
	        this.unit_title = source["unit_title"];
	        this.file_path = source["file_path"];
	    }
	}
	
	
	
	
	
	export class RenameCurriculumResultDTO {
	    new_id: string;
	    new_file_path: string;
	    migrated_checks: number;
	
	    static createFrom(source: any = {}) {
	        return new RenameCurriculumResultDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.new_id = source["new_id"];
	        this.new_file_path = source["new_file_path"];
	        this.migrated_checks = source["migrated_checks"];
	    }
	}
	
	
	
	

}

export namespace graph {
	
	export class SubGuideDTO {
	    guide: string;
	    segment: string;
	
	    static createFrom(source: any = {}) {
	        return new SubGuideDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.guide = source["guide"];
	        this.segment = source["segment"];
	    }
	}
	export class CreateGuideRequest {
	    id: string;
	    folder_path: string;
	    scope: string;
	    body: string;
	    prerequisites: string[];
	    sub_guides: SubGuideDTO[];
	    tags: string[];
	
	    static createFrom(source: any = {}) {
	        return new CreateGuideRequest(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.folder_path = source["folder_path"];
	        this.scope = source["scope"];
	        this.body = source["body"];
	        this.prerequisites = source["prerequisites"];
	        this.sub_guides = this.convertValues(source["sub_guides"], SubGuideDTO);
	        this.tags = source["tags"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class TourDTO {
	    name: string;
	    guides: string[];
	
	    static createFrom(source: any = {}) {
	        return new TourDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.guides = source["guides"];
	    }
	}
	export class GuideSummaryDTO {
	    id: string;
	    scope: string;
	    folder_path: string;
	    line_count: number;
	    has_frontmatter: boolean;
	    parse_error?: string;
	    prerequisites: string[];
	    sub_guides: SubGuideDTO[];
	
	    static createFrom(source: any = {}) {
	        return new GuideSummaryDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.scope = source["scope"];
	        this.folder_path = source["folder_path"];
	        this.line_count = source["line_count"];
	        this.has_frontmatter = source["has_frontmatter"];
	        this.parse_error = source["parse_error"];
	        this.prerequisites = source["prerequisites"];
	        this.sub_guides = this.convertValues(source["sub_guides"], SubGuideDTO);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class GraphDTO {
	    title: string;
	    description: string;
	    authors: string[];
	    license: string;
	    scopes: string[];
	    relaxed_subguides: boolean;
	    strict_coverage: boolean;
	    require_subguides: boolean;
	    manifest_file: string;
	    manifest_revision: string;
	    guides: GuideSummaryDTO[];
	    tours: TourDTO[];
	
	    static createFrom(source: any = {}) {
	        return new GraphDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.title = source["title"];
	        this.description = source["description"];
	        this.authors = source["authors"];
	        this.license = source["license"];
	        this.scopes = source["scopes"];
	        this.relaxed_subguides = source["relaxed_subguides"];
	        this.strict_coverage = source["strict_coverage"];
	        this.require_subguides = source["require_subguides"];
	        this.manifest_file = source["manifest_file"];
	        this.manifest_revision = source["manifest_revision"];
	        this.guides = this.convertValues(source["guides"], GuideSummaryDTO);
	        this.tours = this.convertValues(source["tours"], TourDTO);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class GraphStatsDTO {
	    total_guides: number;
	    total_prereq_edges: number;
	    total_sub_guide_edges: number;
	    scope_distribution: Record<string, number>;
	    max_prereq_depth: number;
	    max_hierarchy_depth: number;
	    orphan_guide_ids: string[];
	    tour_count: number;
	
	    static createFrom(source: any = {}) {
	        return new GraphStatsDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.total_guides = source["total_guides"];
	        this.total_prereq_edges = source["total_prereq_edges"];
	        this.total_sub_guide_edges = source["total_sub_guide_edges"];
	        this.scope_distribution = source["scope_distribution"];
	        this.max_prereq_depth = source["max_prereq_depth"];
	        this.max_hierarchy_depth = source["max_hierarchy_depth"];
	        this.orphan_guide_ids = source["orphan_guide_ids"];
	        this.tour_count = source["tour_count"];
	    }
	}
	export class GuideDetailDTO {
	    id: string;
	    scope: string;
	    path: string;
	    folder_path: string;
	    body: string;
	    raw_content: string;
	    line_count: number;
	    modified_at: number;
	    revision: string;
	    has_frontmatter: boolean;
	    parse_error?: string;
	    prerequisites: string[];
	    sub_guides: SubGuideDTO[];
	    tags: string[];
	
	    static createFrom(source: any = {}) {
	        return new GuideDetailDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.scope = source["scope"];
	        this.path = source["path"];
	        this.folder_path = source["folder_path"];
	        this.body = source["body"];
	        this.raw_content = source["raw_content"];
	        this.line_count = source["line_count"];
	        this.modified_at = source["modified_at"];
	        this.revision = source["revision"];
	        this.has_frontmatter = source["has_frontmatter"];
	        this.parse_error = source["parse_error"];
	        this.prerequisites = source["prerequisites"];
	        this.sub_guides = this.convertValues(source["sub_guides"], SubGuideDTO);
	        this.tags = source["tags"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ValidationIssueDTO {
	    severity: string;
	    code: string;
	    guide_id?: string;
	    field?: string;
	    line?: number;
	    message: string;
	
	    static createFrom(source: any = {}) {
	        return new ValidationIssueDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.severity = source["severity"];
	        this.code = source["code"];
	        this.guide_id = source["guide_id"];
	        this.field = source["field"];
	        this.line = source["line"];
	        this.message = source["message"];
	    }
	}
	export class ValidationResultDTO {
	    valid: boolean;
	    error_count: number;
	    warning_count: number;
	    issues: ValidationIssueDTO[];
	
	    static createFrom(source: any = {}) {
	        return new ValidationResultDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.valid = source["valid"];
	        this.error_count = source["error_count"];
	        this.warning_count = source["warning_count"];
	        this.issues = this.convertValues(source["issues"], ValidationIssueDTO);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class GraphMutationResultDTO {
	    saved: boolean;
	    dir_path?: string;
	    validation: ValidationResultDTO;
	    graph?: GraphDTO;
	    guide?: GuideDetailDTO;
	    stats?: GraphStatsDTO;
	
	    static createFrom(source: any = {}) {
	        return new GraphMutationResultDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.saved = source["saved"];
	        this.dir_path = source["dir_path"];
	        this.validation = this.convertValues(source["validation"], ValidationResultDTO);
	        this.graph = this.convertValues(source["graph"], GraphDTO);
	        this.guide = this.convertValues(source["guide"], GuideDetailDTO);
	        this.stats = this.convertValues(source["stats"], GraphStatsDTO);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	
	export class ManifestInputDTO {
	    title: string;
	    description: string;
	    authors?: string[];
	    license?: string;
	    scopes: string[];
	    relaxed_subguides: boolean;
	    strict_coverage: boolean;
	    require_subguides: boolean;
	    tours: TourDTO[];
	    base_revision?: string;
	
	    static createFrom(source: any = {}) {
	        return new ManifestInputDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.title = source["title"];
	        this.description = source["description"];
	        this.authors = source["authors"];
	        this.license = source["license"];
	        this.scopes = source["scopes"];
	        this.relaxed_subguides = source["relaxed_subguides"];
	        this.strict_coverage = source["strict_coverage"];
	        this.require_subguides = source["require_subguides"];
	        this.tours = this.convertValues(source["tours"], TourDTO);
	        this.base_revision = source["base_revision"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SaveGuideRequest {
	    id: string;
	    raw_mode: boolean;
	    raw_content: string;
	    scope: string;
	    body: string;
	    prerequisites: string[];
	    sub_guides: SubGuideDTO[];
	    tags: string[];
	    base_revision?: string;
	
	    static createFrom(source: any = {}) {
	        return new SaveGuideRequest(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.raw_mode = source["raw_mode"];
	        this.raw_content = source["raw_content"];
	        this.scope = source["scope"];
	        this.body = source["body"];
	        this.prerequisites = source["prerequisites"];
	        this.sub_guides = this.convertValues(source["sub_guides"], SubGuideDTO);
	        this.tags = source["tags"];
	        this.base_revision = source["base_revision"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class SubGuideRefImpactDTO {
	    parent_guide_id: string;
	    segment: string;
	    remaining_sub_guide_count: number;
	    would_violate_require_subguides: boolean;
	
	    static createFrom(source: any = {}) {
	        return new SubGuideRefImpactDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.parent_guide_id = source["parent_guide_id"];
	        this.segment = source["segment"];
	        this.remaining_sub_guide_count = source["remaining_sub_guide_count"];
	        this.would_violate_require_subguides = source["would_violate_require_subguides"];
	    }
	}
	
	

}

export namespace main {
	
	export class STTTranscribeResultDTO {
	    text: string;
	    duration_sec: number;
	
	    static createFrom(source: any = {}) {
	        return new STTTranscribeResultDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.text = source["text"];
	        this.duration_sec = source["duration_sec"];
	    }
	}

}

export namespace practice {
	
	export class PracticeRecordDTO {
	    item_id: string;
	    guide_id: string;
	    attempts: number;
	    correct: number;
	    last_correct: boolean;
	    last_practiced_at: string;
	
	    static createFrom(source: any = {}) {
	        return new PracticeRecordDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.item_id = source["item_id"];
	        this.guide_id = source["guide_id"];
	        this.attempts = source["attempts"];
	        this.correct = source["correct"];
	        this.last_correct = source["last_correct"];
	        this.last_practiced_at = source["last_practiced_at"];
	    }
	}
	export class QuizPracticeRecordDTO {
	    key: string;
	    quiz_id: string;
	    item_id: string;
	    attempts: number;
	    correct: number;
	    last_correct: boolean;
	    last_practiced_at: string;
	
	    static createFrom(source: any = {}) {
	        return new QuizPracticeRecordDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.key = source["key"];
	        this.quiz_id = source["quiz_id"];
	        this.item_id = source["item_id"];
	        this.attempts = source["attempts"];
	        this.correct = source["correct"];
	        this.last_correct = source["last_correct"];
	        this.last_practiced_at = source["last_practiced_at"];
	    }
	}

}

export namespace quiz {
	
	export class BlankDTO {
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
	
	    static createFrom(source: any = {}) {
	        return new BlankDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.type = source["type"];
	        this.answers = source["answers"];
	        this.options = source["options"];
	        this.correct = source["correct"];
	        this.value = source["value"];
	        this.tolerance = source["tolerance"];
	        this.tolerance_type = source["tolerance_type"];
	        this.min = source["min"];
	        this.max = source["max"];
	        this.unit = source["unit"];
	        this.display_answer = source["display_answer"];
	        this.answer = source["answer"];
	        this.grading_mode = source["grading_mode"];
	        this.variables = source["variables"];
	    }
	}
	export class MatchingPairDTO {
	    prompt: string;
	    target: string;
	
	    static createFrom(source: any = {}) {
	        return new MatchingPairDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.prompt = source["prompt"];
	        this.target = source["target"];
	    }
	}
	export class SpellingSpecDTO {
	    answer: string;
	    accepted_answers?: string[];
	    mask?: string;
	    reveal_ratio?: number;
	    case_sensitive?: boolean;
	    hint?: string;
	
	    static createFrom(source: any = {}) {
	        return new SpellingSpecDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.answer = source["answer"];
	        this.accepted_answers = source["accepted_answers"];
	        this.mask = source["mask"];
	        this.reveal_ratio = source["reveal_ratio"];
	        this.case_sensitive = source["case_sensitive"];
	        this.hint = source["hint"];
	    }
	}
	export class MathSpecDTO {
	    answer?: string;
	    answers?: string[];
	    grading_mode?: string;
	    variables?: string[];
	
	    static createFrom(source: any = {}) {
	        return new MathSpecDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.answer = source["answer"];
	        this.answers = source["answers"];
	        this.grading_mode = source["grading_mode"];
	        this.variables = source["variables"];
	    }
	}
	export class NumericSpecDTO {
	    value?: number;
	    tolerance?: number;
	    tolerance_type?: string;
	    min?: number;
	    max?: number;
	    unit?: string;
	    display_answer?: string;
	
	    static createFrom(source: any = {}) {
	        return new NumericSpecDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.value = source["value"];
	        this.tolerance = source["tolerance"];
	        this.tolerance_type = source["tolerance_type"];
	        this.min = source["min"];
	        this.max = source["max"];
	        this.unit = source["unit"];
	        this.display_answer = source["display_answer"];
	    }
	}
	export class QuizChoiceDTO {
	    id: string;
	    text: string;
	    correct: boolean;
	    feedback?: string;
	
	    static createFrom(source: any = {}) {
	        return new QuizChoiceDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.text = source["text"];
	        this.correct = source["correct"];
	        this.feedback = source["feedback"];
	    }
	}
	export class EditableItem {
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
	    revision: string;
	
	    static createFrom(source: any = {}) {
	        return new EditableItem(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.guide_id = source["guide_id"];
	        this.segment = source["segment"];
	        this.scope = source["scope"];
	        this.type = source["type"];
	        this.points = source["points"];
	        this.prompt = source["prompt"];
	        this.feedback = source["feedback"];
	        this.choices = this.convertValues(source["choices"], QuizChoiceDTO);
	        this.blanks = this.convertValues(source["blanks"], BlankDTO, true);
	        this.numeric = this.convertValues(source["numeric"], NumericSpecDTO);
	        this.math = this.convertValues(source["math"], MathSpecDTO);
	        this.spelling = this.convertValues(source["spelling"], SpellingSpecDTO);
	        this.pairs = this.convertValues(source["pairs"], MatchingPairDTO);
	        this.distractors = source["distractors"];
	        this.items = source["items"];
	        this.top_label = source["top_label"];
	        this.bottom_label = source["bottom_label"];
	        this.solution = source["solution"];
	        this.created_at = source["created_at"];
	        this.revision = source["revision"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	
	export class PracticeDeckOptions {
	    scope: string;
	    anchor_guide_id: string;
	    tour_name: string;
	    filter_scopes: string[];
	
	    static createFrom(source: any = {}) {
	        return new PracticeDeckOptions(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.scope = source["scope"];
	        this.anchor_guide_id = source["anchor_guide_id"];
	        this.tour_name = source["tour_name"];
	        this.filter_scopes = source["filter_scopes"];
	    }
	}
	
	export class QuizItemDTO {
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
	
	    static createFrom(source: any = {}) {
	        return new QuizItemDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.guide_id = source["guide_id"];
	        this.segment = source["segment"];
	        this.scope = source["scope"];
	        this.type = source["type"];
	        this.points = source["points"];
	        this.prompt = source["prompt"];
	        this.feedback = source["feedback"];
	        this.choices = this.convertValues(source["choices"], QuizChoiceDTO);
	        this.blanks = this.convertValues(source["blanks"], BlankDTO, true);
	        this.numeric = this.convertValues(source["numeric"], NumericSpecDTO);
	        this.math = this.convertValues(source["math"], MathSpecDTO);
	        this.spelling = this.convertValues(source["spelling"], SpellingSpecDTO);
	        this.pairs = this.convertValues(source["pairs"], MatchingPairDTO);
	        this.distractors = source["distractors"];
	        this.items = source["items"];
	        this.top_label = source["top_label"];
	        this.bottom_label = source["bottom_label"];
	        this.solution = source["solution"];
	        this.created_at = source["created_at"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace quizzes {
	
	export class GuideRefImpactDTO {
	    quiz_title: string;
	    file_path: string;
	    related: boolean;
	    question_count: number;
	
	    static createFrom(source: any = {}) {
	        return new GuideRefImpactDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.quiz_title = source["quiz_title"];
	        this.file_path = source["file_path"];
	        this.related = source["related"];
	        this.question_count = source["question_count"];
	    }
	}
	export class StandaloneQuizDetailDTO {
	    id: string;
	    title: string;
	    description: string;
	    file_path: string;
	    folder_path: string;
	    tags: string[];
	    related_guides: string[];
	    items: quiz.QuizItemDTO[];
	    revision: string;
	
	    static createFrom(source: any = {}) {
	        return new StandaloneQuizDetailDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.description = source["description"];
	        this.file_path = source["file_path"];
	        this.folder_path = source["folder_path"];
	        this.tags = source["tags"];
	        this.related_guides = source["related_guides"];
	        this.items = this.convertValues(source["items"], quiz.QuizItemDTO);
	        this.revision = source["revision"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class StandaloneQuizSummaryDTO {
	    id: string;
	    title: string;
	    description: string;
	    file_path: string;
	    folder_path: string;
	    tags: string[];
	    related_guides: string[];
	    item_count: number;
	
	    static createFrom(source: any = {}) {
	        return new StandaloneQuizSummaryDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.description = source["description"];
	        this.file_path = source["file_path"];
	        this.folder_path = source["folder_path"];
	        this.tags = source["tags"];
	        this.related_guides = source["related_guides"];
	        this.item_count = source["item_count"];
	    }
	}

}

export namespace whisper {
	
	export class Status {
	    ready: boolean;
	    binary_path: string;
	    model_path: string;
	    model_name: string;
	    setup_dir: string;
	    missing: string[];
	
	    static createFrom(source: any = {}) {
	        return new Status(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ready = source["ready"];
	        this.binary_path = source["binary_path"];
	        this.model_path = source["model_path"];
	        this.model_name = source["model_name"];
	        this.setup_dir = source["setup_dir"];
	        this.missing = source["missing"];
	    }
	}

}

export namespace workspace {
	
	export class DeleteGuideOptions {
	    unlink_references: boolean;
	    item_action: string;
	
	    static createFrom(source: any = {}) {
	        return new DeleteGuideOptions(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.unlink_references = source["unlink_references"];
	        this.item_action = source["item_action"];
	    }
	}
	export class ImpactPreviewDTO {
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
	
	    static createFrom(source: any = {}) {
	        return new ImpactPreviewDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.guide_id = source["guide_id"];
	        this.new_guide_id = source["new_guide_id"];
	        this.referencing_prereq_guides = source["referencing_prereq_guides"];
	        this.referencing_sub_guide_parents = this.convertValues(source["referencing_sub_guide_parents"], graph.SubGuideRefImpactDTO);
	        this.referencing_tours = source["referencing_tours"];
	        this.quiz_item_count = source["quiz_item_count"];
	        this.curriculum_refs = this.convertValues(source["curriculum_refs"], curriculum.GuideRefImpactDTO);
	        this.quiz_refs = this.convertValues(source["quiz_refs"], quizzes.GuideRefImpactDTO);
	        this.practice_record_count = source["practice_record_count"];
	        this.blocking_errors = this.convertValues(source["blocking_errors"], graph.ValidationIssueDTO);
	        this.can_proceed = source["can_proceed"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}


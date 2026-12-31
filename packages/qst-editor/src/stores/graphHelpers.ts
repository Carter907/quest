import type { graph, workspace } from '../models';

export type SourceDraft = Required<graph.SourceDTO>;

/** The most subjects a graph can have, matching engine/graph/subjects.go in the qst repository. */
export const MAX_SUBJECTS = 3;

/** Broad fields to suggest, so that graphs about the same thing use the same name. */
const SUBJECT_NAMES = [
  'Arts',
  'Business',
  'Computer Science',
  'Data and AI',
  'Education',
  'Engineering',
  'Health',
  'History',
  'Languages',
  'Law',
  'Mathematics',
  'Philosophy',
  'Programming',
  'Science',
  'Social Science'
];

export interface ManifestDraft {
  title: string;
  description: string;
  subjects: string[];
  authors: string[];
  license: string;
  sources: SourceDraft[];
  scopes: string[];
  relaxed_subguides: boolean;
  strict_coverage: boolean;
  require_subguides: boolean;
  tours: Array<{ name: string; guides: string[] }>;
}

export interface GuideIssueCounts {
  errors: number;
  warnings: number;
  errorMessages: string[];
  warningMessages: string[];
}

export interface FolderIssueSummary {
  severity: 'error' | 'warning' | null;
  errors: number;
  warnings: number;
  errorGuides: number;
  warningGuides: number;
  tooltip: string;
}

export interface IssueGroup {
  key: string;
  label: string;
  isManifest?: boolean;
  errors: number;
  warnings: number;
  issues: graph.ValidationIssueDTO[];
}

export function defaultManifestDraft(title = '', description = ''): ManifestDraft {
  return {
    title,
    description,
    subjects: [],
    authors: [],
    license: '',
    sources: [],
    scopes: ['definition', 'description', 'explanation', 'lesson'],
    relaxed_subguides: false,
    strict_coverage: false,
    require_subguides: true,
    tours: []
  };
}

export function manifestDraftFromGraph(g: graph.GraphDTO): ManifestDraft {
  return {
    title: g.title || '',
    description: g.description || '',
    subjects: [...(g.subjects || [])],
    authors: [...(g.authors || [])],
    license: g.license || '',
    sources: (g.sources || []).map((s) => ({
      title: s.title || '',
      by: s.by || '',
      url: s.url || '',
      note: s.note || ''
    })),
    scopes: [...(g.scopes || [])],
    relaxed_subguides: Boolean(g.relaxed_subguides),
    strict_coverage: Boolean(g.strict_coverage),
    require_subguides: Boolean(g.require_subguides),
    tours: (g.tours || []).map((t) => ({
      name: t.name || '',
      guides: [...(t.guides || [])]
    }))
  };
}

/** The common subjects that aren't in the list yet. */
export function suggestedSubjects(chosen: string[]): string[] {
  const used = new Set(chosen.map((name) => name.trim().toLowerCase()));
  return SUBJECT_NAMES.filter((name) => !used.has(name.toLowerCase()));
}

/** The sources to save. One with text but no title is kept, so that saving reports it. */
export function filledSources(sources: SourceDraft[]): SourceDraft[] {
  return sources.filter((s) => [s.title, s.by, s.url, s.note].some((text) => text.trim()));
}

export function slugifyFolderName(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function moveArrayItem<T>(items: readonly T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex < 0 ||
    fromIndex >= items.length ||
    toIndex < 0 ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return [...items];
  }
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function getGuideIssueMap(
  validation: graph.ValidationResultDTO | null
): Map<string, GuideIssueCounts> {
  const map = new Map<string, GuideIssueCounts>();
  if (!validation?.issues) return map;

  for (const issue of validation.issues) {
    if (!issue.guide_id) continue;
    const prev = map.get(issue.guide_id) || {
      errors: 0,
      warnings: 0,
      errorMessages: [],
      warningMessages: []
    };
    if (issue.severity === 'error') {
      prev.errors += 1;
      if (issue.message) prev.errorMessages.push(issue.message);
    } else {
      prev.warnings += 1;
      if (issue.message) prev.warningMessages.push(issue.message);
    }
    map.set(issue.guide_id, prev);
  }
  return map;
}

export function formatGuideIssueTooltip(counts: GuideIssueCounts): string {
  const ordered = [...counts.errorMessages, ...counts.warningMessages];
  if (ordered.length === 0) {
    if (counts.errors > 0) {
      return `${counts.errors} validation error${counts.errors === 1 ? '' : 's'}`;
    }
    return `${counts.warnings} warning${counts.warnings === 1 ? '' : 's'}`;
  }
  const visible = ordered.slice(0, 3);
  const remaining = ordered.length - visible.length;
  if (remaining > 0) {
    return `${visible.join('\n')}\n+${remaining} more`;
  }
  return visible.join('\n');
}

interface FolderIssueNodeLike {
  folders: FolderIssueNodeLike[];
  guides: Array<{ id: string }>;
}

export function getFolderIssueSummary(
  node: FolderIssueNodeLike,
  issueMap: Map<string, GuideIssueCounts>
): FolderIssueSummary {
  let errors = 0;
  let warnings = 0;
  let errorGuides = 0;
  let warningGuides = 0;

  const walk = (n: FolderIssueNodeLike) => {
    for (const g of n.guides) {
      const info = issueMap.get(g.id);
      if (!info) continue;
      errors += info.errors;
      warnings += info.warnings;
      if (info.errors > 0) errorGuides += 1;
      else if (info.warnings > 0) warningGuides += 1;
    }
    for (const child of n.folders) {
      walk(child);
    }
  };
  walk(node);

  const severity: 'error' | 'warning' | null =
    errors > 0 ? 'error' : warnings > 0 ? 'warning' : null;

  const parts: string[] = [];
  if (errors > 0) {
    parts.push(
      `${errors} error${errors === 1 ? '' : 's'} in ${errorGuides} guide${errorGuides === 1 ? '' : 's'}`
    );
  }
  if (warnings > 0) {
    parts.push(`${warnings} warning${warnings === 1 ? '' : 's'}`);
  }

  return {
    severity,
    errors,
    warnings,
    errorGuides,
    warningGuides,
    tooltip: parts.join(' • ')
  };
}

const RULE_LABELS: Record<string, string> = {
  guide_frontmatter_parse: 'Malformed frontmatter',
  guide_missing_scope: 'Missing scope',
  guide_unknown_scope: 'Unknown scope',
  missing_required_subguides: 'Missing sub-guides',
  subguide_missing_target: 'Missing sub-guide target',
  subguide_scope_level: 'Invalid sub-guide scope',
  subguide_invalid_segment: 'Invalid segment',
  subguide_segment_out_of_bounds: 'Segment out of bounds',
  guide_invalid_marker: 'Malformed segment marker',
  guide_unreferenced_marker: 'Unused segment marker',
  question_invalid_segment: 'Question segment problems',
  subguide_self_reference: 'Self-referencing sub-guide',
  subguide_cycle: 'Sub-guide cycle',
  strict_coverage_uncovered: 'Uncovered lines',
  prereq_missing_target: 'Missing prerequisite',
  prereq_scope_mismatch: 'Prerequisite scope mismatch',
  prereq_self_reference: 'Self-referencing prerequisite',
  prereq_parent_conflict: 'Prerequisite/parent conflict',
  prereq_cycle: 'Prerequisite cycle',
  orphan_guide: 'Orphan guides',
  duplicate_guide_id: 'Duplicate guide IDs',
  invalid_guide_id: 'Invalid guide IDs',
  tour_missing_guide: 'Tour missing guide',
  tour_empty_name: 'Empty tour name',
  tour_duplicate_name: 'Duplicate tour name'
};

export function formatIssueRuleLabel(code: string): string {
  if (!code) return 'Other';
  if (RULE_LABELS[code]) return RULE_LABELS[code];
  const cleaned = code.replace(/_/g, ' ').trim();
  return cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : 'Other';
}

function sortIssueGroups(groups: IssueGroup[]): IssueGroup[] {
  return groups.sort((a, b) => {
    const aHasErr = a.errors > 0 ? 1 : 0;
    const bHasErr = b.errors > 0 ? 1 : 0;
    if (aHasErr !== bHasErr) return bHasErr - aHasErr;
    if (a.errors !== b.errors) return b.errors - a.errors;
    if (a.warnings !== b.warnings) return b.warnings - a.warnings;
    return a.label.localeCompare(b.label);
  });
}

/** Where to look for a problem: its guide, or the file or folder for one that isn't about a guide. */
export function issueSource(
  issue: graph.ValidationIssueDTO,
  manifestFile = 'manifest.yaml'
): string {
  if (issue.guide_id) return issue.guide_id;
  if (issue.field === 'questions') return 'items.yaml';
  if (issue.field === 'quizzes' || issue.field === 'curriculums') return `${issue.field}/`;
  return manifestFile;
}

export function groupIssuesByGuide(
  issues: readonly graph.ValidationIssueDTO[],
  manifestFile = 'manifest.yaml'
): IssueGroup[] {
  const byKey = new Map<string, IssueGroup>();
  for (const iss of issues) {
    const label = issueSource(iss, manifestFile);
    const isManifest = !iss.guide_id && label === manifestFile;
    // A guide can have the same name as a file.
    const key = iss.guide_id ? `guide:${label}` : `file:${label}`;
    let group = byKey.get(key);
    if (!group) {
      group = {
        key,
        label,
        isManifest,
        errors: 0,
        warnings: 0,
        issues: []
      };
      byKey.set(key, group);
    }
    if (iss.severity === 'error') group.errors += 1;
    else group.warnings += 1;
    group.issues.push(iss);
  }
  return sortIssueGroups(Array.from(byKey.values()));
}

export function groupIssuesByRule(
  issues: readonly graph.ValidationIssueDTO[]
): IssueGroup[] {
  const byKey = new Map<string, IssueGroup>();
  for (const iss of issues) {
    const key = iss.code || 'other';
    let group = byKey.get(key);
    if (!group) {
      group = {
        key,
        label: formatIssueRuleLabel(key),
        errors: 0,
        warnings: 0,
        issues: []
      };
      byKey.set(key, group);
    }
    if (iss.severity === 'error') group.errors += 1;
    else group.warnings += 1;
    group.issues.push(iss);
  }
  return sortIssueGroups(Array.from(byKey.values()));
}

export function manifestDraftEquals(a: ManifestDraft, b: ManifestDraft): boolean {
  if (
    a.title !== b.title ||
    a.description !== b.description ||
    a.license !== b.license ||
    a.relaxed_subguides !== b.relaxed_subguides ||
    a.strict_coverage !== b.strict_coverage ||
    a.require_subguides !== b.require_subguides
  ) {
    return false;
  }
  if (a.subjects.length !== b.subjects.length) return false;
  for (let i = 0; i < a.subjects.length; i++) {
    if (a.subjects[i] !== b.subjects[i]) return false;
  }
  if (a.authors.length !== b.authors.length) return false;
  for (let i = 0; i < a.authors.length; i++) {
    if (a.authors[i] !== b.authors[i]) return false;
  }
  if (a.sources.length !== b.sources.length) return false;
  for (let i = 0; i < a.sources.length; i++) {
    const x = a.sources[i];
    const y = b.sources[i];
    if (x.title !== y.title || x.by !== y.by || x.url !== y.url || x.note !== y.note) return false;
  }
  if (a.scopes.length !== b.scopes.length) return false;
  for (let i = 0; i < a.scopes.length; i++) {
    if (a.scopes[i] !== b.scopes[i]) return false;
  }
  if (a.tours.length !== b.tours.length) return false;
  for (let i = 0; i < a.tours.length; i++) {
    if (a.tours[i].name !== b.tours[i].name) return false;
    if (a.tours[i].guides.length !== b.tours[i].guides.length) return false;
    for (let j = 0; j < a.tours[i].guides.length; j++) {
      if (a.tours[i].guides[j] !== b.tours[i].guides[j]) return false;
    }
  }
  return true;
}

export function formatRenameImpactDetail(
  preview: workspace.ImpactPreviewDTO | null | undefined
): string | undefined {
  if (!preview) return undefined;

  const parts: string[] = [];

  const guideIds = new Set<string>();
  for (const id of preview.referencing_prereq_guides || []) {
    if (id) guideIds.add(id);
  }
  for (const parent of preview.referencing_sub_guide_parents || []) {
    if (parent?.parent_guide_id) guideIds.add(parent.parent_guide_id);
  }
  if (guideIds.size > 0) {
    parts.push(`${guideIds.size} guide${guideIds.size === 1 ? '' : 's'}`);
  }

  const tourCount = (preview.referencing_tours || []).length;
  if (tourCount > 0) {
    parts.push(`${tourCount} tour${tourCount === 1 ? '' : 's'}`);
  }

  const quizCount = preview.quiz_item_count || 0;
  if (quizCount > 0) {
    parts.push(`${quizCount} question${quizCount === 1 ? '' : 's'}`);
  }

  const curriculumIds = new Set<string>();
  for (const ref of preview.curriculum_refs || []) {
    const key = ref?.curriculum_id || ref?.curriculum_title;
    if (key) curriculumIds.add(key);
  }
  if (curriculumIds.size > 0) {
    parts.push(
      `${curriculumIds.size} curriculum${curriculumIds.size === 1 ? '' : 's'}`
    );
  }

  const practiceCount = preview.practice_record_count || 0;
  if (practiceCount > 0) {
    parts.push(
      `${practiceCount} practice record${practiceCount === 1 ? '' : 's'}`
    );
  }

  const noteCount = preview.note_count || 0;
  if (noteCount > 0) {
    parts.push(`${noteCount} note${noteCount === 1 ? '' : 's'}`);
  }

  if (parts.length === 0) return undefined;
  return `Updated ${parts.join(', ')}`;
}

import type { curriculum as uiCurriculum } from '@qst/ui/models';
import type { curriculum, graph } from '../models';

export interface EditableGuideRef {
  id: string;
  title: string;
  suggested_path: string;
  optional: boolean;
}

export interface EditableQuizRef {
  id: string;
  title: string;
  suggested_path: string;
  mastery_threshold: number;
  optional: boolean;
}

export interface EditableReading {
  id: string;
  title: string;
  url: string;
  source: string;
  optional: boolean;
}

export interface EditableProject {
  id: string;
  title: string;
  summary: string;
  path: string;
  commands: Array<{ key: string; value: string }>;
  optional: boolean;
}

export interface EditableMaterial {
  title: string;
  path: string;
}

export interface EditableCriterion {
  id: string;
  text: string;
}

export interface EditableResourceLink {
  title: string;
  url: string;
  note: string;
}

export interface EditableTriageRow {
  priority: string;
  section: string;
  note: string;
}

export interface EditableResourceTriage {
  source: string;
  path: string;
  rows: EditableTriageRow[];
}

export interface UnitDraft {
  id: string;
  title: string;
  goal: string;
  time_budget: string;
  topics: string[];
  guides: EditableGuideRef[];
  quizzes: EditableQuizRef[];
  readings: EditableReading[];
  projects: EditableProject[];
  materials: EditableMaterial[];
  done_criteria: EditableCriterion[];
}

export interface CurriculumDraft {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  profile: string;
  target_outcome: string;
  timeline: string;
  tags: string[];
  resources: {
    primary_spine: EditableResourceLink[];
    triage: EditableResourceTriage[];
  };
  units: UnitDraft[];
  signoff_checklist: EditableCriterion[];
}

export interface CurriculumStarterMeta {
  subtitle?: string;
  timeline?: string;
  target_outcome?: string;
}

export const DEFAULT_QUIZ_THRESHOLD = 0.8;

/**
 * Converts a display title or arbitrary text into a safe curriculum/unit/item ID slug.
 */
export function slugifyCurriculumId(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

/**
 * Generates a unique slug ID given a base string and a list of existing IDs.
 */
export function generateUniqueId(base: string, existingIds: string[]): string {
  const cleanBase = slugifyCurriculumId(base) || 'item';
  const taken = new Set(existingIds.map((id) => id.toLowerCase()));
  if (!taken.has(cleanBase)) return cleanBase;
  let n = 2;
  while (taken.has(`${cleanBase}-${n}`)) {
    n++;
  }
  return `${cleanBase}-${n}`;
}

/**
 * Validates a curriculum ID (matching backend validateCurriculumID rules).
 */
export function validateCurriculumIdInput(raw: string, existingIds: string[] = []): string | null {
  const id = raw.trim();
  if (!id) return 'Curriculum ID is required.';
  if (id.includes('::')) return 'Curriculum ID cannot contain "::".';
  if (/[/\\:*?"<>|]/.test(id)) return 'Curriculum ID contains invalid filename characters.';
  if (id === '.' || id === '..' || id.startsWith('.')) {
    return 'Curriculum ID cannot start with ".".';
  }
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(id)) {
    return `"${id}" is a reserved filename on Windows.`;
  }
  const lower = id.toLowerCase();
  if (existingIds.some((e) => e.toLowerCase() === lower)) {
    return `A curriculum with ID "${id}" already exists.`;
  }
  return null;
}

/**
 * Creates a deep-cloned editable draft from a resolved CurriculumDetailDTO.
 */
export function createCurriculumDraft(detail: uiCurriculum.CurriculumDetailDTO): CurriculumDraft {
  return {
    id: detail.id,
    title: detail.title || '',
    subtitle: detail.subtitle || '',
    description: detail.description || '',
    profile: detail.profile || '',
    target_outcome: detail.target_outcome || '',
    timeline: detail.timeline || '',
    tags: [...(detail.tags || [])],
    resources: {
      primary_spine: (detail.resources?.primary_spine || []).map((r) => ({
        title: r.title || '',
        url: r.url || '',
        note: r.note || ''
      })),
      triage: (detail.resources?.triage || []).map((t) => ({
        source: t.source || '',
        path: t.path || '',
        rows: (t.rows || []).map((row) => ({
          priority: row.priority || 'use',
          section: row.section || '',
          note: row.note || ''
        }))
      }))
    },
    units: (detail.units || []).map((u) => ({
      id: u.id,
      title: u.title || '',
      goal: u.goal || '',
      time_budget: u.time_budget || '',
      topics: [...(u.topics || [])],
      guides: (u.guides || []).map((g) => ({
        id: g.id,
        title: g.title && g.title !== g.id ? g.title : '',
        suggested_path: g.suggested_path || '',
        optional: Boolean(g.optional)
      })),
      quizzes: (u.quizzes || []).map((q) => ({
        id: q.id,
        title: q.title && q.title !== q.id ? q.title : '',
        suggested_path: q.suggested_path || '',
        mastery_threshold:
          q.mastery_threshold > 0 && q.mastery_threshold <= 1
            ? q.mastery_threshold
            : DEFAULT_QUIZ_THRESHOLD,
        optional: Boolean(q.optional)
      })),
      readings: (u.readings || []).map((r) => ({
        id: r.id,
        title: r.title || '',
        url: r.url || '',
        source: r.source || '',
        optional: Boolean(r.optional)
      })),
      projects: (u.projects || []).map((p) => ({
        id: p.id,
        title: p.title || '',
        summary: p.summary || '',
        path: p.path || '',
        commands: Object.entries(p.commands || {}).map(([key, value]) => ({ key, value })),
        optional: Boolean(p.optional)
      })),
      materials: (u.materials || []).map((m) => ({
        title: m.title || '',
        path: m.path || ''
      })),
      done_criteria: (u.done_criteria || []).map((c) => ({
        id: c.id,
        text: c.text || ''
      }))
    })),
    signoff_checklist: (detail.signoff_checklist || []).map((s) => ({
      id: s.id,
      text: s.text || ''
    }))
  };
}

/**
 * Deterministic serialization for dirty detection.
 */
export function serializeCurriculumDraft(draft: CurriculumDraft | null): string {
  if (!draft) return '';
  return JSON.stringify(draft);
}

/** Serializes a draft with the spaces around each value removed, as saving does. */
export function serializeTrimmedDraft(draft: CurriculumDraft): string {
  return JSON.stringify(draft, (_key, value) => (typeof value === 'string' ? value.trim() : value));
}

/**
 * Validates a CurriculumDraft before saving to disk.
 */
export function validateCurriculumDraft(draft: CurriculumDraft): string[] {
  const errors: string[] = [];
  if (!draft.title.trim()) {
    errors.push('Curriculum title cannot be empty.');
  }
  const seenUnits = new Set<string>();
  for (let i = 0; i < draft.units.length; i++) {
    const u = draft.units[i];
    const uid = u.id.trim();
    if (!uid) {
      errors.push(`Unit ${i + 1} is missing an ID.`);
    } else if (uid.includes('::')) {
      errors.push(`Unit "${uid}" cannot contain "::".`);
    } else if (seenUnits.has(uid)) {
      errors.push(`Duplicate unit ID "${uid}".`);
    } else {
      seenUnits.add(uid);
    }
    if (!u.title.trim()) {
      errors.push(`Unit "${uid || i + 1}" needs a title.`);
    }
    for (const q of u.quizzes) {
      if (q.mastery_threshold <= 0 || q.mastery_threshold > 1) {
        errors.push(`Quiz "${q.id}" mastery threshold must be between 1% and 100%.`);
      }
    }
  }
  return errors;
}

/**
 * Converts an editable CurriculumDraft into the input that saving takes.
 */
export function draftToCurriculumInput(draft: CurriculumDraft): curriculum.CurriculumInputDTO {
  return {
    id: draft.id,
    title: draft.title.trim(),
    subtitle: draft.subtitle.trim(),
    description: draft.description.trim(),
    profile: draft.profile.trim(),
    target_outcome: draft.target_outcome.trim(),
    timeline: draft.timeline.trim(),
    tags: draft.tags.map((t) => t.trim()).filter(Boolean),
    resources: {
      primary_spine: draft.resources.primary_spine
        .filter((r) => r.title.trim() || r.url.trim())
        .map((r) => ({
          title: r.title.trim(),
          url: r.url.trim(),
          note: r.note.trim()
        })),
      triage: draft.resources.triage
        .filter((t) => t.source.trim() || t.rows.length > 0)
        .map((t) => ({
          source: t.source.trim(),
          path: t.path.trim(),
          rows: t.rows
            .filter((row) => row.section.trim() || row.note.trim())
            .map((row) => ({
              priority: row.priority || 'use',
              section: row.section.trim(),
              note: row.note.trim()
            }))
        }))
    },
    units: draft.units.map((u) => ({
      id: u.id.trim(),
      title: u.title.trim(),
      goal: u.goal.trim(),
      time_budget: u.time_budget.trim(),
      topics: u.topics.map((t) => t.trim()).filter(Boolean),
      guides: u.guides
        .filter((g) => g.id.trim())
        .map((g) => ({
          id: g.id.trim(),
          title: g.title.trim(),
          suggested_path: g.suggested_path.trim(),
          optional: g.optional
        })),
      quizzes: u.quizzes
        .filter((q) => q.id.trim())
        .map((q) => ({
          id: q.id.trim(),
          title: q.title.trim(),
          suggested_path: q.suggested_path.trim(),
          mastery_threshold: q.mastery_threshold || DEFAULT_QUIZ_THRESHOLD,
          optional: q.optional
        })),
      readings: u.readings
        .filter((r) => r.title.trim())
        .map((r) => ({
          id: r.id.trim(),
          title: r.title.trim(),
          url: r.url.trim(),
          source: r.source.trim(),
          optional: r.optional
        })),
      projects: u.projects
        .filter((p) => p.title.trim())
        .map((p) => {
          const commands: Record<string, string> = {};
          for (const pair of p.commands) {
            const k = pair.key.trim();
            const v = pair.value.trim();
            if (k && v) commands[k] = v;
          }
          return {
            id: p.id.trim(),
            title: p.title.trim(),
            summary: p.summary.trim(),
            path: p.path.trim(),
            commands,
            optional: p.optional
          };
        }),
      materials: u.materials
        .filter((m) => m.path.trim())
        .map((m) => ({
          title: m.title.trim(),
          path: m.path.trim()
        })),
      done_criteria: u.done_criteria
        .filter((c) => c.text.trim())
        .map((c) => ({
          id: c.id.trim(),
          text: c.text.trim()
        }))
    })),
    signoff_checklist: draft.signoff_checklist
      .filter((s) => s.text.trim())
      .map((s) => ({
        id: s.id.trim(),
        text: s.text.trim()
      }))
  };
}

export function createEmptyUnitDraft(existingUnitIds: string[], index: number): UnitDraft {
  const id = generateUniqueId(`unit-${index + 1}`, existingUnitIds);
  return {
    id,
    title: `Unit ${index + 1}`,
    goal: '',
    time_budget: '',
    topics: [],
    guides: [],
    quizzes: [],
    readings: [],
    projects: [],
    materials: [],
    done_criteria: []
  };
}

/**
 * Starter builder: Blank curriculum with 1 starter unit.
 */
export function buildBlankStarter(
  id: string,
  title: string,
  meta: CurriculumStarterMeta = {}
): curriculum.CurriculumInputDTO {
  return draftToCurriculumInput({
    id,
    title,
    subtitle: meta.subtitle || '',
    description: '',
    profile: '',
    target_outcome: meta.target_outcome || '',
    timeline: meta.timeline || '',
    tags: [],
    resources: { primary_spine: [], triage: [] },
    units: [
      {
        id: 'unit-1',
        title: 'Foundations',
        goal: '',
        time_budget: '',
        topics: [],
        guides: [],
        quizzes: [],
        readings: [],
        projects: [],
        materials: [],
        done_criteria: []
      }
    ],
    signoff_checklist: []
  });
}

/**
 * Starter builder: Seeds a curriculum from a manifest Tour's ordered guide stops.
 */
export function buildTourStarter(
  id: string,
  title: string,
  tour: graph.TourDTO,
  meta: CurriculumStarterMeta = {}
): curriculum.CurriculumInputDTO {
  const guides = (tour.guides || []).filter(Boolean).map((gid) => ({
    id: gid,
    title: '',
    suggested_path: '',
    optional: false
  }));

  return draftToCurriculumInput({
    id,
    title,
    subtitle: meta.subtitle || `Seeded from tour "${tour.name}"`,
    description: '',
    profile: '',
    target_outcome: meta.target_outcome || '',
    timeline: meta.timeline || '',
    tags: [],
    resources: { primary_spine: [], triage: [] },
    units: [
      {
        id: 'unit-1',
        title: tour.name || 'Tour Sequence',
        goal: '',
        time_budget: '',
        topics: [],
        guides,
        quizzes: [],
        readings: [],
        projects: [],
        materials: [],
        done_criteria: []
      }
    ],
    signoff_checklist: []
  });
}

/**
 * Starter builder: Seeds a curriculum from a selected guide folder or scope.
 */
export function buildGuidesSubsetStarter(
  id: string,
  title: string,
  unitTitle: string,
  guides: graph.GuideSummaryDTO[],
  meta: CurriculumStarterMeta = {}
): curriculum.CurriculumInputDTO {
  const sorted = [...guides].sort((a, b) => a.id.localeCompare(b.id));
  return draftToCurriculumInput({
    id,
    title,
    subtitle: meta.subtitle || '',
    description: '',
    profile: '',
    target_outcome: meta.target_outcome || '',
    timeline: meta.timeline || '',
    tags: [],
    resources: { primary_spine: [], triage: [] },
    units: [
      {
        id: 'unit-1',
        title: unitTitle || 'Core Guides',
        goal: '',
        time_budget: '',
        topics: [],
        guides: sorted.map((g) => ({
          id: g.id,
          title: '',
          suggested_path: '',
          optional: false
        })),
        quizzes: [],
        readings: [],
        projects: [],
        materials: [],
        done_criteria: []
      }
    ],
    signoff_checklist: []
  });
}

/**
 * Extracts unique sorted folder paths across all curriculums for folder pickers.
 */
export function getCurriculumFolders(curriculums: curriculum.CurriculumSummaryDTO[]): string[] {
  const set = new Set<string>();
  for (const c of curriculums) {
    if (c.folder_path && c.folder_path.trim()) {
      const parts = c.folder_path.trim().split('/').filter(Boolean);
      let acc = '';
      for (const p of parts) {
        acc = acc ? `${acc}/${p}` : p;
        set.add(acc);
      }
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

/**
 * Extracts the pre-filled guide ID and default folder when creating a planned guide
 * directly from a curriculum card.
 */
export function parsePlannedGuideTarget(guide: {
  id: string;
  suggested_path?: string;
}): { id: string; folder: string } {
  const id = (guide.id || '').trim();
  const rawPath = (guide.suggested_path || '').trim().replace(/\\/g, '/').replace(/^\/+/, '');
  if (!rawPath) {
    return { id, folder: '' };
  }
  const lastSlash = rawPath.lastIndexOf('/');
  if (lastSlash === -1) {
    // If suggested_path has no slash and ends with .md, it lives at workspace root.
    return { id, folder: rawPath.toLowerCase().endsWith('.md') ? '' : rawPath };
  }
  const dirPart = rawPath.slice(0, lastSlash).replace(/^\/+|\/+$/g, '');
  return { id, folder: dirPart };
}

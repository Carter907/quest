import type { graph } from '../../wailsjs/go/models';

export interface EditableSubGuide {
  guide: string;
  segment: string;
}

export interface GuideDraftSnapshot {
  scope: string;
  tags: string[];
  prerequisites: string[];
  sub_guides: EditableSubGuide[];
  body: string;
  rawMode: boolean;
  rawContent: string;
}

export type GuideFrontmatterStatus = 'ok' | 'missing_frontmatter' | 'missing_scope' | 'parse_error';

export function getGuideFrontmatterStatus(
  guide: { has_frontmatter?: boolean; parse_error?: string; scope?: string } | null | undefined
): GuideFrontmatterStatus {
  if (!guide) return 'ok';
  if (guide.parse_error && guide.parse_error.trim() !== '') {
    return 'parse_error';
  }
  if (guide.has_frontmatter === false) {
    return 'missing_frontmatter';
  }
  if (!guide.scope || guide.scope.trim() === '') {
    return 'missing_scope';
  }
  return 'ok';
}

export function createGuideDraftSnapshot(detail: graph.GuideDetailDTO): GuideDraftSnapshot {
  return {
    scope: detail.scope || '',
    tags: [...(detail.tags || [])],
    prerequisites: [...(detail.prerequisites || [])],
    sub_guides: (detail.sub_guides || []).map((sg) => ({
      guide: sg.guide || '',
      segment: sg.segment || ''
    })),
    body: detail.body || '',
    rawMode: false,
    rawContent: detail.raw_content || ''
  };
}

export function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n/g, '\n');
}

/** Reports whether saving `body` would leave `savedBody` unchanged. Saving drops a final newline. */
export function isSameSavedBody(body: string, savedBody: string | undefined): boolean {
  const next = normalizeLineEndings(body);
  const saved = normalizeLineEndings(savedBody || '');
  return next === saved || next.replace(/\n$/, '') === saved;
}

/** Returns the smallest single edit that turns `current` into `next`, or null if they match. */
export function findTextChange(
  current: string,
  next: string
): { from: number; to: number; insert: string } | null {
  if (current === next) return null;
  const shorter = Math.min(current.length, next.length);
  let start = 0;
  while (start < shorter && current[start] === next[start]) start++;
  let end = 0;
  while (
    end < shorter - start &&
    current[current.length - 1 - end] === next[next.length - 1 - end]
  ) {
    end++;
  }
  return { from: start, to: current.length - end, insert: next.slice(start, next.length - end) };
}

export function countDraftBodyLines(body: string): number {
  if (!body) return 0;
  const normalized = normalizeLineEndings(body).replace(/\n$/, '');
  if (!normalized) return 0;
  return normalized.split('\n').length;
}

export function isGuideDraftDirty(
  draft: GuideDraftSnapshot | null,
  baseline: graph.GuideDetailDTO | null
): boolean {
  if (!draft || !baseline) return false;
  if (draft.rawMode) {
    return normalizeLineEndings(draft.rawContent) !== normalizeLineEndings(baseline.raw_content || '');
  }
  if ((draft.scope || '') !== (baseline.scope || '')) return true;
  if (!isSameSavedBody(draft.body, baseline.body)) return true;

  const baseTags = baseline.tags || [];
  if (draft.tags.length !== baseTags.length) return true;
  for (let i = 0; i < draft.tags.length; i++) {
    if (draft.tags[i] !== baseTags[i]) return true;
  }

  const basePrereqs = baseline.prerequisites || [];
  if (draft.prerequisites.length !== basePrereqs.length) return true;
  for (let i = 0; i < draft.prerequisites.length; i++) {
    if (draft.prerequisites[i] !== basePrereqs[i]) return true;
  }

  const baseSubs = baseline.sub_guides || [];
  if (draft.sub_guides.length !== baseSubs.length) return true;
  for (let i = 0; i < draft.sub_guides.length; i++) {
    const a = draft.sub_guides[i];
    const b = baseSubs[i];
    if (a.guide !== (b.guide || '') || a.segment !== (b.segment || '')) {
      return true;
    }
  }
  return false;
}

/**
 * Returns guides eligible to be added as horizontal prerequisites for currentGuideId:
 * same scope, excluding self, existing prerequisites, and parent guides that list currentGuideId as a sub-guide.
 */
export function getEligiblePrerequisites(
  graphDto: graph.GraphDTO | null,
  currentGuideId: string,
  currentScope: string,
  existingPrereqs: readonly string[]
): graph.GuideSummaryDTO[] {
  if (!graphDto || !currentScope) return [];
  const existingSet = new Set(existingPrereqs);
  const parentSet = new Set<string>();
  for (const g of graphDto.guides) {
    if ((g.sub_guides || []).some((sg) => sg.guide === currentGuideId)) {
      parentSet.add(g.id);
    }
  }
  return graphDto.guides.filter(
    (g) =>
      g.id !== currentGuideId &&
      g.scope === currentScope &&
      !existingSet.has(g.id) &&
      !parentSet.has(g.id)
  );
}

/**
 * Returns guides eligible to be linked as vertical sub-guides based on the manifest's
 * scope ladder and relaxed_subguides setting.
 */
export function getEligibleSubGuides(
  graphDto: graph.GraphDTO | null,
  currentGuideId: string,
  currentScope: string
): graph.GuideSummaryDTO[] {
  if (!graphDto || !currentScope) return [];
  const scopes = graphDto.scopes || [];
  const currentLevel = scopes.indexOf(currentScope);
  if (currentLevel <= 0) return [];

  return graphDto.guides.filter((g) => {
    if (g.id === currentGuideId) return false;
    const targetLevel = scopes.indexOf(g.scope);
    if (targetLevel < 0) return false;
    if (graphDto.relaxed_subguides) {
      return targetLevel < currentLevel;
    }
    return targetLevel === currentLevel - 1;
  });
}

function yamlQuote(val: string): string {
  if (/^[a-zA-Z0-9._/-]+$/.test(val) && !['true', 'false', 'null', 'yes', 'no'].includes(val.toLowerCase())) {
    return val;
  }
  return JSON.stringify(val);
}

/**
 * Produces a clean qst markdown+frontmatter document from structured draft fields
 * (used when switching from Structured Edit mode into Raw File mode).
 */
export function serializeStructuredToRaw(
  draft: Pick<GuideDraftSnapshot, 'scope' | 'prerequisites' | 'sub_guides' | 'tags' | 'body'>
): string {
  const lines: string[] = ['---'];
  lines.push(`scope: ${yamlQuote(draft.scope.trim())}`);

  if (draft.prerequisites.length === 0) {
    lines.push('prerequisites: []');
  } else {
    lines.push('prerequisites:');
    for (const p of draft.prerequisites) {
      lines.push(`  - ${yamlQuote(p)}`);
    }
  }

  if (draft.sub_guides.length > 0) {
    lines.push('sub_guides:');
    for (const sg of draft.sub_guides) {
      lines.push(`  - guide: ${yamlQuote(sg.guide)}`);
      lines.push(`    segment: ${JSON.stringify(sg.segment)}`);
    }
  }

  if (draft.tags.length > 0) {
    lines.push('tags:');
    for (const tg of draft.tags) {
      lines.push(`  - ${yamlQuote(tg)}`);
    }
  }

  lines.push('---');
  const normalizedBody = normalizeLineEndings(draft.body).replace(/\n$/, '');
  if (normalizedBody) {
    return `${lines.join('\n')}\n${normalizedBody}\n`;
  }
  return `${lines.join('\n')}\n`;
}

export function getGuideValidationErrors(
  validation: graph.ValidationResultDTO | null | undefined,
  guideId: string
): graph.ValidationIssueDTO[] {
  if (!validation?.issues?.length || !guideId) return [];
  return validation.issues.filter((iss) => iss.severity === 'error' && iss.guide_id === guideId);
}

export function formatGuideSaveIssuesToast(
  action: 'Saved' | 'Created' | 'Updated',
  guideId: string,
  validation: graph.ValidationResultDTO | null | undefined
): { message: string; detail: string } | null {
  const errs = getGuideValidationErrors(validation, guideId);
  if (errs.length === 0) return null;
  const countLabel = `${errs.length} validation ${errs.length === 1 ? 'issue' : 'issues'}`;
  const detail =
    errs.length === 1
      ? errs[0].message
      : `${errs[0].message} (+${errs.length - 1} more in Graph Health)`;
  return {
    message: `${action} "${guideId}" with ${countLabel}`,
    detail
  };
}

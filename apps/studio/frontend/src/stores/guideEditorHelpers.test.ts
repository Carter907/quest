import { describe, expect, it } from 'vitest';
import {
  countDraftBodyLines,
  createGuideDraftSnapshot,
  formatGuideSaveIssuesToast,
  getEligiblePrerequisites,
  getEligibleSubGuides,
  getGuideFrontmatterStatus,
  getGuideValidationErrors,
  findTextChange,
  isGuideDraftDirty,
  serializeStructuredToRaw
} from './guideEditorHelpers';
import type { graph } from '../../wailsjs/go/models';

const sampleGraph = {
  title: 'Test',
  scopes: ['definition', 'description', 'explanation'],
  relaxed_subguides: false,
  strict_coverage: false,
  require_subguides: true,
  tours: [],
  guides: [
    { id: 'def_a', scope: 'definition', folder_path: '', line_count: 3, prerequisites: [], sub_guides: [] },
    { id: 'def_b', scope: 'definition', folder_path: '', line_count: 3, prerequisites: ['def_a'], sub_guides: [] },
    { id: 'def_c', scope: 'definition', folder_path: '', line_count: 3, prerequisites: [], sub_guides: [] },
    {
      id: 'desc_1',
      scope: 'description',
      folder_path: '',
      line_count: 4,
      prerequisites: [],
      sub_guides: [{ guide: 'def_a', segment: '1-4' }]
    },
    {
      id: 'expl_1',
      scope: 'explanation',
      folder_path: '',
      line_count: 4,
      prerequisites: [],
      sub_guides: [{ guide: 'desc_1', segment: '1-4' }]
    }
  ]
} as unknown as graph.GraphDTO;

describe('guideEditorHelpers', () => {
  it('detects dirty state for structured and raw drafts accurately', () => {
    const detail = {
      id: 'def_a',
      scope: 'definition',
      body: '# Def A\nHello',
      raw_content: '---\nscope: definition\nprerequisites: []\n---\n# Def A\nHello\n',
      tags: ['core'],
      prerequisites: [],
      sub_guides: []
    } as unknown as graph.GuideDetailDTO;

    const draft = createGuideDraftSnapshot(detail);
    expect(isGuideDraftDirty(draft, detail)).toBe(false);

    draft.body = '# Def A\nHello world';
    expect(isGuideDraftDirty(draft, detail)).toBe(true);

    draft.body = '# Def A\nHello';
    draft.tags = ['core', 'extra'];
    expect(isGuideDraftDirty(draft, detail)).toBe(true);

    const rawDraft = { ...createGuideDraftSnapshot(detail), rawMode: true };
    expect(isGuideDraftDirty(rawDraft, detail)).toBe(false);
    rawDraft.rawContent += 'more\n';
    expect(isGuideDraftDirty(rawDraft, detail)).toBe(true);
  });

  it('filters eligible prerequisites to same-scope, non-self, non-existing, non-parent guides', () => {
    const eligible = getEligiblePrerequisites(sampleGraph, 'def_a', 'definition', ['def_b']);
    expect(eligible.map((g) => g.id)).toEqual(['def_c']);
  });

  it('filters eligible sub-guides respecting strict vs relaxed_subguides', () => {
    // Leaf scope cannot have sub-guides
    expect(getEligibleSubGuides(sampleGraph, 'def_a', 'definition')).toEqual([]);

    // Strict N-1: explanation -> only description
    const strictSubs = getEligibleSubGuides(sampleGraph, 'expl_1', 'explanation');
    expect(strictSubs.map((g) => g.id)).toEqual(['desc_1']);

    // Relaxed: explanation -> description + definitions
    const relaxedGraph = { ...sampleGraph, relaxed_subguides: true } as graph.GraphDTO;
    const relaxedSubs = getEligibleSubGuides(relaxedGraph, 'expl_1', 'explanation');
    expect(relaxedSubs.map((g) => g.id)).toEqual(['def_a', 'def_b', 'def_c', 'desc_1']);
  });

  it('counts draft body lines matching Go countBodyLines', () => {
    expect(countDraftBodyLines('')).toBe(0);
    expect(countDraftBodyLines('One line')).toBe(1);
    expect(countDraftBodyLines('One line\n')).toBe(1);
    expect(countDraftBodyLines('L1\nL2\nL3\n')).toBe(3);
  });

  it('serializes structured draft cleanly into raw YAML frontmatter + body', () => {
    const raw = serializeStructuredToRaw({
      scope: 'description',
      prerequisites: ['peer_1'],
      sub_guides: [{ guide: 'def_a', segment: '1-2' }],
      tags: ['intro'],
      body: '# Title\nBody line'
    });
    expect(raw).toContain('scope: description');
    expect(raw).toContain('  - peer_1');
    expect(raw).toContain('  - guide: def_a');
    expect(raw).toContain('    segment: "1-2"');
    expect(raw).toContain('---\n# Title\nBody line\n');
  });

  it('classifies guide frontmatter status accurately', () => {
    expect(getGuideFrontmatterStatus(null)).toBe('ok');
    expect(
      getGuideFrontmatterStatus({ has_frontmatter: true, scope: 'definition', parse_error: '' })
    ).toBe('ok');
    expect(
      getGuideFrontmatterStatus({ has_frontmatter: false, scope: '', parse_error: '' })
    ).toBe('missing_frontmatter');
    expect(
      getGuideFrontmatterStatus({ has_frontmatter: true, scope: '', parse_error: '' })
    ).toBe('missing_scope');
    expect(
      getGuideFrontmatterStatus({
        has_frontmatter: false,
        scope: '',
        parse_error: 'unclosed YAML frontmatter'
      })
    ).toBe('parse_error');
  });

  it('marks draft dirty immediately when selecting first scope on a guide missing frontmatter', () => {
    const missingFmGuide = {
      id: 'plain_note',
      scope: '',
      has_frontmatter: false,
      parse_error: '',
      body: '# Plain Note\nHello',
      raw_content: '# Plain Note\nHello\n',
      tags: [],
      prerequisites: [],
      sub_guides: []
    } as unknown as graph.GuideDetailDTO;

    const draft = createGuideDraftSnapshot(missingFmGuide);
    expect(draft.scope).toBe('');
    expect(isGuideDraftDirty(draft, missingFmGuide)).toBe(false);

    draft.scope = 'definition';
    expect(isGuideDraftDirty(draft, missingFmGuide)).toBe(true);
  });

  it('formats non-blocking save toasts only for errors belonging to the saved guide', () => {
    const validation = {
      valid: false,
      error_count: 3,
      warning_count: 1,
      issues: [
        { severity: 'warning', code: 'orphan_guide', guide_id: 'target', message: 'Orphan guide' },
        { severity: 'error', code: 'guide_missing_scope', guide_id: 'other', message: 'Other missing scope' },
        { severity: 'error', code: 'missing_required_subguides', guide_id: 'target', message: 'Needs a sub_guide' },
        { severity: 'error', code: 'subguide_segment_out_of_bounds', guide_id: 'target', message: 'Segment out of bounds' }
      ]
    } as unknown as graph.ValidationResultDTO;

    expect(getGuideValidationErrors(validation, 'clean')).toEqual([]);
    expect(formatGuideSaveIssuesToast('Saved', 'clean', validation)).toBeNull();

    expect(formatGuideSaveIssuesToast('Created', 'other', validation)).toEqual({
      message: 'Created "other" with 1 validation issue',
      detail: 'Other missing scope'
    });

    expect(formatGuideSaveIssuesToast('Saved', 'target', validation)).toEqual({
      message: 'Saved "target" with 2 validation issues',
      detail: 'Needs a sub_guide (+1 more in Graph Health)'
    });
  });
});

describe('findTextChange', () => {
  it.each([
    ['', 'abc'],
    ['abc', ''],
    ['one two three', 'one 2 three'],
    ['text\n', 'text'],
    ['aaa', 'aa'],
    ['aa', 'aaa'],
    ['same start', 'other']
  ])('turns %j into %j', (current, next) => {
    const change = findTextChange(current, next)!;
    expect(current.slice(0, change.from) + change.insert + current.slice(change.to)).toBe(next);
  });

  it('leaves matching text alone and changes only what differs', () => {
    expect(findTextChange('same', 'same')).toBeNull();
    expect(findTextChange('text\n', 'text')).toEqual({ from: 4, to: 5, insert: '' });
  });
});

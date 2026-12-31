import { describe, expect, it } from 'vitest';
import {
  defaultManifestDraft,
  filledSources,
  formatGuideIssueTooltip,
  formatRenameImpactDetail,
  getFolderIssueSummary,
  getGuideIssueMap,
  groupIssuesByGuide,
  groupIssuesByRule,
  manifestDraftEquals,
  manifestDraftFromGraph,
  moveArrayItem,
  slugifyFolderName,
  suggestedSubjects
} from './graphHelpers';
import type { graph, workspace } from '../models';

describe('graphHelpers', () => {
  it('creates standard 4-tier manifest defaults', () => {
    const d = defaultManifestDraft('Systems', 'Core systems');
    expect(d.title).toBe('Systems');
    expect(d.description).toBe('Core systems');
    expect(d.subjects).toEqual([]);
    expect(d.authors).toEqual([]);
    expect(d.license).toBe('');
    expect(d.sources).toEqual([]);
    expect(d.scopes).toEqual(['definition', 'description', 'explanation', 'lesson']);
    expect(d.require_subguides).toBe(true);
    expect(d.relaxed_subguides).toBe(false);
    expect(d.strict_coverage).toBe(false);
    expect(d.tours).toEqual([]);
  });

  it('slugifies titles into safe folder names', () => {
    expect(slugifyFolderName('Systems Programming 101')).toBe('systems-programming-101');
    expect(slugifyFolderName('  C++ & Rust: Basics!  ')).toBe('c-rust-basics');
    expect(slugifyFolderName('')).toBe('');
  });

  it('reorders array items immutably and handles out-of-bounds safely', () => {
    const src = ['a', 'b', 'c'];
    expect(moveArrayItem(src, 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moveArrayItem(src, 2, 0)).toEqual(['c', 'a', 'b']);
    expect(moveArrayItem(src, 0, -1)).toEqual(['a', 'b', 'c']);
    expect(src).toEqual(['a', 'b', 'c']);
  });

  it('aggregates per-guide error and warning counts from ValidationResultDTO', () => {
    const val = {
      valid: false,
      error_count: 2,
      warning_count: 1,
      issues: [
        { severity: 'error', code: 'e1', guide_id: 'pointers', message: 'err 1' },
        { severity: 'error', code: 'e2', guide_id: 'pointers', message: 'err 2' },
        { severity: 'warning', code: 'w1', guide_id: 'pointers', message: 'warn 1' },
        { severity: 'error', code: 'm1', message: 'manifest error without guide_id' }
      ]
    } as graph.ValidationResultDTO;

    const map = getGuideIssueMap(val);
    expect(map.size).toBe(1);
    expect(map.get('pointers')).toEqual({
      errors: 2,
      warnings: 1,
      errorMessages: ['err 1', 'err 2'],
      warningMessages: ['warn 1']
    });
    expect(formatGuideIssueTooltip(map.get('pointers')!)).toBe('err 1\nerr 2\nwarn 1');
    expect(getGuideIssueMap(null).size).toBe(0);
  });

  it('rolls up folder issue severity across nested folders and guides', () => {
    const val = {
      valid: false,
      error_count: 1,
      warning_count: 1,
      issues: [
        { severity: 'warning', code: 'orphan_guide', guide_id: 'a', message: 'Orphan a' },
        { severity: 'error', code: 'guide_missing_scope', guide_id: 'b', message: 'Missing scope' }
      ]
    } as graph.ValidationResultDTO;
    const map = getGuideIssueMap(val);

    const warnOnly = getFolderIssueSummary({ guides: [{ id: 'a' }], folders: [] }, map);
    expect(warnOnly.severity).toBe('warning');
    expect(warnOnly.tooltip).toBe('1 warning');

    const nestedErr = getFolderIssueSummary(
      { guides: [{ id: 'a' }], folders: [{ guides: [{ id: 'b' }], folders: [] }] },
      map
    );
    expect(nestedErr.severity).toBe('error');
    expect(nestedErr.errorGuides).toBe(1);
    expect(nestedErr.tooltip).toBe('1 error in 1 guide • 1 warning');
  });

  it('groups validation issues by guide and by rule with errors sorted first', () => {
    const issues = [
      { severity: 'warning', code: 'orphan_guide', guide_id: 'alpha', message: 'Orphan alpha' },
      { severity: 'error', code: 'missing_required_subguides', guide_id: 'beta', message: 'Needs sub-guide' },
      { severity: 'error', code: 'tour_missing_guide', guide_id: '', message: 'Tour missing x' }
    ] as graph.ValidationIssueDTO[];

    const byGuide = groupIssuesByGuide(issues, 'manifest.yaml');
    expect(byGuide.map((g) => g.label)).toEqual(['beta', 'manifest.yaml', 'alpha']);

    const byRule = groupIssuesByRule(issues);
    expect(byRule.map((g) => g.label)).toEqual([
      'Missing sub-guides',
      'Tour missing guide',
      'Orphan guides'
    ]);
  });

  it('groups problems that are not about a guide by the file or folder they are in', () => {
    const issues = [
      { severity: 'error', code: 'curriculum_empty', field: 'curriculums', message: 'No units' },
      { severity: 'error', code: 'quiz_empty', field: 'quizzes', message: 'No questions' },
      { severity: 'error', code: 'questions_unreadable', field: 'questions', message: 'Bad YAML' },
      { severity: 'error', code: 'question_invalid', field: 'questions', guide_id: 'alpha', message: 'No prompt' },
      { severity: 'error', code: 'tour_empty_name', field: 'tours', message: 'No name' }
    ] as graph.ValidationIssueDTO[];

    const groups = groupIssuesByGuide(issues, 'quest.yaml');
    expect(groups.map((g) => [g.label, g.isManifest])).toEqual([
      ['alpha', false],
      ['curriculums/', false],
      ['items.yaml', false],
      ['quest.yaml', true],
      ['quizzes/', false]
    ]);
  });

  it('clones GraphDTO into ManifestDraft and compares equality accurately', () => {
    const g = {
      title: 'Intro',
      description: 'Desc',
      scopes: ['definition', 'explanation'],
      relaxed_subguides: false,
      strict_coverage: false,
      require_subguides: true,
      tours: [{ name: 'Quick', guides: ['variables', 'pointers'] }]
    } as graph.GraphDTO;

    const a = manifestDraftFromGraph(g);
    const b = manifestDraftFromGraph(g);
    expect(manifestDraftEquals(a, b)).toBe(true);

    b.tours[0].guides.push('extra');
    expect(manifestDraftEquals(a, b)).toBe(false);
    expect(a.tours[0].guides).toEqual(['variables', 'pointers']);
  });

  it('tracks edits to subjects, including their order', () => {
    const g = { title: 'Intro', subjects: ['Science', 'Law'] } as graph.GraphDTO;
    const saved = manifestDraftFromGraph(g);
    expect(saved.subjects).toEqual(['Science', 'Law']);

    expect(manifestDraftEquals(saved, { ...saved, subjects: ['Science', 'Law'] })).toBe(true);
    expect(manifestDraftEquals(saved, { ...saved, subjects: ['Law', 'Science'] })).toBe(false);
    expect(manifestDraftEquals(saved, { ...saved, subjects: ['Science'] })).toBe(false);
    expect(manifestDraftFromGraph({ title: 'Intro' } as graph.GraphDTO).subjects).toEqual([]);
  });

  it('suggests only subjects that are not chosen yet', () => {
    expect(suggestedSubjects([])).toContain('Mathematics');
    const rest = suggestedSubjects([' mathematics', 'My own field']);
    expect(rest).not.toContain('Mathematics');
    expect(rest).toContain('Science');
  });

  it('tracks edits to authors and license', () => {
    const g = { title: 'Intro', authors: ['Ada', 'Ben'], license: 'CC-BY-4.0' } as graph.GraphDTO;
    const saved = manifestDraftFromGraph(g);
    expect(saved.authors).toEqual(['Ada', 'Ben']);
    expect(saved.license).toBe('CC-BY-4.0');

    expect(manifestDraftEquals(saved, { ...saved, authors: ['Ada', 'Cy'] })).toBe(false);
    expect(manifestDraftEquals(saved, { ...saved, authors: ['Ada'] })).toBe(false);
    expect(manifestDraftEquals(saved, { ...saved, license: '' })).toBe(false);
    expect(manifestDraftEquals(saved, { ...saved, authors: ['Ada', 'Ben'] })).toBe(true);

    const empty = manifestDraftFromGraph({ title: 'Intro' } as graph.GraphDTO);
    expect(empty.authors).toEqual([]);
    expect(empty.license).toBe('');
  });

  it('tracks edits to sources', () => {
    const g = { title: 'Intro', sources: [{ title: 'Book', by: 'Ada' }] } as graph.GraphDTO;
    const saved = manifestDraftFromGraph(g);
    const book = { title: 'Book', by: 'Ada', url: '', note: '' };
    expect(saved.sources).toEqual([book]);

    expect(manifestDraftEquals(saved, { ...saved, sources: [{ ...book }] })).toBe(true);
    expect(manifestDraftEquals(saved, { ...saved, sources: [] })).toBe(false);
    for (const field of ['title', 'by', 'url', 'note']) {
      const sources = [{ ...book, [field]: 'changed' }];
      expect(manifestDraftEquals(saved, { ...saved, sources })).toBe(false);
    }
    expect(manifestDraftFromGraph({ title: 'Intro' } as graph.GraphDTO).sources).toEqual([]);
  });

  it('saves every source that has any text', () => {
    const blank = { title: ' ', by: '', url: '', note: '' };
    const untitled = { ...blank, url: 'https://example.com' };
    expect(filledSources([blank, untitled])).toEqual([untitled]);
  });

  it('formats concise rename impact summaries and deduplicates guide/curriculum refs', () => {
    expect(formatRenameImpactDetail(null)).toBeUndefined();
    expect(
      formatRenameImpactDetail({
        referencing_prereq_guides: [],
        referencing_sub_guide_parents: [],
        referencing_tours: [],
        quiz_item_count: 0,
        curriculum_refs: [],
        practice_record_count: 0
      } as unknown as workspace.ImpactPreviewDTO)
    ).toBeUndefined();

    expect(
      formatRenameImpactDetail({
        referencing_prereq_guides: ['pointers', 'memory'],
        referencing_sub_guide_parents: [
          { parent_guide_id: 'pointers', segment: '1-5', would_violate_require_subguides: false },
          { parent_guide_id: 'overview', segment: '1-3', would_violate_require_subguides: false }
        ],
        referencing_tours: ['Quickstart'],
        quiz_item_count: 3,
        curriculum_refs: [
          { curriculum_id: 'cs101', curriculum_title: 'CS101', unit_id: 'u1', unit_title: 'Unit 1' },
          { curriculum_id: 'cs101', curriculum_title: 'CS101', unit_id: 'u2', unit_title: 'Unit 2' }
        ],
        practice_record_count: 1,
        note_count: 2
      } as unknown as workspace.ImpactPreviewDTO)
    ).toBe('Updated 3 guides, 1 tour, 3 questions, 1 curriculum, 1 practice record, 2 notes');
  });
});

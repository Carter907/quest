import { describe, expect, it } from 'vitest';
import {
  buildBlankStarter,
  buildGuidesSubsetStarter,
  buildTourStarter,
  createCurriculumDraft,
  draftToCurriculumInput,
  generateUniqueId,
  getCurriculumFolders,
  parsePlannedGuideTarget,
  serializeCurriculumDraft,
  slugifyCurriculumId,
  validateCurriculumDraft,
  validateCurriculumIdInput
} from './curriculumEditorHelpers';
import type { curriculum, graph } from '../models';

describe('curriculumEditorHelpers', () => {
  it('slugifies titles and generates unique IDs', () => {
    expect(slugifyCurriculumId('Operating Systems: 101!')).toBe('operating-systems-101');
    expect(generateUniqueId('Unit 1', ['unit-1', 'unit-1-2'])).toBe('unit-1-3');
    expect(generateUniqueId('   ', [])).toBe('item');
  });

  it('validates curriculum IDs against invalid chars and duplicates', () => {
    expect(validateCurriculumIdInput('os-track', ['ml-track'])).toBeNull();
    expect(validateCurriculumIdInput('', [])).toBeTruthy();
    expect(validateCurriculumIdInput('a::b', [])).toBeTruthy();
    expect(validateCurriculumIdInput('a/b', [])).toBeTruthy();
    expect(validateCurriculumIdInput('.hidden', [])).toBeTruthy();
    expect(validateCurriculumIdInput('Con', [])).toBeTruthy();
    expect(validateCurriculumIdInput('console', [])).toBeNull();
    expect(validateCurriculumIdInput('ML-TRACK', ['ml-track'])).toBeTruthy();
  });

  it('round-trips CurriculumDetailDTO through draft and input payload', () => {
    const detail = {
      id: 'os-track',
      title: 'Operating Systems',
      subtitle: 'Kernel track',
      description: 'Core OS',
      profile: 'self-paced',
      target_outcome: 'Write a scheduler',
      timeline: '4 weeks',
      file_path: '/tmp/curriculums/os-track.yaml',
      folder_path: 'systems',
      tags: ['os'],
      resources: {
        primary_spine: [{ title: 'OSTEP', url: 'https://example.com', note: 'Main' }],
        triage: [{ source: 'OSTEP', path: 'books/ostep', rows: [{ priority: 'use', section: 'Ch 4', note: '' }] }]
      },
      units: [
        {
          id: 'u1',
          title: 'Processes',
          goal: 'Learn fork',
          time_budget: '1w',
          topics: ['fork'],
          guides: [{ id: 'proc', title: 'proc', suggested_path: '', optional: false, status: 'available' }],
          quizzes: [{ id: 'q1', title: 'q1', suggested_path: '', mastery_threshold: 0.8, optional: false, status: 'available' }],
          readings: [{ id: 'r1', title: 'Ch 4', url: '', source: 'OSTEP', optional: false }],
          projects: [{ id: 'p1', title: 'Shell', summary: 'Build shell', path: 'labs/sh', commands: { test: 'go test' }, optional: false }],
          materials: [{ title: 'Notes', path: '.materials/os.pdf', exists: true }],
          done_criteria: [{ id: 'c1', text: 'Explain fork' }]
        }
      ],
      signoff_checklist: [{ id: 's1', text: 'Capstone' }]
    } as unknown as curriculum.CurriculumDetailDTO;

    const draft = createCurriculumDraft(detail);
    expect(validateCurriculumDraft(draft)).toEqual([]);
    const before = serializeCurriculumDraft(draft);
    draft.title = 'OS v2';
    expect(serializeCurriculumDraft(draft)).not.toBe(before);

    const payload = draftToCurriculumInput(draft);
    expect(payload.title).toBe('OS v2');
    expect(payload.units[0].projects[0].commands).toEqual({ test: 'go test' });
    expect(payload.units[0].guides[0].title).toBe('');
  });

  it('builds blank, tour, and guide subset starters', () => {
    const blank = buildBlankStarter('my-track', 'My Track', { timeline: '2 weeks' });
    expect(blank.units).toHaveLength(1);
    expect(blank.timeline).toBe('2 weeks');

    const tour = buildTourStarter('tour-track', 'Tour Track', {
      name: 'Intro Tour',
      guides: ['g1', 'g2']
    } as graph.TourDTO);
    expect(tour.units[0].guides.map((g) => g.id)).toEqual(['g1', 'g2']);

    const subset = buildGuidesSubsetStarter('folder-track', 'Folder Track', 'Systems', [
      { id: 'b-guide' },
      { id: 'a-guide' }
    ] as graph.GuideSummaryDTO[]);
    expect(subset.units[0].guides.map((g) => g.id)).toEqual(['a-guide', 'b-guide']);
  });

  it('extracts nested curriculum folders and planned guide targets', () => {
    const folders = getCurriculumFolders([
      { folder_path: 'systems/os' },
      { folder_path: 'ml' },
      { folder_path: '' }
    ] as curriculum.CurriculumSummaryDTO[]);
    expect(folders).toEqual(['ml', 'systems', 'systems/os']);

    expect(parsePlannedGuideTarget({ id: 'paging', suggested_path: 'systems/vm/paging.md' })).toEqual({
      id: 'paging',
      folder: 'systems/vm'
    });
    expect(parsePlannedGuideTarget({ id: 'intro', suggested_path: 'intro.md' })).toEqual({
      id: 'intro',
      folder: ''
    });
    expect(parsePlannedGuideTarget({ id: 'kernel', suggested_path: 'systems/kernel' })).toEqual({
      id: 'kernel',
      folder: 'systems'
    });
  });
});

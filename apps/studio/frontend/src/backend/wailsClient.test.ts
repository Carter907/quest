import { afterEach, describe, expect, it, vi } from 'vitest';
import * as app from '../../wailsjs/go/main/App.js';
import { ChangedError, type StudioClient } from '@qst/editor/studioClient';
import { WailsClient } from './wailsClient';

/** Stands in for the Go side, and records each call to it. */
function stubGo(responses: Record<string, unknown> = {}) {
  const calls: { method: string; args: unknown[] }[] = [];
  const App = Object.fromEntries(
    Object.keys(app).map((method) => [
      method,
      async (...args: unknown[]) => {
        calls.push({ method, args });
        return responses[method];
      }
    ])
  );
  vi.stubGlobal('window', { go: { main: { App } } });
  return calls;
}

/** Go methods whose name isn't the client's name with a capital. */
const RENAMED: Record<string, string> = {
  getCurriculumChecks: 'GetCurriculumProgress',
  openExternalUrl: 'OpenExternalURL'
};

/** Go methods the interface has never used. */
const UNUSED = [
  'GetPracticeDeck',
  'GetPracticeRecord',
  'GetQuizPracticeRecord',
  'GetSubtreePath',
  'SaveGuideContent',
  'SaveRecentGraph'
];

const DICTATION = {
  getStatus: 'GetSTTStatus',
  start: 'StartSTTRecording',
  stopAndTranscribe: 'StopAndTranscribeSTT',
  cancel: 'CancelSTTRecording'
} as const;

/** Client methods that don't call a Go method. */
const LOCAL = ['constructor', 'dictation', 'onWorkspaceChanged', 'onCloseRequested', 'resolveImageUrl', 'setNativeTheme'];

const MANIFEST = {
  title: 'Maps',
  description: '',
  scopes: ['concept'],
  relaxed_subguides: false,
  strict_coverage: true,
  require_subguides: false,
  tours: [{ name: 'Start', guides: ['A'] }]
};
const GUIDE = {
  id: 'A',
  scope: 'concept',
  body: '# A',
  prerequisites: ['B'],
  sub_guides: [{ guide: 'C', segment: '1-2' }],
  tags: ['x']
};
const CURRICULUM = {
  id: 'track',
  title: 'Track',
  subtitle: '',
  description: '',
  profile: '',
  target_outcome: '',
  timeline: '',
  tags: [],
  resources: { primary_spine: [], triage: [] },
  units: [],
  signoff_checklist: [{ id: 'done', text: 'Done' }]
};

/** The arguments to try for each method, all different so that swapped ones show up. */
const ARGS: { [K in keyof StudioClient]?: StudioClient[K] extends (...args: infer A) => unknown ? A : never } = {
  getRecentGraphs: [],
  selectGraphDirectory: [],
  selectParentDirectory: [],
  createGraphWorkspace: ['/parent', 'folder', MANIFEST],
  loadGraph: ['/graph'],
  updateManifest: ['/graph', { ...MANIFEST, base_revision: 'r1' }],
  validateGraph: ['/graph'],
  getGraphStats: ['/graph'],
  getGuide: ['/graph', 'A'],
  getLearningPath: ['/graph', 'A'],
  listGuideFolders: ['/graph'],
  createGuide: ['/graph', { ...GUIDE, folder_path: 'unit-1' }],
  saveGuide: ['/graph', { ...GUIDE, raw_mode: false, raw_content: '', base_revision: 'r1' }],
  moveGuide: ['/graph', 'A', 'unit-1'],
  previewRenameGuide: ['/graph', 'old', 'new'],
  renameGuide: ['/graph', 'old', 'new'],
  previewDeleteGuide: ['/graph', 'A', true],
  deleteGuide: ['/graph', 'A', { unlink_references: true, item_action: 'orphan' }],
  getQuizItems: ['/graph', 'A'],
  saveQuizItem: [
    '/graph',
    { id: 'q', guide_id: 'A', segment: 'ALL', scope: 'concept', type: 'essay', prompt: 'Why?' },
    'r1'
  ],
  deleteQuizItem: ['/graph', 'q', 'r1'],
  listStandaloneQuizzes: ['/graph'],
  getStandaloneQuiz: ['/graph', 'quiz'],
  listCurriculums: ['/graph'],
  getCurriculum: ['/graph', 'track'],
  createCurriculum: ['/graph', { folder_path: 'tracks', curriculum: CURRICULUM }],
  saveCurriculum: ['/graph', 'track', { ...CURRICULUM, base_revision: 'r1' }],
  renameCurriculum: ['/graph', 'old', 'new'],
  moveCurriculum: ['/graph', 'track', 'tracks'],
  duplicateCurriculum: ['/graph', 'source', 'new', 'Title', 'tracks'],
  deleteCurriculum: ['/graph', 'track'],
  getPracticeHistory: ['/graph'],
  recordPracticeAttempt: ['/graph', 'q', 'A', true],
  getQuizPracticeHistory: ['/graph'],
  recordQuizAttempt: ['/graph', 'quiz', 'q', true],
  getCurriculumChecks: ['/graph'],
  setCurriculumCheck: ['/graph', 'track::done', true],
  getCurriculumCheckCount: ['/graph', 'track'],
  resetCurriculumProgress: ['/graph', 'track'],
  openWorkspaceMaterial: ['/graph', '.materials/a.pdf'],
  openExternalUrl: ['https://example.com'],
  setHasUnsavedChanges: [true],
  confirmClose: []
};

afterEach(() => vi.unstubAllGlobals());

describe('WailsClient', () => {
  it.each(Object.entries(ARGS))('%s passes its arguments to Go', async (name, args) => {
    const calls = stubGo();
    await (new WailsClient() as any)[name](...args);

    const method = RENAMED[name] || name[0].toUpperCase() + name.slice(1);
    // Compare what crosses the bridge, which is JSON.
    expect(JSON.parse(JSON.stringify(calls))).toEqual([{ method, args }]);
  });

  it.each(Object.entries(DICTATION))('dictation.%s calls Go', async (name, method) => {
    const calls = stubGo();
    await new WailsClient().dictation![name as keyof typeof DICTATION]();
    expect(calls).toEqual([{ method, args: [] }]);
  });

  it('covers every Go method the interface uses', () => {
    const methods = Object.getOwnPropertyNames(WailsClient.prototype);
    expect(Object.keys(ARGS).sort()).toEqual(methods.filter((m) => !LOCAL.includes(m)).sort());
    expect(Object.keys(ARGS).length + Object.keys(DICTATION).length + UNUSED.length).toBe(
      Object.keys(app).length
    );
  });

  it.each(['updateManifest', 'saveGuide', 'saveQuizItem', 'deleteQuizItem', 'saveCurriculum'] as const)(
    '%s says when it was refused because the file changed',
    async (name) => {
      const App = Object.fromEntries(
        Object.keys(app).map((method) => [method, vi.fn()])
      );
      vi.stubGlobal('window', { go: { main: { App } } });
      const method = App[name[0].toUpperCase() + name.slice(1)];
      const save = () => (new WailsClient() as any)[name](...ARGS[name]!);

      method.mockRejectedValue(new Error('[changed] guide "A" changed'));
      await expect(save()).rejects.toThrow(new ChangedError('guide "A" changed'));
      await expect(save()).rejects.toBeInstanceOf(ChangedError);

      method.mockRejectedValue(new Error('disk full'));
      await expect(save()).rejects.toThrow('disk full');
      await expect(save()).rejects.not.toBeInstanceOf(ChangedError);
    }
  );

  it("gives saved progress the learner components' field names", async () => {
    const record = { item_id: 'q', attempts: 3, last_correct: true };
    stubGo({
      GetPracticeHistory: { q: { ...record, correct: 2, last_practiced_at: '2026-01-01' } },
      GetQuizPracticeHistory: null
    });
    const client = new WailsClient();
    expect(await client.getPracticeHistory('/graph')).toEqual({
      q: { ...record, correct_count: 2, last_attempted_at: '2026-01-01' }
    });
    expect(await client.getQuizPracticeHistory('/graph')).toEqual({});
  });

  it('returns only the checkmarks that are set', async () => {
    stubGo({ GetCurriculumProgress: { a: { completed: true }, b: { completed: false } } });
    expect(await new WailsClient().getCurriculumChecks('/graph')).toEqual({ a: true });
  });

  it("does without the window's features outside Studio", async () => {
    vi.stubGlobal('window', {});
    const client = new WailsClient();
    expect(client.dictation).toBeNull();
    client.onWorkspaceChanged(() => {})();
    client.onCloseRequested(() => {})();
    await client.setHasUnsavedChanges(true);
    await client.confirmClose();
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { curriculum, graph, quiz } from '@qst/editor/models';
import { ChangedError } from '@qst/editor/studioClient';
import type { GraphVersion } from './liveUpdates';
import { ServerClient } from './studioClient';

let report: (now: GraphVersion, before: GraphVersion) => Promise<void>;
vi.mock('./liveUpdates', () => ({
  watchGraph: (_url: string, onChange: typeof report) => {
    report = onChange;
    return () => {};
  }
}));

afterEach(() => vi.unstubAllGlobals());

const GUIDE = { id: 'C & C++', base_revision: 'r1', body: 'text' } as graph.SaveGuideRequest;

/** Answers each request when `answer` is called. */
function serve() {
  const requests: { url: string; method: string; body: unknown }[] = [];
  const waiting: ((res: Response) => void)[] = [];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ url, method: init?.method ?? 'GET', body });
    return new Promise<Response>((resolve) => waiting.push(resolve));
  });
  const answer = (body: unknown, options: { status?: number; versions?: string } = {}) => {
    const headers = options.versions ? { 'Quest-Edit': options.versions } : undefined;
    waiting.shift()!(new Response(JSON.stringify(body), { status: options.status, headers }));
  };
  const client = new ServerClient('lib1', 'My graph');
  const changed = vi.fn();
  client.onWorkspaceChanged(changed);
  return { client, requests, answer, changed };
}

const version = (files: string, images = 'i'): GraphVersion => ({ files, images });

describe('ServerClient', () => {
  it('sends an edit with the revision it started from', async () => {
    const { client, requests, answer } = serve();
    const saved = client.saveGuide('My graph', GUIDE);
    answer({ saved: true }, { versions: 'v1 v2' });
    expect(await saved).toEqual({ saved: true });
    expect(requests).toEqual([
      { url: '/api/libraries/lib1/graphs/My%20graph/guides/C%20%26%20C%2B%2B', method: 'PUT', body: GUIDE }
    ]);
  });

  it('tells an outdated edit from other failures', async () => {
    const { client, answer } = serve();
    const outdated = client.saveGuide('My graph', GUIDE);
    answer({ error: 'changed after it was read' }, { status: 409 });
    await expect(outdated).rejects.toEqual(new ChangedError('changed after it was read'));
    await expect(outdated).rejects.toBeInstanceOf(ChangedError);

    const failed = client.saveGuide('My graph', GUIDE);
    answer({ error: 'disk full' }, { status: 500 });
    await expect(failed).rejects.toThrow('disk full');
    await expect(failed).rejects.not.toBeInstanceOf(ChangedError);
  });

  it('saves the graph settings', async () => {
    const { client, requests, answer } = serve();
    const input = { title: 'New', base_revision: 'r1' } as graph.ManifestInputDTO;
    const saved = client.updateManifest('My graph', input);
    answer({ saved: true });
    expect(await saved).toEqual({ saved: true });
    expect(requests).toEqual([
      { url: '/api/libraries/lib1/graphs/My%20graph/manifest', method: 'PUT', body: input }
    ]);
  });

  it('creates, saves and deletes a question', async () => {
    const { client, requests, answer } = serve();
    const question = { id: 'Q 1/a', guide_id: 'Loops', type: 'essay', prompt: 'Why?' } as quiz.QuizItemDTO;
    const created = client.saveQuizItem('My graph', question, '');
    answer({ revision: 'r1' });
    expect(await created).toBe('r1');
    const saved = client.saveQuizItem('My graph', question, 'r1');
    answer({ revision: 'r2' });
    expect(await saved).toBe('r2');
    const deleted = client.deleteQuizItem('My graph', question.id, 'r1');
    answer({ error: 'changed' }, { status: 409 });
    await expect(deleted).rejects.toBeInstanceOf(ChangedError);

    const url = '/api/libraries/lib1/graphs/My%20graph/questions';
    expect(requests).toEqual([
      { url, method: 'POST', body: question },
      { url: `${url}/Q%201%2Fa`, method: 'PUT', body: { question, base_revision: 'r1' } },
      { url: `${url}/Q%201%2Fa/delete`, method: 'POST', body: { base_revision: 'r1' } }
    ]);
  });

  it('edits curriculums and clears their progress', async () => {
    const { client, requests, answer } = serve();
    const input = { id: 'a b', title: 'T', base_revision: 'r1' } as curriculum.CurriculumInputDTO;
    const calls: [Promise<unknown>, unknown][] = [
      [client.createCurriculum('My graph', { folder_path: 'f', curriculum: input }), {}],
      [client.saveCurriculum('My graph', 'a b', input), {}],
      [client.renameCurriculum('My graph', 'a b', 'new'), {}],
      [client.moveCurriculum('My graph', 'a b', 'f'), {}],
      [client.duplicateCurriculum('My graph', 'a b', 'new', 'Title', 'f'), {}],
      [client.deleteCurriculum('My graph', 'a b'), {}],
      [client.resetCurriculumProgress('My graph', 'a b'), { cleared_checks: 3 }]
    ];
    calls.forEach(([, result]) => answer(result));
    expect((await Promise.all(calls.map(([call]) => call))).at(-1)).toBe(3);
    const url = '/api/libraries/lib1/graphs/My%20graph/curriculums';
    expect(requests).toEqual([
      { url, method: 'POST', body: { folder_path: 'f', curriculum: input } },
      { url: `${url}/a%20b`, method: 'PUT', body: input },
      { url: `${url}/a%20b/rename`, method: 'POST', body: { to: 'new' } },
      { url: `${url}/a%20b/move`, method: 'POST', body: { folder: 'f' } },
      {
        url: `${url}/a%20b/duplicate`,
        method: 'POST',
        body: { to: 'new', title: 'Title', folder: 'f' }
      },
      { url: `${url}/a%20b/delete`, method: 'POST', body: {} },
      { url: `${url}/a%20b/reset`, method: 'POST', body: {} }
    ]);

    const count = client.getCurriculumCheckCount('My graph', 'a');
    answer({ curriculum_checks: { 'a::x': true, 'a::y': true, 'a b::x': true } });
    expect(await count).toBe(2);
  });

  it('reports changes from outside, but not its own', async () => {
    const { client, answer, changed } = serve();
    const first = client.saveGuide('My graph', GUIDE);
    answer({ saved: true }, { versions: 'v1 v2' });
    await first;
    await report(version('v2'), version('v1'));
    expect(changed).not.toHaveBeenCalled();

    // Two saves can arrive as one change.
    for (const versions of ['v2 v3', 'v3 v4']) {
      const save = client.saveGuide('My graph', GUIDE);
      answer({ saved: true }, { versions });
      await save;
    }
    await report(version('v4'), version('v2'));
    expect(changed).not.toHaveBeenCalled();

    await report(version('v5'), version('v4'));
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('reports an outside change that arrives together with its own', async () => {
    const { client, answer, changed } = serve();
    // Someone else made v2 from v1 just before this page's edit.
    const save = client.saveGuide('My graph', GUIDE);
    answer({ saved: true }, { versions: 'v2 v3' });
    await save;
    await report(version('v3'), version('v1'));
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('waits for a save that is still running before judging a change', async () => {
    const { client, answer, changed } = serve();
    const save = client.saveGuide('My graph', GUIDE);
    const reported = report(version('v2'), version('v1'));
    answer({ saved: true }, { versions: 'v1 v2' });
    await Promise.all([save, reported]);
    expect(changed).not.toHaveBeenCalled();
  });

  it('copes with an edit that changed nothing', async () => {
    const { client, answer, changed } = serve();
    const move = client.moveGuide('My graph', 'Loops', '');
    answer({ saved: true }, { versions: 'v1 v1' });
    await move;
    await report(version('v2'), version('v1'));
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('loads images again once they change', async () => {
    const { client } = serve();
    const url = '/api/libraries/lib1/graphs/My%20graph/images/basics/a.png';
    expect(client.resolveImageUrl('a.png', 'basics')).toBe(url);
    await report(version('v2', 'new'), version('v1', 'old'));
    expect(client.resolveImageUrl('a.png', 'basics')).toBe(`${url}?v=new`);
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { GraphBackend } from './graphBackend';

afterEach(() => vi.unstubAllGlobals());

const PROGRESS = {
  practice: { q1: { item_id: 'q1', attempts: 1 } },
  quizzes: {},
  curriculum_checks: { 'c::u::guide::x': true }
};

/** Answers requests in turn with a status and body, and records them. */
function serve(...answers: [number, unknown][]) {
  const requests: { url: string; method: string; body: unknown }[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    requests.push({
      url,
      method: init?.method ?? 'GET',
      body: init?.body ? JSON.parse(String(init.body)) : undefined
    });
    const [status, body] = answers.shift() ?? [500, {}];
    return new Response(JSON.stringify(body), { status });
  });
  const problems: string[] = [];
  const backend = new GraphBackend('My graph', (message) => problems.push(message));
  return { backend, problems, requests };
}

describe('GraphBackend', () => {
  it('saves an answer and returns the new progress', async () => {
    const { backend, problems, requests } = serve([200, PROGRESS]);
    expect(await backend.recordPracticeAttempt('q1', 'Loops', true)).toEqual(PROGRESS.practice);
    expect(requests).toEqual([
      {
        url: '/api/graphs/My%20graph/progress/practice',
        method: 'POST',
        body: { item_id: 'q1', guide_id: 'Loops', correct: true }
      }
    ]);
    expect(problems).toEqual([]);
  });

  it('keeps earlier progress and says so when an answer is not saved', async () => {
    const { backend, problems } = serve([200, PROGRESS], [500, { error: 'disk full' }]);
    await backend.loadPracticeHistory();
    expect(await backend.recordQuizAttempt('quiz', 'q2', true)).toEqual({});
    expect(problems).toEqual(["This wasn't saved: disk full"]);
    const { backend: other, problems: more } = serve([200, PROGRESS], [401, { error: 'signed out' }]);
    await other.loadCurriculumChecks();
    expect(await other.setCurriculumCheck('new', true)).toEqual(PROGRESS.curriculum_checks);
    expect(more).toEqual(["This wasn't saved: signed out"]);
  });

  it('says when saved progress cannot be loaded', async () => {
    const { backend, problems } = serve([404, { error: 'damaged file' }]);
    expect(await backend.loadPracticeHistory()).toEqual({});
    expect(problems).toEqual(["Your saved progress couldn't be loaded: damaged file"]);
  });

  it('finds images and course files in the graph', () => {
    const { backend } = serve();
    expect(backend.resolveImageUrl('images/a b.svg', 'unit 1')).toBe(
      '/api/graphs/My%20graph/images/unit%201/images/a%20b.svg'
    );
    expect(backend.resolveImageUrl('https://example.com/a.png', '')).toBe('https://example.com/a.png');
    expect(backend.resolveMaterialUrl('.materials/week 1.pdf')).toBe(
      '/api/graphs/My%20graph/materials/.materials/week%201.pdf'
    );
    expect(backend.resolveMaterialUrl('')).toBe('');
  });
});

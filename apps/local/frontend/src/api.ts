import type { curriculum, graph, GraphOverview, practice, quiz, quizzes } from '@qst/ui/models';

// These match apps/local/internal/webserver/library.go.
export interface GraphSummary {
  /** The graph's folder. */
  name: string;
  title: string;
  description: string;
  guide_count: number;
  question_count: number;
  quiz_count: number;
  curriculum_count: number;
  /** Why the graph can't be opened, or empty. */
  problem: string;
}

export interface Library {
  name: string;
  graphs: GraphSummary[];
}

/** Matches apps/local/internal/webserver/progress.go. */
export interface Progress {
  practice: Record<string, practice.PracticeRecordDTO>;
  quizzes: Record<string, practice.QuizPracticeRecordDTO>;
  /** Only what is ticked. */
  curriculum_checks: Record<string, boolean>;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

/** An edit's result, with the graph's versions before and after it. */
export interface Edited<T> {
  result: T;
  before: string;
  after: string;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  return (await send<T>(path, init)).body;
}

async function send<T>(path: string, init?: RequestInit): Promise<{ body: T; headers: Headers }> {
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch {
    throw new Error("Can't reach quest. Check that quest serve is still running.");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || body === null) {
    throw new ApiError(body?.error || `quest answered with an error (${res.status})`, res.status);
  }
  return { body: body as T, headers: res.headers };
}

function jsonBody(method: string, body: object): RequestInit {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

export function loadLibrary(): Promise<Library> {
  return request('/api/library');
}

/** The API for one graph. */
export class GraphApi {
  private readonly root: string;

  constructor(name: string) {
    this.root = `/api/graphs/${encodeURIComponent(name)}`;
  }

  overview(): Promise<GraphOverview> {
    return request(this.root);
  }

  guide(id: string): Promise<graph.GuideDetailDTO> {
    return request(`${this.root}/guides/${encodeURIComponent(id)}`);
  }

  questions(): Promise<quiz.QuizItemDTO[]> {
    return request(`${this.root}/questions`);
  }

  quiz(id: string): Promise<quizzes.StandaloneQuizDetailDTO> {
    return request(`${this.root}/quizzes/${encodeURIComponent(id)}`);
  }

  curriculum(id: string): Promise<curriculum.CurriculumDetailDTO> {
    return request(`${this.root}/curriculums/${encodeURIComponent(id)}`);
  }

  progress(): Promise<Progress> {
    return request(`${this.root}/progress`);
  }

  /** Saves one answer or tick, and returns all of the graph's progress. */
  saveProgress(kind: 'practice' | 'quizzes' | 'curriculums', change: object): Promise<Progress> {
    return request(`${this.root}/progress/${kind}`, jsonBody('POST', change));
  }

  /** Gets what the editors need beyond the reader's data. */
  get<T>(path: string): Promise<T> {
    return request(this.root + path);
  }

  async edit<T>(method: 'POST' | 'PUT', path: string, change: object): Promise<Edited<T>> {
    const { body, headers } = await send<T>(this.root + path, jsonBody(method, change));
    // Matches editHeader in apps/local/internal/webserver/edit.go.
    const [before = '', after = ''] = headers.get('Quest-Edit')?.split(' ') ?? [];
    return { result: body, before, after };
  }

  /** Where to listen for changes to the graph's files. */
  changesUrl(): string {
    return `${this.root}/changes`;
  }

  /** Takes a path that is already encoded. */
  imageUrl(path: string): string {
    return `${this.root}/images/${path}`;
  }

  /** Takes a path that is already encoded. */
  materialUrl(path: string): string {
    return `${this.root}/materials/${path}`;
  }
}

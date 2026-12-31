import type { DictationStatus } from '@qst/ui/stores/dictationStore';
import type { NoteInput } from '@qst/ui/stores/viewer/notesBackend';
import type { NoteKind } from './routes';
import type { graph as graphEdits } from '@qst/editor/models';
import type {
  curriculum,
  graph,
  GraphOverview,
  journal,
  practice,
  quiz,
  quizzes
} from '@qst/ui/models';

// These match apps/local/internal/webserver/library.go.
export interface GraphSummary {
  /** The graph's folder, such as `calculus` or `Maps/PostGIS`. */
  name: string;
  /** The library folder that holds the graph, or empty if the library itself does. */
  folder: string;
  title: string;
  description: string;
  /** Helps the filter find the graph. The page doesn't show them. */
  subjects: string[];
  guide_count: number;
  question_count: number;
  quiz_count: number;
  curriculum_count: number;
  /** When the graph was last opened or practiced, or empty. */
  last_used: string;
  /** What can't be read, or empty. A graph that has one opens only in the editor, if `can_edit` is true. */
  problem: string;
  can_edit: boolean;
}

/** The folder of graphs that the app has open. */
export interface Library {
  /** Part of the address of every graph's data, so that a page can't reach another library's graphs. */
  id: string;
  name: string;
  path: string;
  /** True if the library is a single graph, which can't hold others. */
  is_graph: boolean;
}

// These match apps/local/internal/webserver/folders.go.
export interface FolderSummary {
  name: string;
  path: string;
  is_graph: boolean;
}

export interface Folder {
  path: string;
  /** Empty at the top of a drive. */
  parent: string;
  is_graph: boolean;
  /** Graphs directly in the folder, not those one folder down. */
  graph_count: number;
  folders: FolderSummary[];
}

/** Matches Summary in engine/notes in the qst repository. */
export interface NoteSummary {
  name: string;
  description?: string;
  /** Why the note can't be read. */
  problem?: string;
}

/** Matches Note in engine/notes in the qst repository. */
export interface Note {
  name: string;
  description?: string;
  text: string;
  revision: string;
}

/** Matches apps/local/internal/webserver/notes.go. */
export interface StyleUses {
  graphs: string[];
  /** Graphs with a plan that can't be read, which may use the style too. */
  unread: string[];
}

/** Matches apps/local/internal/webserver/progress.go. */
export interface Progress {
  practice: Record<string, practice.PracticeRecordDTO>;
  quizzes: Record<string, practice.QuizPracticeRecordDTO>;
  /** Only what is ticked. */
  curriculum_checks: Record<string, boolean>;
}

/** What to show before a graph is shared. Matches apps/local/internal/webserver/share.go. */
export interface Share {
  file_name: string;
  /** Errors stop the download. The other lists are empty if there are any. */
  errors: string[];
  warnings: string[];
  /** Course files that can be included. `size` is in bytes. */
  materials: { path: string; title: string; size: number }[];
}

export interface ShareChoices {
  /** The paths of the course files to include. */
  materials: string[];
  allow_search: boolean;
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
  const res = await getAnswer(path, init);
  const body = await res.json().catch(() => null);
  if (body === null) throw failedAnswer(res);
  return { body: body as T, headers: res.headers };
}

function failedAnswer(res: Response, message?: string): ApiError {
  return new ApiError(message || `quest answered with an error (${res.status})`, res.status);
}

/** Fails with the server's own message if it refuses the request. */
async function getAnswer(path: string, init?: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch {
    throw new Error("Can't reach quest. Check that quest serve is still running.");
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw failedAnswer(res, body?.error);
  }
  return res;
}

function jsonBody(method: string, body: object): RequestInit {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

export function loadLibrary(): Promise<Library> {
  return request('/api/library');
}

/** Opens another folder in place of the current library, for every tab. */
export function openLibrary(path: string): Promise<Library> {
  return request('/api/library', jsonBody('POST', { path }));
}

/** Lists the folders in any folder on this computer. Leave the path out for the library's own. */
export function loadFolder(path = ''): Promise<Folder> {
  return request(`/api/folders?path=${encodeURIComponent(path)}`);
}

/** Lists the folders that were open before the current library, newest first. */
export function loadRecentFolders(): Promise<FolderSummary[]> {
  return request('/api/folders/recent');
}

function graphsUrl(library: string): string {
  return `/api/libraries/${library}/graphs`;
}

export function loadGraphs(library: string): Promise<GraphSummary[]> {
  return request(graphsUrl(library));
}

export function createGraph(
  library: string,
  folder: string,
  settings: object
): Promise<graphEdits.GraphMutationResultDTO> {
  return request(graphsUrl(library), jsonBody('POST', { folder, settings }));
}

/** Says whether Whisper is installed. */
export function loadDictationStatus(): Promise<DictationStatus> {
  return request('/api/dictation');
}

/** Turns a WAV recording into text on this computer. */
export function transcribe(recording: ArrayBuffer, signal: AbortSignal): Promise<{ text: string }> {
  return request('/api/dictation', {
    method: 'POST',
    headers: { 'Content-Type': 'audio/wav' },
    body: recording,
    signal
  });
}

/** The API for the learners, or for one library's teaching styles. */
export class NoteApi {
  private readonly root: string;

  constructor(kind: NoteKind, library: string) {
    this.root = kind === 'learners' ? '/api/learners' : `/api/libraries/${library}/styles`;
  }

  private url(name: string): string {
    return `${this.root}/${encodeURIComponent(name)}`;
  }

  list(): Promise<NoteSummary[]> {
    return request(this.root);
  }

  read(name: string): Promise<Note> {
    return request(this.url(name));
  }

  create(note: { name: string; description: string; text: string }): Promise<Note> {
    return request(this.root, jsonBody('POST', note));
  }

  save(name: string, note: { description: string; text: string }, revision: string): Promise<Note> {
    return request(this.url(name), jsonBody('PUT', { ...note, base_revision: revision }));
  }

  async delete(name: string, revision: string): Promise<void> {
    await request(`${this.url(name)}/delete`, jsonBody('POST', { base_revision: revision }));
  }

  /** Only teaching styles have uses. */
  uses(name: string): Promise<StyleUses> {
    return request(`${this.url(name)}/uses`);
  }
}

/** The API for one graph. */
export class GraphApi {
  private readonly root: string;

  constructor(library: string, name: string) {
    this.root = `${graphsUrl(library)}/${encodeURIComponent(name)}`;
  }

  /** Saves that the user opened the graph. */
  async markOpened(): Promise<void> {
    await request(`${this.root}/opened`, { method: 'POST' });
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

  notes(): Promise<Record<string, journal.NoteDTO>> {
    return request(`${this.root}/journal`);
  }

  saveNote({ id, guide_id, passages, text, updated_at }: NoteInput): Promise<journal.NoteDTO> {
    return id
      ? request(this.noteUrl(id), jsonBody('PUT', { guide_id, passages, text, updated_at }))
      : request(`${this.root}/journal`, jsonBody('POST', { guide_id, passages, text }));
  }

  deleteNote(id: string, updatedAt: string): Promise<object> {
    return request(`${this.noteUrl(id)}/delete`, jsonBody('POST', { updated_at: updatedAt }));
  }

  private noteUrl(id: string): string {
    return `${this.root}/journal/${encodeURIComponent(id)}`;
  }

  share(): Promise<Share> {
    return request(`${this.root}/share`);
  }

  /** Makes a website from the graph, and returns it as a ZIP. */
  async downloadSite(choices: ShareChoices): Promise<Blob> {
    const res = await getAnswer(`${this.root}/share`, jsonBody('POST', choices));
    return res.blob();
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

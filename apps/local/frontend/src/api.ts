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

async function get<T>(path: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path);
  } catch {
    throw new Error("Can't reach quest. Check that quest serve is still running.");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || body === null) {
    throw new Error(body?.error || `quest answered with an error (${res.status})`);
  }
  return body as T;
}

export function loadLibrary(): Promise<Library> {
  return get<Library>('/api/library');
}

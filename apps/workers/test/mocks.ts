import type {
  CacheLike,
  KVNamespace,
  KVNamespaceListResult,
  R2Bucket,
  R2HTTPMetadata,
  R2ListOptions,
  R2Object,
  R2ObjectBody,
  R2Objects,
  R2PutOptions
} from '../shared/src/cfTypes.ts';

export class MemoryKV implements KVNamespace {
  store = new Map<string, string>();

  async get(key: string, type?: 'text'): Promise<string | null>;
  async get<T = unknown>(key: string, type: 'json'): Promise<T | null>;
  async get(key: string, type?: 'text' | 'json'): Promise<unknown> {
    const raw = this.store.get(key);
    if (raw === undefined) return null;
    if (type === 'json') return JSON.parse(raw);
    return raw;
  }

  async put(key: string, value: string): Promise<void> {
    this.store.set(key, value);
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }

  async list(options?: { prefix?: string; limit?: number }): Promise<KVNamespaceListResult> {
    const prefix = options?.prefix || '';
    const keys = [...this.store.keys()]
      .filter((k) => k.startsWith(prefix))
      .sort()
      .map((name) => ({ name }));
    return { keys, list_complete: true };
  }
}

interface StoredR2Entry {
  data: Uint8Array;
  httpMetadata?: R2HTTPMetadata;
  uploaded: Date;
}

export class MemoryR2 implements R2Bucket {
  objects = new Map<string, StoredR2Entry>();

  putWithDate(key: string, value: string | Uint8Array, uploaded: Date, contentType?: string): void {
    const data = typeof value === 'string' ? new TextEncoder().encode(value) : value;
    this.objects.set(key, {
      data,
      httpMetadata: contentType ? { contentType } : undefined,
      uploaded
    });
  }

  async head(key: string): Promise<R2Object | null> {
    const entry = this.objects.get(key);
    if (!entry) return null;
    return {
      key,
      size: entry.data.byteLength,
      etag: `"${key}"`,
      uploaded: entry.uploaded,
      httpMetadata: entry.httpMetadata
    };
  }

  async get(key: string): Promise<R2ObjectBody | null> {
    const entry = this.objects.get(key);
    if (!entry) return null;
    const copy = new Uint8Array(entry.data);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(copy);
        controller.close();
      }
    });
    return {
      key,
      size: entry.data.byteLength,
      etag: `"${key}"`,
      uploaded: entry.uploaded,
      httpMetadata: entry.httpMetadata,
      body: stream,
      async arrayBuffer() {
        return copy.buffer.slice(copy.byteOffset, copy.byteOffset + copy.byteLength);
      },
      async text() {
        return new TextDecoder().decode(copy);
      }
    };
  }

  async put(
    key: string,
    value: ReadableStream<Uint8Array> | ArrayBuffer | ArrayBufferView | string | null,
    options?: R2PutOptions
  ): Promise<R2Object | null> {
    let data: Uint8Array;
    if (value === null) {
      data = new Uint8Array();
    } else if (typeof value === 'string') {
      data = new TextEncoder().encode(value);
    } else if (value instanceof ArrayBuffer) {
      data = new Uint8Array(value);
    } else if (ArrayBuffer.isView(value)) {
      data = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    } else {
      const reader = value.getReader();
      const chunks: Uint8Array[] = [];
      while (true) {
        const { done, value: chunk } = await reader.read();
        if (done) break;
        if (chunk) chunks.push(chunk);
      }
      const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
      data = new Uint8Array(total);
      let offset = 0;
      for (const c of chunks) {
        data.set(c, offset);
        offset += c.byteLength;
      }
    }

    const uploaded = new Date();
    this.objects.set(key, {
      data,
      httpMetadata: options?.httpMetadata,
      uploaded
    });
    return this.head(key);
  }

  async delete(keys: string | string[]): Promise<void> {
    const list = Array.isArray(keys) ? keys : [keys];
    for (const k of list) {
      this.objects.delete(k);
    }
  }

  async list(options?: R2ListOptions): Promise<R2Objects> {
    const prefix = options?.prefix || '';
    const matched: R2Object[] = [];
    for (const [key, entry] of this.objects.entries()) {
      if (key.startsWith(prefix)) {
        matched.push({
          key,
          size: entry.data.byteLength,
          etag: `"${key}"`,
          uploaded: entry.uploaded,
          httpMetadata: entry.httpMetadata
        });
      }
    }
    matched.sort((a, b) => a.key.localeCompare(b.key));
    return {
      objects: matched,
      truncated: false,
      delimitedPrefixes: []
    };
  }
}

export class MemoryCache implements CacheLike {
  private entries = new Map<string, { status: number; headers: [string, string][]; body: Uint8Array }>();
  hits = 0;
  puts = 0;

  private keyOf(req: Request | string): string {
    return typeof req === 'string' ? req : req.url;
  }

  async match(request: Request | string): Promise<Response | undefined> {
    const entry = this.entries.get(this.keyOf(request));
    if (!entry) return undefined;
    this.hits++;
    const buf = new ArrayBuffer(entry.body.byteLength);
    new Uint8Array(buf).set(entry.body);
    return new Response(buf, {
      status: entry.status,
      headers: new Headers(entry.headers)
    });
  }

  async put(request: Request | string, response: Response): Promise<void> {
    const body = new Uint8Array(await response.arrayBuffer());
    const headers: [string, string][] = [];
    response.headers.forEach((v, k) => headers.push([k, v]));
    this.entries.set(this.keyOf(request), { status: response.status, headers, body });
    this.puts++;
  }
}

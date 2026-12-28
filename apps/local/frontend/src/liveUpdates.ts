/** Matches graphVersion in apps/local/internal/webserver/changes.go. */
export interface GraphVersion {
  /** Covers every file, including images. */
  files: string;
  images: string;
}

/**
 * Calls `onChange` after a graph's files change, one call at a time. Returns a function that stops it.
 *
 * A browser allows only a few open connections to one server, so a hidden tab gives its connection up and catches up when
 * it is shown again.
 */
export function watchGraph(
  url: string,
  onChange: (now: GraphVersion, before: GraphVersion) => Promise<void>
): () => void {
  let source: EventSource | null = null;
  let shown: GraphVersion | null = null;
  let latest: GraphVersion | null = null;
  let updating = false;

  async function update() {
    if (updating) return;
    updating = true;
    while (source && shown && latest && latest.files !== shown.files) {
      const before = shown;
      shown = latest;
      await onChange(shown, before);
    }
    updating = false;
  }

  function connect() {
    // The browser connects again by itself if quest stops for a while.
    source ??= new EventSource(url);
    source.onmessage = (event) => {
      latest = JSON.parse(event.data) as GraphVersion;
      // The first version is the one that the page has just loaded.
      shown ??= latest;
      void update();
      if (document.hidden) disconnect();
    };
  }

  function disconnect() {
    source?.close();
    source = null;
  }

  function onVisibilityChange() {
    if (!document.hidden) connect();
    else if (shown) disconnect();
  }

  connect();
  document.addEventListener('visibilitychange', onVisibilityChange);
  return () => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    disconnect();
  };
}

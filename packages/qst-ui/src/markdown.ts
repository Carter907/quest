import { Marked, marked, Renderer, type MarkedExtension, type Tokens } from 'marked';
import hljs from 'highlight.js/lib/common';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { isSegmentMarkerLine } from './stores/segments';

export interface RenderedGuideBlock {
  startLine: number;
  endLine: number;
  rawText: string;
  html: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const markedOptions: MarkedExtension = {
  gfm: true,
  breaks: true,
  renderer: {
    code({ text, lang }: Tokens.Code): string {
      const normalizedLang = (lang || '').trim().split(/\s+/)[0].toLowerCase();

      if (normalizedLang === 'mermaid') {
        const encoded = encodeURIComponent(text);
        return `<div class="qst-mermaid-block" data-mermaid-source="${encoded}"><pre class="qst-mermaid-fallback"><code>${escapeHtml(text)}</code></pre></div>\n`;
      }

      if (normalizedLang && hljs.getLanguage(normalizedLang)) {
        try {
          const highlighted = hljs.highlight(text, {
            language: normalizedLang,
            ignoreIllegals: true
          }).value;
          return `<pre><code class="hljs language-${escapeHtml(normalizedLang)}">${highlighted}</code></pre>\n`;
        } catch {
          // Fall through to plain monospace block
        }
      }

      return `<pre><code>${escapeHtml(text)}</code></pre>\n`;
    }
  }
};

marked.use(markedOptions);

/** Shows HTML as it was typed. */
const markedWithoutHtml = new Marked(markedOptions, {
  renderer: {
    html({ text, block }: Tokens.HTML | Tokens.Tag): string {
      return block ? `<p>${escapeHtml(text.trim())}</p>\n` : escapeHtml(text);
    }
  }
});

/** Removes comments from HTML. Tags are matched too, so that `<!--` in an attribute stays. */
function withoutComments(html: string): string {
  return html.replace(
    /<!--(?:-?>|[\s\S]*?(?:-->|$))|<[a-z](?:"[^"]*"|'[^']*'|[^"'>])*>/gi,
    (match) => (match.startsWith('<!--') ? '' : match)
  );
}

/** Like `markedWithoutHtml`, for text by authors who aren't trusted. Nothing typed can become a tag or attribute. */
const markedPlainHtml = new Marked(markedOptions, {
  renderer: {
    html({ text, block }: Tokens.HTML | Tokens.Tag): string {
      const shown = escapeHtml(withoutComments(text));
      if (!block) return shown;
      return shown.trim() ? `<p>${shown.trim().replace(/\n/g, '<br>')}</p>\n` : '';
    },
    // `false` leaves the link to Marked
    link({ href, tokens }: Tokens.Link): string | false {
      return /^(?:https?:\/\/|mailto:)/i.test(href) ? false : this.parser.parseInline(tokens);
    },
    // Marked doesn't escape the alt text, so a quote in it could add attributes
    image(token: Tokens.Image): string {
      const typed = this.parser.parseInline(token.tokens, this.parser.textRenderer);
      const text = this.text({ type: 'text', raw: typed, text: withoutComments(typed) });
      return Renderer.prototype.image.call(this, {
        ...token,
        tokens: [{ type: 'text', raw: text, text }]
      });
    }
  },
  tokenizer: {
    // Marked doesn't escape text after an inline <pre>, <code>, <kbd> or <script>
    inlineText(src: string): Tokens.Text | undefined {
      const text = this.rules.inline.text.exec(src)?.[0];
      return text ? { type: 'text', raw: text, text, escaped: false } : undefined;
    }
  }
});

/**
 * Moves punctuation into the unbreakable box at either end of inline math. Browsers can otherwise
 * put a lone period on the next line, whatever `white-space` says. Returns nothing if it can't.
 */
function joinPunctuation(math: string, before: string, after: string): string {
  const box = '<span class="base">';
  const end = '</span></span></span></span>'; // the box, and KaTeX's and our own wrappers
  if (!math.startsWith('<span class="qst-math-inline">') || !math.includes(box) || !math.endsWith(end)) {
    return '';
  }
  const wrap = (text: string) => (text ? `<span class="qst-math-punct">${text}</span>` : '');
  return (
    math.slice(0, -end.length).replace(box, () => box + wrap(before)) + wrap(after) + end
  );
}

let plainHtml = false;

/**
 * Makes everything in this file that renders Markdown show HTML as it was typed, hide comments, and
 * link only to web and email addresses. Off by default. Set it before the first render, because
 * components keep the HTML they have already rendered.
 */
export function setPlainHtml(on: boolean): void {
  plainHtml = on;
}

/** Renders a reader's own Markdown. HTML stays as text, so `#include <stdio.h>` doesn't lose its end. */
export function renderNote(source: string): string {
  return renderMarkdownWithLatex(source, false, markedWithoutHtml);
}

/**
 * Renders Markdown and LaTeX ($...$, $$...$$, \(...\), \[...\]) into safe HTML
 * while protecting fenced and inline code spans from LaTeX delimiter collisions.
 */
export function renderMarkdownWithLatex(
  source: string,
  inlineOnly = false,
  parser: Pick<Marked, 'parse' | 'parseInline'> = marked
): string {
  if (!source || !source.trim()) {
    return '';
  }

  if (plainHtml) parser = markedPlainHtml;

  const codePlaceholders: string[] = [];
  const mathPlaceholders: string[] = [];

  // 1. Protect fenced code blocks (```...``` or ~~~...~~~) and inline code (`...`) first. With plain
  // HTML, protect comments too, so that a dollar sign in one can't start math that hides its end.
  const protectedText = plainHtml
    ? /```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`|<!--[\s\S]*?-->/g
    : /```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`/g;
  let text = source.replace(protectedText, (match) => {
    const idx = codePlaceholders.length;
    codePlaceholders.push(match);
    return `@@QST_CODE_${idx}@@`;
  });

  // 2. Extract and render display math: $$...$$ and \[...\]
  text = text.replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g, (_, d1, d2) => {
    const expr = (d1 ?? d2 ?? '').trim();
    const idx = mathPlaceholders.length;
    try {
      const html = katex.renderToString(expr, {
        displayMode: true,
        throwOnError: false,
        output: 'html'
      });
      mathPlaceholders.push(`<div class="qst-math-block">${html}</div>`);
    } catch {
      mathPlaceholders.push(`<code>$$${escapeHtml(expr)}$$</code>`);
    }
    return `@@QST_MATH_${idx}@@`;
  });

  // 3. Extract and render inline math: $...$ and \(...\)
  // Dollar signs only count when they hug the math and no digit follows, so that prices such as
  // "$30 a month until you have $200" stay text.
  text = text.replace(/\\\(([\s\S]+?)\\\)|(?<!\$)\$(?![\s$])([^$\n]+?)(?<!\s)\$(?![$\d])/g, (_, p1, p2) => {
    const expr = (p1 ?? p2 ?? '').trim();
    if (!expr) return _;
    const idx = mathPlaceholders.length;
    try {
      const html = katex.renderToString(expr, {
        displayMode: false,
        throwOnError: false,
        output: 'html'
      });
      mathPlaceholders.push(`<span class="qst-math-inline">${html}</span>`);
    } catch {
      mathPlaceholders.push(`<code>$${escapeHtml(expr)}$</code>`);
    }
    return `@@QST_MATH_${idx}@@`;
  });

  // 4. Restore code spans before Markdown parsing so Marked formats them as <pre><code> / <code>
  text = text.replace(/@@QST_CODE_(\d+)@@/g, (_, idxStr) => {
    return codePlaceholders[Number(idxStr)] ?? '';
  });

  // 5. Parse Markdown with Marked
  let rendered = inlineOnly
    ? (parser.parseInline(text) as string)
    : (parser.parse(text) as string);

  // 6. Restore inline math together with the punctuation that touches it
  rendered = rendered.replace(
    /((?<![^\s>])[(\[]+)?@@QST_MATH_(\d+)@@([.,;:!?)\]’”]+(?!\w))?/g,
    (match, before = '', idxStr: string, after = '') =>
      joinPunctuation(mathPlaceholders[Number(idxStr)] ?? '', before, after) || match
  );

  // 7. Restore rendered KaTeX HTML
  rendered = rendered.replace(/@@QST_MATH_(\d+)@@/g, (_, idxStr) => {
    return mathPlaceholders[Number(idxStr)] ?? '';
  });

  return rendered;
}

/**
 * Passes every `<img src>` in rendered HTML through `resolve`. Working on the output covers
 * Markdown and raw HTML images alike, and leaves code samples alone because theirs is escaped.
 */
export function rewriteImageSources(html: string, resolve: (src: string) => string): string {
  return html.replace(
    /(<img\b(?:[^>"']|"[^"]*"|'[^']*')*?\ssrc\s*=\s*)("[^"]*"|'[^']*')/gi,
    (_, before: string, quoted: string) => {
      const src = quoted
        .slice(1, -1)
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, '&');
      return `${before}"${escapeHtml(resolve(src))}"`;
    }
  );
}

/**
 * Wraps each code block in rendered HTML with a copy button. `MarkdownView` handles the clicks.
 * Mermaid blocks don't match because their fallback `<pre>` has a class.
 */
export function addCopyButtons(html: string): string {
  return html.replace(
    /<pre><code(?: class="[^"]*")?>[\s\S]*?<\/code><\/pre>/g,
    (block) =>
      `<div class="qst-code-block">${block}` +
      '<button type="button" class="qst-code-copy" aria-label="Copy code">Copy</button>' +
      '<span class="sr-only select-none" role="status"></span></div>'
  );
}

/**
 * Splits a Markdown guide body into logical source-line-mapped blocks
 * (headings, fenced code blocks, math blocks, lists, tables, paragraphs)
 * so each rendered block preserves its exact 1-based [startLine, endLine] range.
 */
export function parseMarkdownBlocksWithLines(body: string): RenderedGuideBlock[] {
  if (!body) return [];
  const normalized = body.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const blocks: RenderedGuideBlock[] = [];

  let i = 0;
  while (i < lines.length) {
    // Skip blank lines between blocks
    if (lines[i].trim() === '') {
      i++;
      continue;
    }

    // Skip segment marker comments, which render nothing
    if (isSegmentMarkerLine(lines[i])) {
      i++;
      continue;
    }

    const startLine = i + 1;
    const trimmed = lines[i].trim();

    // Case 1: Fenced code block (``` or ~~~)
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      const fence = trimmed.slice(0, 3);
      const buf = [lines[i]];
      i++;
      while (i < lines.length) {
        buf.push(lines[i]);
        if (lines[i].trim().startsWith(fence)) {
          i++;
          break;
        }
        i++;
      }
      const rawText = buf.join('\n');
      blocks.push({
        startLine,
        endLine: i,
        rawText,
        html: renderMarkdownWithLatex(rawText, false)
      });
      continue;
    }

    // Case 2: Multi-line display math block ($$ or \[)
    if (
      (trimmed.startsWith('$$') && (trimmed === '$$' || !trimmed.endsWith('$$'))) ||
      (trimmed.startsWith('\\[') && !trimmed.endsWith('\\]'))
    ) {
      const closeToken = trimmed.startsWith('$$') ? '$$' : '\\]';
      const buf = [lines[i]];
      i++;
      while (i < lines.length) {
        buf.push(lines[i]);
        if (lines[i].trim().endsWith(closeToken)) {
          i++;
          break;
        }
        i++;
      }
      const rawText = buf.join('\n');
      blocks.push({
        startLine,
        endLine: i,
        rawText,
        html: renderMarkdownWithLatex(rawText, false)
      });
      continue;
    }

    // Case 3: Single-line ATX Heading (# ... )
    if (/^#{1,6}\s+/.test(trimmed)) {
      const rawText = lines[i];
      i++;
      blocks.push({
        startLine,
        endLine: startLine,
        rawText,
        html: renderMarkdownWithLatex(rawText, false)
      });
      continue;
    }

    // Case 4: Contiguous paragraph, list, blockquote, or table until next blank line or fence/heading
    const buf: string[] = [];
    while (i < lines.length && lines[i].trim() !== '') {
      const t = lines[i].trim();
      if (buf.length > 0 && (t.startsWith('```') || t.startsWith('~~~') || /^#{1,6}\s+/.test(t))) {
        break;
      }
      // An indented marker may sit inside a list item, so only an unindented one ends the block
      if (buf.length > 0 && lines[i].startsWith('<!--') && isSegmentMarkerLine(lines[i])) {
        break;
      }
      buf.push(lines[i]);
      i++;
    }
    const rawText = buf.join('\n');
    blocks.push({
      startLine,
      endLine: i,
      rawText,
      html: renderMarkdownWithLatex(rawText, false)
    });
  }

  return blocks;
}

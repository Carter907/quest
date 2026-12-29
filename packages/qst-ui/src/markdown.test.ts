import { describe, expect, it } from 'vitest';
import {
  addCopyButtons,
  parseMarkdownBlocksWithLines,
  renderMarkdownWithLatex,
  rewriteImageSources,
  renderNote
} from './markdown';

describe('renderMarkdownWithLatex', () => {
  it('highlights fenced code blocks with a recognized language', () => {
    const md = '```python\ndef add(a, b):\n    return a + b\n```';
    const html = renderMarkdownWithLatex(md);

    expect(html).toContain('<code class="hljs language-python">');
    expect(html).toContain('hljs-keyword');
    expect(html).toContain('hljs-title');
  });

  it('keeps untagged and unrecognized fenced code blocks as plain monospace', () => {
    const untagged = renderMarkdownWithLatex('```\nplain <text> & $not_math$\n```');
    expect(untagged).toContain('<pre><code>plain &lt;text&gt; &amp; $not_math$');
    expect(untagged).not.toContain('class="hljs');
    expect(untagged).not.toContain('qst-math-inline');

    const unknown = renderMarkdownWithLatex('```notarealLang123\nfoo bar\n```');
    expect(unknown).toContain('<pre><code>foo bar');
    expect(unknown).not.toContain('class="hljs');
  });

  it('emits a mermaid placeholder block with encoded diagram source', () => {
    const diagram = 'flowchart LR\n  A["Start ($x$)"] --> B[End]';
    const html = renderMarkdownWithLatex(`\`\`\`mermaid\n${diagram}\n\`\`\``);

    expect(html).toContain('class="qst-mermaid-block"');
    expect(html).toContain(`data-mermaid-source="${encodeURIComponent(diagram)}"`);
    expect(html).not.toContain('qst-math-inline');
  });

  it('protects tilde-fenced code blocks from LaTeX delimiter collisions', () => {
    const html = renderMarkdownWithLatex('~~~bash\necho $HOME and $USER\n~~~');
    expect(html).toContain('<code class="hljs language-bash">');
    expect(html).not.toContain('qst-math-inline');
  });

  it('keeps dollar amounts as text', () => {
    for (const prose of [
      'Save $30 a month, and stop once you have $200.',
      'What happens if you start with $0 and save $0 each week?',
      'It costs $5-$10, or $3 ($4 with tax).'
    ]) {
      expect(renderMarkdownWithLatex(prose, true)).toBe(prose);
    }
  });

  it('renders inline math next to punctuation and dollar amounts', () => {
    const html = renderMarkdownWithLatex('For $5, buy $x$ pens ($2x + 1$, or $10^{12}$).', true);
    expect(html.match(/qst-math-inline/g)).toHaveLength(3);
    expect(html).toContain('For $5, buy <span');
  });

  it('renders mixed prose and syntax-highlighted fenced code blocks for choice content', () => {
    const choice = 'Use a slice literal:\n\n```go\nnums := []int{1, 2, 3}\n```';
    const html = renderMarkdownWithLatex(choice, false);

    expect(html).toContain('<p>Use a slice literal:</p>');
    expect(html).toContain('<pre><code class="hljs language-go">');
    expect(html).toContain('hljs-type');
  });
});

describe('parseMarkdownBlocksWithLines', () => {
  it('preserves exact line ranges for mermaid and highlighted code blocks', () => {
    const body = [
      '# Architecture',
      '',
      '```mermaid',
      'graph TD',
      '  A --> B',
      '```',
      '',
      '```go',
      'package main',
      '```'
    ].join('\n');

    const blocks = parseMarkdownBlocksWithLines(body);
    expect(blocks).toHaveLength(3);

    expect(blocks[0].startLine).toBe(1);
    expect(blocks[0].endLine).toBe(1);

    expect(blocks[1].startLine).toBe(3);
    expect(blocks[1].endLine).toBe(6);
    expect(blocks[1].html).toContain('class="qst-mermaid-block"');

    expect(blocks[2].startLine).toBe(8);
    expect(blocks[2].endLine).toBe(10);
    expect(blocks[2].html).toContain('class="hljs language-go"');
  });

  it('omits segment marker comments without shifting line numbers', () => {
    const body = [
      '<!-- @tip -->',
      'First',
      '<!-- /@tip -->',
      'Second',
      '',
      '- item',
      '  <!-- @nested -->',
      '  continued',
      '',
      '```html',
      '<!-- @kept -->',
      '```'
    ].join('\n');
    const blocks = parseMarkdownBlocksWithLines(body);
    expect(blocks.map((b) => [b.startLine, b.endLine])).toEqual([
      [2, 2],
      [4, 4],
      [6, 8],
      [10, 12]
    ]);
    expect(blocks[3].html).toContain('@kept');
  });
});

describe('rewriteImageSources', () => {
  const rewrite = (md: string) =>
    rewriteImageSources(renderMarkdownWithLatex(md), (src) => `/x/${src}`);

  it('rewrites Markdown and raw HTML images', () => {
    expect(rewrite('![a > b](images/a.svg "t")')).toContain('<img src="/x/images/a.svg"');
    expect(rewrite("<img alt=\"src='no' >\" width=9 src='b.png'>")).toContain(
      `<img alt="src='no' >" width=9 src="/x/b.png">`
    );
    expect(rewrite('![one](a.png) ![two](b.png)').match(/\/x\//g)).toHaveLength(2);
  });

  it('passes the unescaped source and escapes the result', () => {
    const seen: string[] = [];
    const html = rewriteImageSources('<img src="a.png?x=1&amp;y=2">', (src) => {
      seen.push(src);
      return '"><b>';
    });
    expect(seen).toEqual(['a.png?x=1&y=2']);
    expect(html).toBe('<img src="&quot;&gt;&lt;b&gt;">');
  });

  it('leaves code samples and data-src alone', () => {
    for (const md of ['`<img src="a.png">`', '```html\n<img src="a.png">\n```', '<img data-src="a.png">']) {
      expect(rewrite(md)).not.toContain('/x/');
    }
  });
});

describe('addCopyButtons', () => {
  const render = (md: string) => addCopyButtons(renderMarkdownWithLatex(md));
  const buttonCount = (html: string) => html.match(/class="qst-code-copy"/g)?.length ?? 0;

  it('adds one button to each code block, whatever its language', () => {
    for (const md of [
      '```c\nint x;\n```',
      '```text\nout\n```',
      '```\nplain\n```',
      '~~~bash\nls\n~~~',
      '    indented',
      '- item\n\n  ```c\n  int x;\n  ```'
    ]) {
      expect(buttonCount(render(md)), md).toBe(1);
    }
    expect(buttonCount(render('```c\nint a;\n```\n\n```c\nint b;\n```'))).toBe(2);
  });

  it('leaves the code itself unchanged', () => {
    for (const md of [
      "```c\nif (a < b && c) {\n\tputs(\"$1 $& </code></pre>\");\n}\n```",
      '```\n$ ./a.out\n\n  <pre><code>x</code></pre>\n```'
    ]) {
      const html = renderMarkdownWithLatex(md);
      const withButton = addCopyButtons(html);
      expect(buttonCount(withButton)).toBe(1);
      expect(withButton).toContain(html.trim());
    }
  });

  it('skips inline code and Mermaid diagrams', () => {
    for (const md of ['Use `x` here.', '```mermaid\ngraph TD\n  A --> B\n```']) {
      expect(render(md)).toBe(renderMarkdownWithLatex(md));
    }
  });
});

describe('renderNote', () => {
  it('shows HTML as text and still renders Markdown, code and math', () => {
    const html = renderNote('Needs #include <stdio.h> and **care**: `a<b>` $x^2$');
    expect(html).toContain('#include &lt;stdio.h&gt;');
    expect(html).toContain('<strong>care</strong>');
    expect(html).toContain('<code>a&lt;b&gt;</code>');
    expect(html).toContain('katex');
    expect(renderNote('<img src=x onerror=alert(1)>')).not.toContain('<img');
  });
});

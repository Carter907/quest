import katex from 'katex';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addCopyButtons,
  parseMarkdownBlocksWithLines,
  renderMarkdownWithLatex,
  rewriteImageSources,
  renderNote,
  setPlainHtml
} from './markdown';

describe('renderMarkdownWithLatex', () => {
  it('highlights fenced code blocks with a recognized language', () => {
    const md = '```python\ndef add(a, b):\n    return a + b\n```';
    const html = renderMarkdownWithLatex(md);

    expect(html).toContain('<code class="hljs language-python">');
    expect(html).toContain('hljs-keyword');
    expect(html).toContain('hljs-title');
  });

  it('keeps punctuation on the same line as inline math', () => {
    const html = renderMarkdownWithLatex('So ($x$), then $y$. Next $z$ alone.\n\n$$w$$.');
    const text = html.replace(/<[^>]+>/g, '');
    expect(text).toContain('So (x), then y. Next z alone.');
    expect([...html.matchAll(/qst-math-punct">([^<]+)/g)].map((m) => m[1])).toEqual(['(', '),', '.']);
    // The period belongs to the last box of the math, which can't break
    expect(html).toMatch(/<span class="qst-math-punct">\.<\/span><\/span><\/span><\/span><\/span> Next/);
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

describe('math that fails to render', () => {
  const html = '<img src=x onerror="alert(1)">';

  afterEach(() => {
    setPlainHtml(false);
    vi.restoreAllMocks();
  });

  it.each([false, true])('escapes HTML inside it when plain HTML is %s', (on) => {
    setPlainHtml(on);
    // KaTeX shows its own error for bad syntax, and throws for anything else, such as deep nesting
    expect(renderMarkdownWithLatex(`$\\frac{${html}$`, true)).not.toContain('<img');

    vi.spyOn(katex, 'renderToString').mockImplementation(() => {
      throw new RangeError('Maximum call stack size exceeded');
    });
    const escaped = '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;';
    expect(renderMarkdownWithLatex(`$${html}$`, true)).toBe(`<code>$${escaped}$</code>`);
    expect(renderMarkdownWithLatex(`$$${html}$$`, true)).toBe(`<code>$$${escaped}$$</code>`);
  });
});

describe('plain HTML off', () => {
  const samples: [source: string, html: string][] = [
    ['a <b>c</b> <!-- d -->', '<p>a <b>c</b> <!-- d --></p>\n'],
    ['<div>\na\n</div>', '<div>\na\n</div>'],
    ['<!-- a --> <b>c</b>', '<!-- a --> <b>c</b>'],
    ['[a](other.md) [b](#c)', '<p><a href="other.md">a</a> <a href="#c">b</a></p>\n'],
    ['[a][1]\n\n[1]: ftp://b.c', '<p><a href="ftp://b.c">a</a></p>\n'],
    ['![a](b.png "c")', '<p><img src="b.png" alt="a" title="c"></p>\n']
  ];

  it('is the default, and leaves HTML and links as they are', () => {
    for (const [source, html] of samples) expect(renderMarkdownWithLatex(source)).toBe(html);
  });

  it('comes back after turning it on and off', () => {
    setPlainHtml(true);
    setPlainHtml(false);
    for (const [source, html] of samples) expect(renderMarkdownWithLatex(source)).toBe(html);
  });
});

describe('plain HTML on', () => {
  beforeEach(() => setPlainHtml(true));
  afterEach(() => setPlainHtml(false));

  const inline = (md: string) => renderMarkdownWithLatex(md, true);

  it('shows inline HTML as typed', () => {
    expect(inline('a <b title="c">d</b> **e**')).toBe(
      'a &lt;b title=&quot;c&quot;&gt;d&lt;/b&gt; <strong>e</strong>'
    );
  });

  it('shows block HTML as typed, on its own lines', () => {
    expect(renderMarkdownWithLatex('<form action="/x">\n<input>\n</form>\n\nafter')).toBe(
      '<p>&lt;form action=&quot;/x&quot;&gt;<br>&lt;input&gt;<br>&lt;/form&gt;</p>\n<p>after</p>\n'
    );
  });

  it('escapes unfinished tags after a tag that holds raw text', () => {
    for (const tag of ['pre', 'code', 'kbd', 'script']) {
      expect(inline(`a <${tag}><img src=x onerror=alert(1) `)).not.toContain('<');
    }
  });

  it('covers guides and notes', () => {
    expect(parseMarkdownBlocksWithLines('# <i>a</i>\n\n<div>b</div>').map((b) => b.html)).toEqual([
      '<h1>&lt;i&gt;a&lt;/i&gt;</h1>\n',
      '<p>&lt;div&gt;b&lt;/div&gt;</p>\n'
    ]);
    expect(renderNote('<i>a</i> [b](javascript:c)')).toBe('<p>&lt;i&gt;a&lt;/i&gt; b</p>\n');
  });

  it('hides comments', () => {
    expect(inline('a<!-- b -->c')).toBe('ac');
    expect(renderMarkdownWithLatex('<!-- a\nb -->\n\nc')).toBe('<p>c</p>\n');
    expect(renderMarkdownWithLatex('<div><!-- a -->b</div>')).toBe(
      '<p>&lt;div&gt;b&lt;/div&gt;</p>\n'
    );
  });

  it('hides only the comment when a tag follows it', () => {
    const tag = '&lt;img src=x&gt;';
    expect(renderMarkdownWithLatex('<!-- a --><img src=x>')).toBe(`<p>${tag}</p>\n`);
    expect(renderMarkdownWithLatex('<!-- a -->\n<img src=x>')).toBe(`<p>${tag}</p>\n`);
    expect(renderMarkdownWithLatex('<!--> <img src=x> <!-- b -->')).toBe(`<p>${tag}</p>\n`);
    expect(inline('<!-- a --><img src=x>')).toBe(tag);
    // A dollar sign in each must not turn the end of the comment into math
    expect(renderMarkdownWithLatex('<!-- $5 --><b title="$">')).toBe(
      '<p>&lt;b title=&quot;$&quot;&gt;</p>\n'
    );
  });

  it('keeps comments in code and attributes', () => {
    expect(inline('`<!-- a -->`')).toBe('<code>&lt;!-- a --&gt;</code>');
    expect(renderMarkdownWithLatex('```\n<!-- a -->\n```')).toContain('&lt;!-- a --&gt;');
    expect(renderMarkdownWithLatex('<div title="<!--">a</div>')).toContain('&lt;!--&quot;&gt;a');
  });

  it('keeps web and email links', () => {
    expect(inline('[a](https://b.c "d")')).toBe('<a href="https://b.c" title="d">a</a>');
    expect(inline('[a](HTTP://b.c)')).toBe('<a href="HTTP://b.c">a</a>');
    expect(inline('[a](mailto:b@c.d)')).toBe('<a href="mailto:b@c.d">a</a>');
    expect(inline('https://b.c <e@f.g>')).toBe(
      '<a href="https://b.c">https://b.c</a> <a href="mailto:e@f.g">e@f.g</a>'
    );
  });

  it('shows only the text of other links', () => {
    for (const url of [
      'javascript:alert(1)',
      'JavaScript:alert(1)',
      'javascript&colon;alert(1)',
      '&#106;avascript:alert(1)',
      '<java\tscript:alert(1)>',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:x',
      'file:///etc/passwd',
      '//b.c',
      'other.md',
      '#a'
    ]) {
      expect(inline(`[**a**](${url})`), url).toBe('<strong>a</strong>');
    }
    expect(inline('<javascript:alert(1)>')).toBe('javascript:alert(1)');
  });

  it('checks reference links', () => {
    const render = (url: string) => renderMarkdownWithLatex(`[a][1] [1]\n\n[1]: ${url}`);
    expect(render('https://b.c')).toBe(
      '<p><a href="https://b.c">a</a> <a href="https://b.c">1</a></p>\n'
    );
    expect(render('javascript:alert(1)')).toBe('<p>a 1</p>\n');
    expect(render('data:text/html,b')).toBe('<p>a 1</p>\n');
  });

  it('keeps images, and escapes their text', () => {
    expect(inline('![a &amp; b](c.png "d")')).toBe('<img src="c.png" alt="a &amp; b" title="d">');
    expect(inline('![a" onerror="alert(1)](c.png)')).toBe(
      '<img src="c.png" alt="a&quot; onerror=&quot;alert(1)">'
    );
  });

  it('still renders math, code and task lists', () => {
    expect(inline('$x^2$')).toContain('class="katex"');
    expect(renderMarkdownWithLatex('```go\nvar x int\n```')).toContain('hljs-keyword');
    expect(renderMarkdownWithLatex('- [x] a <b>\n\n- [ ] c')).toMatch(
      /<input checked="" disabled="" type="checkbox">\s+a &lt;b&gt;/
    );
  });
});

import { useEffect, useRef } from 'react';
import { Compartment, EditorState } from '@codemirror/state';
import {
  drawSelection,
  dropCursor,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { bracketMatching, HighlightStyle, indentOnInput, syntaxHighlighting } from '@codemirror/language';
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search';
import { tags } from '@lezer/highlight';
import type { ThemeMode } from '../../stores/types';

export interface GuideEditorProps {
  value: string;
  onChange: (nextValue: string) => void;
  theme: ThemeMode;
  enableLineAnchor?: boolean;
  activeStartLine?: number | null;
  activeEndLine?: number | null;
  onLineRangeSelect?: (startLine: number, endLine: number) => void;
  onSaveShortcut?: () => void;
  scrollToLine?: number | null;
}

function buildEditorTheme(mode: ThemeMode) {
  const isDark = mode === 'dark';
  return EditorView.theme(
    {
      '&': {
        height: '100%',
        backgroundColor: 'var(--color-primary)',
        color: 'var(--color-main)',
        fontSize: '13px',
        fontFamily: 'var(--font-mono)'
      },
      '.cm-scroller': {
        overflow: 'auto',
        lineHeight: '1.65',
        padding: '12px 0'
      },
      '.cm-content': {
        caretColor: 'var(--color-accent)',
        padding: '0 16px 40px 8px'
      },
      '.cm-cursor, .cm-dropCursor': {
        borderLeftColor: 'var(--color-accent)',
        borderLeftWidth: '2px'
      },
      '&.cm-focused': {
        outline: 'none'
      },
      '.cm-gutters': {
        backgroundColor: 'var(--color-primary)',
        color: 'var(--color-dim)',
        borderRight: '1px solid var(--color-border-subtle)',
        paddingLeft: '6px',
        paddingRight: '4px',
        userSelect: 'none'
      },
      '.cm-lineNumbers .cm-gutterElement': {
        minWidth: '34px',
        padding: '0 6px 0 2px',
        fontSize: '11px',
        cursor: 'pointer'
      },
      '.cm-activeLine': {
        backgroundColor: 'var(--editor-active-line)'
      },
      '.cm-activeLineGutter': {
        backgroundColor: 'transparent',
        color: 'var(--color-main)',
        fontWeight: '600'
      },
      '.cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection': {
        backgroundColor: 'var(--color-selection)'
      },
      '.cm-selectionMatch': {
        backgroundColor: 'var(--editor-selection-match)'
      },
      '.cm-panels': {
        backgroundColor: 'var(--color-surface)',
        color: 'var(--color-main)',
        borderColor: 'var(--color-border)'
      },
      '.cm-panels.cm-panels-top': {
        borderBottom: '1px solid var(--color-border)'
      },
      '.cm-panels.cm-panels-bottom': {
        borderTop: '1px solid var(--color-border)'
      },
      '.cm-search': {
        fontSize: '12px',
        padding: '6px 10px'
      },
      '.cm-search input': {
        backgroundColor: 'var(--color-tint)',
        color: 'var(--color-main)',
        border: 'none',
        borderBottom: '1px solid var(--color-border-focus)',
        borderRadius: '0',
        fontSize: '11.5px',
        padding: '2px 6px'
      },
      '.cm-search button': {
        backgroundColor: 'transparent',
        color: 'var(--color-muted)',
        border: 'none',
        borderBottom: '1px solid var(--color-border-focus)',
        borderRadius: '0',
        fontSize: '11.5px',
        padding: '2px 7px'
      },
      '.cm-search button:hover': {
        color: 'var(--color-main)',
        borderBottomColor: 'var(--color-main)'
      }
    },
    { dark: isDark }
  );
}

function buildHighlightStyle(mode: ThemeMode) {
  const isDark = mode === 'dark';
  return HighlightStyle.define([
    {
      tag: tags.heading,
      color: isDark ? 'var(--color-accent-hover)' : 'var(--color-accent)',
      fontWeight: '700'
    },
    {
      tag: [tags.strong],
      fontWeight: '700',
      color: 'var(--color-main)'
    },
    {
      tag: [tags.emphasis],
      fontStyle: 'italic'
    },
    {
      tag: [tags.monospace, tags.processingInstruction],
      color: 'var(--hljs-entity)'
    },
    {
      tag: [tags.link, tags.url],
      color: 'var(--color-accent)',
      textDecoration: 'underline'
    },
    {
      tag: [tags.quote, tags.meta, tags.comment],
      color: 'var(--color-dim)'
    },
    {
      tag: [tags.keyword, tags.atom, tags.bool],
      color: 'var(--hljs-keyword)'
    },
    {
      tag: [tags.string, tags.number],
      color: 'var(--hljs-variable)'
    }
  ]);
}

export default function GuideEditor({
  value,
  onChange,
  theme,
  enableLineAnchor = true,
  activeStartLine = null,
  activeEndLine = null,
  onLineRangeSelect,
  onSaveShortcut,
  scrollToLine = null
}: GuideEditorProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const themeCompartmentRef = useRef(new Compartment());

  const callbacksRef = useRef({
    onChange,
    onLineRangeSelect,
    onSaveShortcut,
    enableLineAnchor,
    activeStartLine,
    activeEndLine
  });
  callbacksRef.current = {
    onChange,
    onLineRangeSelect,
    onSaveShortcut,
    enableLineAnchor,
    activeStartLine,
    activeEndLine
  };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const themeComp = themeCompartmentRef.current;

    const gutterClickExt = lineNumbers({
      domEventHandlers: {
        mousedown(view, line, event) {
          const cb = callbacksRef.current;
          if (!cb.enableLineAnchor || !cb.onLineRangeSelect) return false;
          const clickedLine = view.state.doc.lineAt(line.from).number;
          const mouseEv = event as MouseEvent;
          if (mouseEv.shiftKey && cb.activeStartLine !== null) {
            const curEnd = cb.activeEndLine ?? cb.activeStartLine;
            cb.onLineRangeSelect(
              Math.min(cb.activeStartLine, clickedLine),
              Math.max(curEnd, clickedLine)
            );
          } else {
            cb.onLineRangeSelect(clickedLine, clickedLine);
          }
          return false;
        }
      }
    });

    const state = EditorState.create({
      doc: value,
      extensions: [
        gutterClickExt,
        highlightSpecialChars(),
        history(),
        drawSelection(),
        dropCursor(),
        indentOnInput(),
        bracketMatching(),
        highlightActiveLine(),
        highlightActiveLineGutter(),
        highlightSelectionMatches(),
        search({ top: true }),
        markdown(),
        EditorView.lineWrapping,
        themeComp.of([buildEditorTheme(theme), syntaxHighlighting(buildHighlightStyle(theme))]),
        keymap.of([
          {
            key: 'Mod-s',
            run: () => {
              callbacksRef.current.onSaveShortcut?.();
              return true;
            }
          },
          indentWithTab,
          ...searchKeymap,
          ...defaultKeymap,
          ...historyKeymap
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            callbacksRef.current.onChange(update.state.doc.toString());
          }
          if (update.selectionSet && callbacksRef.current.enableLineAnchor && callbacksRef.current.onLineRangeSelect) {
            const main = update.state.selection.main;
            if (!main.empty) {
              const fromLine = update.state.doc.lineAt(main.from).number;
              const toPos = main.to > main.from ? main.to - 1 : main.to;
              const toLine = update.state.doc.lineAt(toPos).number;
              callbacksRef.current.onLineRangeSelect(fromLine, Math.max(fromLine, toLine));
            }
          }
        })
      ]
    });

    const view = new EditorView({
      state,
      parent: host
    });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  // Reconfigure theme dynamically without recreating EditorView
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: themeCompartmentRef.current.reconfigure([
        buildEditorTheme(theme),
        syntaxHighlighting(buildHighlightStyle(theme))
      ])
    });
  }, [theme]);

  // Sync external document updates (guide switch, raw toggle, reload from disk)
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (value !== current) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value }
      });
    }
  }, [value]);

  // Scroll to a target 1-based line when requested
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !scrollToLine || scrollToLine < 1) return;
    const clamped = Math.min(scrollToLine, view.state.doc.lines);
    const lineInfo = view.state.doc.line(clamped);
    view.dispatch({
      selection: { anchor: lineInfo.from },
      effects: EditorView.scrollIntoView(lineInfo.from, { y: 'center' })
    });
  }, [scrollToLine]);

  return <div ref={hostRef} className="h-full w-full overflow-hidden min-h-0 min-w-0 select-text" />;
}

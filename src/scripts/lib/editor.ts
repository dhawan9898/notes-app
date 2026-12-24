// The code editor used by problems and the playground: CodeMirror 6 with line numbers, C highlighting, 4-space auto-indent,
// bracket pairing, block indent with Tab (Escape then Tab leaves the editor), undo/redo, and an optional on-screen symbol row.
// Colors come from the tokens in tokens.css and the tk-* syntax classes in base.css, so light and dark need no JS.
import { Annotation, EditorSelection, EditorState, Prec, StateEffect, StateField, type Extension, type TransactionSpec } from '@codemirror/state';
import { Decoration, EditorView, keymap, lineNumbers, type DecorationSet } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentLess, indentMore, isolateHistory } from '@codemirror/commands';
import { HighlightStyle, indentOnInput, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { closeBrackets, closeBracketsKeymap, insertBracket } from '@codemirror/autocomplete';
import { cpp } from '@codemirror/lang-cpp';
import { tags as t } from '@lezer/highlight';

export type MarkKind = 'bad' | 'ok';
export interface Editor {
  get(): string;
  /** Replaces the text. The first call is not undoable; later calls are one undo step. Never calls `onInput`. */
  set(text: string): void;
  focus(): void;
  insert(text: string, back?: number): void;
  /** Highlights one line (1-based) and scrolls it into view until the next edit; `null` removes it. */
  markLine(line: number | null, kind?: MarkKind): void;
  /** Focuses the editor with the caret on a line and column (both 1-based, clamped to the text). */
  goTo(line: number, column?: number): void;
}
export interface Options { symbols?: ParentNode | null; onInput?: () => void; onRun?: () => void; onSubmit?: () => void; onSave?: () => void }

const INDENT = '    ';
const PAIRS = new Map([['(', ')'], ['[', ']'], ['{', '}']]);
const fromCode = Annotation.define<boolean>();          // set() by the page, not typed by the reader

const setMark = StateEffect.define<{ pos: number; kind: MarkKind } | null>();
const markField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, tr) {
    if (tr.docChanged) marks = Decoration.none;
    for (const e of tr.effects) if (e.is(setMark)) marks = e.value ? Decoration.set([Decoration.line({ class: `ed-mark-${e.value.kind}` }).range(e.value.pos)]) : Decoration.none;
    return marks;
  },
  provide: (f) => EditorView.decorations.from(f),
});

const highlight = HighlightStyle.define([
  { tag: [t.controlKeyword, t.definitionKeyword, t.modifier, t.operatorKeyword, t.keyword], class: 'tk-k' },
  { tag: [t.typeName, t.standard(t.typeName), t.null, t.bool], class: 'tk-t' },
  { tag: [t.string, t.special(t.string), t.character, t.escape], class: 'tk-s' },
  { tag: [t.lineComment, t.blockComment], class: 'tk-c' },
  { tag: t.processingInstruction, class: 'tk-p' },
  { tag: t.number, class: 'tk-n' },
  { tag: [t.function(t.variableName), t.function(t.definition(t.variableName)), t.function(t.propertyName)], class: 'tk-f' },
]);

const theme = EditorView.theme({
  '&': { flex: '1', minWidth: '0', minHeight: '0', color: 'var(--text)', backgroundColor: 'var(--code-bg)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.6', overscrollBehavior: 'contain' },
  '.cm-content': { padding: '12px 0 40px', caretColor: 'var(--text)', fontVariantLigatures: 'none' },
  '.cm-line': { padding: '0 14px' },
  '.cm-content ::selection, .cm-content::selection': { backgroundColor: 'var(--accent-soft)' },
  '.cm-gutters': { background: 'linear-gradient(var(--code-bg), var(--code-bg)) var(--surface)', color: 'var(--muted)', borderRight: '1px solid var(--line)' },
  '.cm-lineNumbers .cm-gutterElement': { minWidth: '3.3em', padding: '0 0.7em 0 0.3em' },
  '.cm-line.ed-mark-bad': { backgroundColor: 'var(--bad-soft)' },
  '.cm-line.ed-mark-ok': { backgroundColor: 'var(--ok-soft)' },
});

/** Tab: indents the selected lines when the selection spans lines, else types four spaces. */
function tab(view: EditorView): boolean {
  const { state } = view, range = state.selection.main;
  if (state.doc.lineAt(range.from).number !== state.doc.lineAt(range.to).number) return indentMore(view);
  view.dispatch(state.replaceSelection(INDENT), { scrollIntoView: true, userEvent: 'input.type' });
  return true;
}

export function createEditor(root: ParentNode, o: Options = {}): Editor {
  const host = root.querySelector<HTMLElement>('[data-ed]')!;
  const command = (run?: () => void) => () => { run?.(); return true; };
  const save = command(o.onSave);
  const extensions: Extension[] = [
    lineNumbers(), history(), markField, cpp(), syntaxHighlighting(highlight), theme,
    indentUnit.of(INDENT), EditorState.tabSize.of(4), indentOnInput(), closeBrackets(),
    Prec.high(keymap.of([
      ...['Mod', 'Ctrl', 'Meta'].flatMap((m) => [
        { key: `${m}-s`, run: save, preventDefault: true },
      ]),
      { key: 'Tab', run: tab, shift: indentLess },
    ])),
    keymap.of([...closeBracketsKeymap, ...historyKeymap, ...defaultKeymap]),
    EditorView.contentAttributes.of({ 'data-ed-ta': '', 'aria-label': host.dataset.edLabel ?? 'C source code', spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off', autocomplete: 'off' }),
    EditorView.updateListener.of((u) => { if (u.transactions.some((tr) => tr.docChanged && !tr.annotation(fromCode))) o.onInput?.(); }),
  ];
  const view = new EditorView({ state: EditorState.create({ extensions }), parent: host });
  let loaded = false;

  // Ahead of the editor's own key handling: on Android it holds Enter back and replays it without its modifiers, and it
  // does not arm "Tab leaves" when Escape also collapses a selection.
  host.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') view.setTabFocusMode(2000);
    if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey)) return;
    e.preventDefault(); e.stopPropagation();
    (e.shiftKey ? o.onSubmit ?? o.onRun : o.onRun)?.();
  }, true);

  // the editor shrinks when the on-screen keyboard opens: keep the caret visible
  const reveal = () => { if (view.hasFocus) requestAnimationFrame(() => view.dispatch({ effects: EditorView.scrollIntoView(view.state.selection.main.head) })); };
  addEventListener('resize', reveal); window.visualViewport?.addEventListener('resize', reveal);

  const type = (spec: TransactionSpec) => view.dispatch(spec, { scrollIntoView: true, userEvent: 'input.type' });
  const insert = (text: string, back = 0) => {
    type(view.state.changeByRange((r) => ({ changes: { from: r.from, to: r.to, insert: text }, range: EditorSelection.cursor(r.from + text.length - back) })));
  };
  /** A key of the symbol row. Brackets come in pairs, and closing one types over the bracket that was put in for you. */
  const symbol = (s: string) => {
    if (s === 'Tab') { tab(view); return; }
    const paired = s === '"' ? null : insertBracket(view.state, s);
    if (paired) view.dispatch(paired);
    else if (PAIRS.has(s)) insert(s + PAIRS.get(s), 1);
    else insert(s);
  };
  // pointerdown keeps the on-screen keyboard open and the caret where it is
  o.symbols?.querySelectorAll<HTMLElement>('[data-sym]').forEach((b) => {
    b.addEventListener('pointerdown', (e) => e.preventDefault());
    b.addEventListener('click', () => { view.focus(); symbol(b.dataset.sym!); });
  });

  const lineAt = (n: number) => view.state.doc.line(Math.min(Math.max(1, n), view.state.doc.lines));
  return {
    get: () => view.state.doc.toString(),
    set(text) {
      const doc = text.replace(/\r\n?/g, '\n').replace(/\n*$/, '\n');
      if (!loaded) { loaded = true; view.setState(EditorState.create({ doc, extensions })); return; }
      if (doc === view.state.doc.toString()) return;
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: doc }, selection: { anchor: 0 }, annotations: [fromCode.of(true), isolateHistory.of('full')], scrollIntoView: true });
    },
    focus: () => view.focus(),
    insert,
    markLine(n, kind = 'bad') {
      if (n === null) { view.dispatch({ effects: setMark.of(null) }); return; }
      const pos = lineAt(n).from;
      view.dispatch({ effects: [setMark.of({ pos, kind }), EditorView.scrollIntoView(pos, { y: 'center' })] });
    },
    goTo(n, column = 1) {
      const line = lineAt(n), pos = Math.min(line.to, line.from + Math.max(0, column - 1));
      view.focus();
      view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'center' }) });
    },
  };
}

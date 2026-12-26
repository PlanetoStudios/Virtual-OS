import { basicSetup, EditorView } from 'codemirror';
import { Compartment, EditorState } from '@codemirror/state';
import { keymap } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { javascript } from '@codemirror/lang-javascript';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import { json } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { python } from '@codemirror/lang-python';
import { oneDark } from '@codemirror/theme-one-dark';

const LANG = { html, htm: html, css, js: javascript, mjs: javascript, ts: () => javascript({ typescript: true }), json, md: markdown, py: python };
export function createEditor(parent, { dark, onChange }) {
  const lang = new Compartment(), theme = new Compartment();
  let quiet = false;
  const extensions = [basicSetup, keymap.of([indentWithTab]), lang.of(html()), theme.of(dark ? oneDark : []), EditorView.updateListener.of((u) => { if (u.docChanged && !quiet) onChange(); })];
  const view = new EditorView({ parent, state: EditorState.create({ doc: '', extensions }) });
  return {
    get: () => view.state.doc.toString(),
    set(text) { quiet = true; view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } }); quiet = false; },
    language(name) { const l = LANG[name.split('.').pop().toLowerCase()]; view.dispatch({ effects: lang.reconfigure(l ? l() : []) }); },
    theme(d) { view.dispatch({ effects: theme.reconfigure(d ? oneDark : []) }); },
    destroy: () => view.destroy(),
  };
}

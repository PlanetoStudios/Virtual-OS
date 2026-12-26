import { h } from '../util.js';

/** Analisador próprio: precedência, parênteses, funções. Sem eval. */
export function evaluate(src) {
  const t = src.replace(/,/g, '.').match(/\d+\.?\d*(?:e[+-]?\d+)?|\.\d+|[a-zπ√]+|[-+×÷*/^%()!]/gi) ?? [];
  if (t.join('') !== src.replace(/,/g, '.').replace(/\s/g, '')) throw new Error('Expressão inválida');
  let i = 0;
  const FN = { sen: Math.sin, cos: Math.cos, tan: Math.tan, ln: Math.log, log: Math.log10, '√': Math.sqrt };
  const sum = () => { let v = mul(); while (t[i] === '+' || t[i] === '-') v = t[i++] === '+' ? v + mul() : v - mul(); return v; };
  const mul = () => {
    let v = unary();
    for (;;) {
      if ('×*'.includes(t[i] ?? '?')) { i++; v *= unary(); } else if ('÷/'.includes(t[i] ?? '?')) { i++; v /= unary(); }
      else if (t[i] && /^[\d.(a-zπ√]/i.test(t[i])) v *= unary(); else return v;
    }
  };
  const unary = () => (t[i] === '-' ? (i++, -unary()) : t[i] === '+' ? (i++, unary()) : pow());
  const pow = () => { const b = post(); return t[i] === '^' ? (i++, b ** unary()) : b; };
  const post = () => { let v = atom(); while (t[i] === '%' || t[i] === '!') v = t[i++] === '%' ? v / 100 : fact(v); return v; };
  const fact = (n) => { if (n < 0 || n % 1 || n > 170) throw new Error('Fatorial inválido'); let r = 1; for (let k = 2; k <= n; k++) r *= k; return r; };
  const atom = () => {
    const x = t[i++];
    if (x === '(') { const v = sum(); if (t[i++] !== ')') throw new Error('Falta fechar parêntese'); return v; }
    if (x === 'π') return Math.PI;
    if (x === 'e') return Math.E;
    if (Object.hasOwn(FN, x ?? '')) return FN[x](atom());
    if (!/^[\d.]/.test(x ?? '')) throw new Error('Expressão incompleta');
    return Number(x);
  };
  const v = sum();
  if (i < t.length) throw new Error('Expressão inválida');
  if (!Number.isFinite(v)) throw new Error('Resultado indefinido');
  return Number(v.toPrecision(14));
}
const KEYS = ['sen(', 'cos(', 'tan(', '√', 'ln(', 'log(', 'π', '^', 'C', '(', ')', '÷', '7', '8', '9', '×', '4', '5', '6', '-', '1', '2', '3', '+', '0', ',', '⌫', '='];

export default function calculator({ body, win, setState }) {
  let ex = win.state.ex ?? '', fresh = false;
  const small = h('span'), big = h('b');
  const paint = () => { big.textContent = ex || '0'; };
  const press = (k) => {
    if (k === '=') {
      if (!ex) return;
      try { const r = evaluate(ex); small.textContent = `${ex} =`; ex = String(r).replace('.', ','); fresh = true; } catch (e) { small.textContent = e.message; }
    } else if (k === 'C') { ex = ''; small.textContent = ''; } else if (k === '⌫') ex = fresh ? '' : ex.replace(/([a-z]+\(|.)$/, '');
    else { if (fresh && /^[\d,a-zπ√(]/.test(k)) ex = ''; if (ex.length < 200) ex += k; }
    if (k !== '=') fresh = false;
    paint();
    setState({ ex }).catch(() => {});
  };
  const root = h('div', { class: 'calc', tabindex: '0' }, h('output', { 'aria-live': 'polite' }, small, big), h('div', { class: 'keys' }, KEYS.map((k) => h('button', { type: 'button', class: k === '=' ? 'eq' : /^[\d,]$/.test(k) ? '' : 'op', onclick: () => press(k), 'aria-label': { '⌫': 'Apagar', C: 'Limpar' }[k] }, k.replace('(', k.length > 1 ? '' : '(')))));
  root.addEventListener('keydown', (e) => {
    const k = { '*': '×', '/': '÷', '.': ',', Enter: '=', Backspace: '⌫', Escape: 'C', Delete: 'C' }[e.key] ?? e.key;
    if (e.ctrlKey || e.metaKey || e.altKey || !(KEYS.includes(k) || '%!'.includes(k))) return;
    e.preventDefault();
    press(k);
  });
  body.append(root);
  paint();
  root.focus();
}

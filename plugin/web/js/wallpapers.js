// Paisagens originais em SVG, geradas a partir de uma semente fixa.
const stars = (n, seed, maxY) => {
  let s = seed, out = '';
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) out += `<circle cx="${(r() * 1600).toFixed(0)}" cy="${(r() * maxY).toFixed(0)}" r="${(0.5 + r() * 1.300).toFixed(1)}" fill="#fff" opacity="${(0.25 + r() * 0.65).toFixed(2)}"/>`;
  return out;
};
const wrap = (defs, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice"><defs>${defs}</defs>${body}</svg>`;
const lin = (id, ...st) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${st.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
const rad = (id, ...st) => `<radialGradient id="${id}">${st.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('')}</radialGradient>`;

export const WALLPAPERS = {
  horizonte: ['Horizonte', wrap(lin('a', [0, '#0a1517'], [0.6, '#143034'], [1, '#2d5552']) + lin('b', [0, '#d98a3a'], [0.06, '#7c4a2a'], [0.35, '#22292a'], [1, '#0d1719']) + rad('g', [0.9, '#f0b25a', 0], [0.955, '#f0b25a', 0.5], [1, '#f0b25a', 0]),
    `<rect width="1600" height="1000" fill="url(#a)"/>${stars(190, 77, 720)}<circle cx="980" cy="1880" r="1330" fill="url(#g)"/><circle cx="980" cy="1880" r="1250" fill="url(#b)"/><circle cx="1240" cy="230" r="46" fill="#c9d3c6"/><circle cx="1256" cy="222" r="46" fill="#0d1c1f" opacity=".72"/>`)],
  aneis: ['Anéis', wrap(lin('a', [0, '#171a26'], [1, '#33303b']) + lin('b', [0, '#e9c48b'], [0.35, '#d99c63'], [0.55, '#b8714b'], [1, '#6d3c37']),
    `<rect width="1600" height="1000" fill="url(#a)"/>${stars(150, 1234, 1000)}<g transform="rotate(-17 1060 470)"><path d="M560 470a500 118 0 0 1 1000 0" fill="none" stroke="#cdb48f" stroke-width="34" opacity=".75"/><path d="M618 470a442 92 0 0 1 884 0" fill="none" stroke="#8e7763" stroke-width="16" opacity=".8"/><circle cx="1060" cy="470" r="255" fill="url(#b)"/><path d="M560 470a500 118 0 0 0 1000 0" fill="none" stroke="#e6d0aa" stroke-width="34"/><path d="M618 470a442 92 0 0 0 884 0" fill="none" stroke="#a18a72" stroke-width="16"/></g>`)],
  dunas: ['Dunas', wrap(lin('a', [0, '#7fb2b5'], [0.55, '#e9d3a8'], [1, '#eebf83']),
    `<rect width="1600" height="1000" fill="url(#a)"/><circle cx="1130" cy="430" r="120" fill="#fbf0d2"/><circle cx="420" cy="230" r="58" fill="#cfe0d8" opacity=".75"/><path d="M0 640c260-120 470 20 760-40s480-110 840 20v380H0z" fill="#cf9457"/><path d="M0 740c330-130 620 70 900 0s480-50 700 40v220H0z" fill="#b06f3f"/><path d="M0 860c240-90 500 30 820-20s520-40 780 50v110H0z" fill="#7d4a30"/>`)],
  cometa: ['Cometa', wrap(lin('a', [0, '#0c2230'], [1, '#1f5058']) + '<linearGradient id="t" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4e7c8"/><stop offset="1" stop-color="#f4e7c8" stop-opacity="0"/></linearGradient>',
    `<rect width="1600" height="1000" fill="url(#a)"/>${stars(230, 4242, 860)}<path d="M1195 235 420 760l745-565z" fill="url(#t)" opacity=".7"/><circle cx="1182" cy="214" r="25" fill="#fff6df"/><path d="M0 890 210 760l150 85 220-165 260 195 190-110 240 135 330-170v270H0z" fill="#0a1a20"/>`)],
};
export const paperUrl = (id) => `url("data:image/svg+xml,${encodeURIComponent(WALLPAPERS[id][1])}")`;

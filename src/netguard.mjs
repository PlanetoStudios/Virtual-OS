import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import zlib from 'node:zlib';
import { OsError } from './errors.mjs';

const block = new net.BlockList();
for (const [a, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]]) block.addSubnet(a, p, 'ipv4');
for (const [a, p] of [['::', 128], ['::1', 128], ['64:ff9b::', 96], ['100::', 64], ['2001:db8::', 32], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) block.addSubnet(a, p, 'ipv6');

/** Endereços locais e privados são proibidos: o navegador virtual não alcança a rede interna do host. */
export function isPrivateIp(ip) {
  const fam = net.isIP(ip);
  return !fam || block.check(ip, fam === 6 ? 'ipv6' : 'ipv4');
}
const refuse = (h) => Object.assign(new OsError(`Acesso bloqueado: ${h} aponta para um endereço local ou privado`, 'blocked', 403));

function safeLookup(host, opts, cb) {
  dns.lookup(host, { ...opts, all: true }, (err, addrs) => {
    if (err) return cb(err);
    if (addrs.some((a) => isPrivateIp(a.address))) return cb(refuse(host));
    if (opts.all) cb(null, addrs);
    else cb(null, addrs[0].address, addrs[0].family);
  });
}

const MAX = 3 * 1024 * 1024;

function once(url) {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host) ? isPrivateIp(host) : !host.includes('.') || /(^|\.)(localhost|local|internal|lan|home\.arpa)$/i.test(host)) throw refuse(host);
  const tls = url.protocol === 'https:';
  const env = process.env;
  const proxy = tls ? env.HTTPS_PROXY || env.https_proxy : env.HTTP_PROXY || env.http_proxy;
  const agent = proxy ? new (tls ? https : http).Agent({ proxyEnv: { HTTPS_PROXY: proxy, HTTP_PROXY: proxy } }) : undefined;
  return new Promise((resolve, reject) => {
    const req = (tls ? https : http).get(url, {
      agent, ...(proxy ? {} : { lookup: safeLookup }), signal: AbortSignal.timeout(15_000),
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; PlanetoBrowser/1.0)', accept: 'text/html,application/xhtml+xml,*/*;q=0.8', 'accept-language': 'pt-BR,pt;q=0.9,en;q=0.7', 'accept-encoding': 'gzip, br, deflate' },
    }, (res) => {
      const enc = res.headers['content-encoding'];
      const dec = { gzip: zlib.createGunzip, br: zlib.createBrotliDecompress, deflate: zlib.createInflate }[enc]?.();
      const stream = dec ? res.pipe(dec) : res;
      const chunks = [];
      let size = 0, cut = false;
      const end = () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks), truncated: cut });
      stream.on('data', (c) => {
        size += c.length;
        if (size <= MAX) return chunks.push(c);
        if (!cut) { cut = true; end(); req.destroy(); }
      });
      stream.on('end', end);
      stream.on('error', (e) => cut || reject(e));
      res.on('error', (e) => cut || reject(e));
    });
    req.on('error', reject);
  });
}

/** GET com checagem de destino em cada redirecionamento. */
export async function safeFetch(input) {
  let url;
  try { url = new URL(input); } catch { throw new OsError(`Endereço inválido: ${input}`); }
  for (let i = 0; i < 6; i++) {
    if (!/^https?:$/.test(url.protocol)) throw new OsError(`Protocolo não permitido: ${url.protocol}`, 'blocked', 403);
    if (url.username || url.password) throw new OsError('Endereços com credenciais embutidas não são aceitos', 'blocked', 403);
    const r = await once(url);
    if (r.status >= 300 && r.status < 400 && r.headers.location) {
      url = new URL(r.headers.location, url);
      continue;
    }
    return { ...r, url: url.href };
  }
  throw new OsError('Redirecionamentos demais');
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', hellip: '…', copy: '©', laquo: '«', raquo: '»' };
const LATIN = 'Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml';
LATIN.split(' ').forEach((n, i) => (ENT[n] = String.fromCharCode(192 + i)));
export const decodeEntities = (s) => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => {
  if (e[0] !== '#') return ENT[e] ?? m;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1);
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
});

/** Extrai título, texto e links; é o que alimenta o modo leitura e o browser_get_page. */
export function extract(html, base) {
  const title = decodeEntities(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '').replace(/\s+/g, ' ').trim();
  const clean = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|noscript|template|svg|head|title)\b[\s\S]*?<\/\1\s*>/gi, '');
  const plain = (s) => decodeEntities(s.replace(/<[^>]+>/g, ''));
  const links = [];
  for (const m of clean.matchAll(/<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi)) {
    if (links.length >= 200) break;
    const text = plain(m[4]).replace(/\s+/g, ' ').trim();
    try {
      const u = new URL(decodeEntities(m[1] ?? m[2] ?? m[3]), base);
      if (text && /^(https?|planeto):$/.test(u.protocol)) links.push({ text: text.slice(0, 150), url: u.href });
    } catch { /* href inválido */ }
  }
  const text = plain(clean.replace(/\s+/g, ' ').replace(/<(br|hr)\b[^>]*>/gi, '\n').replace(/<li\b[^>]*>/gi, '\n• ')
    .replace(/<\/?(p|div|h[1-6]|ul|ol|table|tr|section|article|header|footer|main|nav|pre|blockquote|form|dd|dt|figure)\b[^>]*>/gi, '\n'))
    .replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return { title, text, links };
}

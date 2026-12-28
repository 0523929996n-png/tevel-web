// Pure logic: playlist parsing, countries, Hebrew names, recording addresses. No DOM here.
import { ISRAEL, COUNTRY_NAMES, CATEGORY_NAMES, ISO } from './data.js?v=2';

const [ARAB, LATAM, EXYU, KURD, AFRICA, INTL] = ['x-arab', 'x-latam', 'x-exyu', 'x-kurd', 'x-africa', 'x-int'];
const regions = { [ARAB]: ['ערוצים בערבית', '🌙'], [LATAM]: ['אמריקה הלטינית', '🌎'], [EXYU]: ['יוגוסלביה לשעבר', '🌍'], [KURD]: ['כורדיסטן', '☀️'], [AFRICA]: ['אפריקה', '🌍'], [INTL]: ['בינלאומי', '🌐'] };
const shortNames = { US: 'ארצות הברית', GB: 'בריטניה', AE: 'איחוד האמירויות', PS: 'הרשות הפלסטינית', KR: 'דרום קוריאה', KP: 'צפון קוריאה', BA: 'בוסניה', HK: 'הונג קונג', MO: 'מקאו', CZ: 'צ׳כיה', MK: 'צפון מקדוניה' };
const inHebrew = new Intl.DisplayNames(['he'], { type: 'region' }), inEnglish = new Intl.DisplayNames(['en'], { type: 'region' });
export const GENERAL = 'כללי';

const words = s => s.toLowerCase().replace(/["'׳״`’]/g, '').split(/[^\p{L}\p{M}]+/u).filter(Boolean);
const joined = s => words(s).join(' ');
const iso2 = new Set(), codes = new Map(), names = new Map();
for (let i = 0; i < ISO.length; i += 5) {
  const c = ISO.slice(i, i + 2), c3 = ISO.slice(i + 2, i + 5);
  iso2.add(c); codes.set(c, c); if (c3 !== '---') codes.set(c3, c);
  names.set(joined(inEnglish.of(c)), c); names.set(joined(inHebrew.of(c)), c);
}
for (const w of ['TV', 'SD', 'FM', 'LA', 'CC', 'AI', 'AND', 'COM', 'PER']) codes.delete(w); // ordinary words
for (const [k, v] of Object.entries({ UK: 'GB', EN: 'GB', ENG: 'GB', GER: 'DE', HEB: 'IL', POR: 'PT', ROM: 'RO', BUL: 'BG', GRE: 'GR', SPA: 'ES', NED: 'NL', HOL: 'NL', SWI: 'CH', DEN: 'DK', CRO: 'HR', ALB: 'AL', UAE: 'AE', KSA: 'SA', AR: ARAB, ARA: ARAB, ARB: ARAB, ARAB, LAT: LATAM, LATAM, EXYU, YU: EXYU, KU: KURD, KRD: KURD, KURD, INT: INTL, AFR: AFRICA })) codes.set(k, v);
for (const [c, n] of Object.entries(shortNames)) names.set(joined(n), c);
for (const [c, l] of COUNTRY_NAMES) for (const n of l) names.set(n, c);
names.delete('');

const sep = '[|:\\-–—\\]\\)}>/★•▎┃│►»~=]';
const prefixCode = new RegExp(`^[^\\p{L}\\p{N}]*([A-Z]{2,5})\\s*${sep}`, 'u');
const wholeCode = /^[^\p{L}\p{N}]*([A-Z]{2,5})[^\p{L}\p{N}]*$/u, bracketCode = /[[(|]\s*([A-Z]{2,5})\s*[\])|]/gu, spacedCode = /^[^\p{L}\p{N}]*([A-Z]{2,5})\s/u;
const wordLike = new Set(['NO', 'MY', 'SO', 'ME', 'AS', 'DO', 'BE', 'TO', 'IS', 'INT', 'CAN']);
const codeIn = (re, s) => codes.get(re.exec(s)?.[1]);

function byName(text) {
  const w = words(text);
  for (let n = 3; n >= 1; n--) for (let i = 0; i + n <= w.length; i++) { const c = names.get(w.slice(i, i + n).join(' ')); if (c) return c; }
}
function fromGroup(g) {
  if (!g.trim()) return '';
  const bracket = () => { for (const m of g.matchAll(bracketCode)) if (codes.has(m[1])) return codes.get(m[1]); };
  const spaced = () => { const c = spacedCode.exec(g)?.[1]; return wordLike.has(c) ? undefined : codes.get(c); };
  return codeIn(prefixCode, g) || codeIn(wholeCode, g) || bracket() || byName(g) || spaced() || '';
}
function fromTvgId(id) {
  const s = id?.split('@')[0]; const e = s?.includes('.') ? s.slice(s.lastIndexOf('.') + 1).toUpperCase() : '';
  if (e === 'AR') return 'AR';
  return e.length !== 2 || e === 'ME' ? undefined : codes.get(e);
}
function fromAttr(v) {
  const first = v?.split(/[;,/]/)[0].trim(); if (!first) return;
  const up = first.toUpperCase();
  return iso2.has(up) ? up : codes.get(up) || byName(first);
}
export function detect(attr, group, name, tvgId, cache = new Map()) {
  const a = fromAttr(attr); if (a) return a;
  if (!cache.has(group)) cache.set(group, fromGroup(group));
  const either = re => re.test(name) || re.test(group);
  return cache.get(group) || codeIn(prefixCode, name) || fromTvgId(tvgId)
    || (either(/[א-ת]{2}/) ? 'IL' : either(/[\u0621-\u064A]{2}/) ? ARAB : either(/[\u0400-\u04FF]{2}/) ? 'RU' : '');
}
export const countryTitle = k => regions[k]?.[0] ?? shortNames[k] ?? inHebrew.of(k);
export const flag = k => regions[k]?.[1] ?? String.fromCodePoint(...[...k].map(c => 0x1F1E6 + c.charCodeAt(0) - 65));

const catNames = new Map(CATEGORY_NAMES.flatMap(([he, ...l]) => l.map(n => [n, he])));
const numbering = /^\s*\d+\s*[.)]\s*/;
export function hebrewName(category) {
  const s = category.replace(numbering, '').trim();
  for (const p of [s, ...s.split(/[/|;·]/)]) { const h = catNames.get(p.trim().toLowerCase()); if (h) return h; }
  return s || category;
}
export function categoryOf(group, country) {
  if (!group.trim()) return GENERAL;
  if (!country) return hebrewName(group.trim());
  let s = group.replace(numbering, '');
  for (const re of [prefixCode, spacedCode]) { const m = re.exec(s); if (m && codes.get(m[1]) === country) s = s.slice(m[0].length); }
  s = s.replace(/^[^\p{L}\p{N}()+]+|[^\p{L}\p{N}()+]+$/gu, '');
  if (!s || names.get(joined(s)) === country || codeIn(wholeCode, s) === country) return GENERAL;
  const parts = s.split(/\s*[|:;/–—]\s*|\s+-\s+/).filter(p => p.trim());
  if (parts.length > 1) { const rest = parts.filter(p => names.get(joined(p)) !== country); if (rest.length) s = rest.join(' · '); }
  return hebrewName(s);
}
export function cleanName(name) {
  const m = prefixCode.exec(name);
  return m && codes.has(m[1]) ? name.slice(m[0].length).replace(/^[ |:-]+|[ |:-]+$/g, '') || name : name;
}

// ---- Israeli channels ----
const israeli = new Map(), order = new Map();
export const israeliCategories = ISRAEL.map(([c]) => c);
for (const [category, list] of ISRAEL) for (const e of list.split(';')) { const i = e.indexOf('='), name = e.slice(i + 1); israeli.set(e.slice(0, i), { name, category }); order.set(name, order.size); }
const rank = n => order.get(n) ?? order.get(n.replace(/( 4K)?( \(רוסית\))?$/, '')) ?? 1e9;
const lookalike = { 'е': 'e', 'С': 'C', 'с': 'c', 'а': 'a', 'о': 'o', 'р': 'p', 'Н': 'H', 'Т': 'T', 'О': 'O', 'А': 'A', 'В': 'B', 'Е': 'E' };
export function israeliChannel(raw) {
  const latin = [...raw].map(c => lookalike[c] ?? c).join('');
  const key = latin.replace(/\+/g, ' plus').replace(/\b(u?hd|fhd|sd|4k|hevc|50fps)\b|\(ru\)/gi, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  let e = israeli.get(key);
  if (!e && /\d$/.test(key)) { const b = israeli.get(key.slice(0, -1)); if (b) e = { name: `${b.name} ${key.at(-1)}`, category: b.category }; }
  if (!e && key.endsWith('plus')) { const b = israeli.get(key.slice(0, -4)); if (b) e = { name: b.name + '+', category: b.category }; }
  if (!e) return null;
  return { name: e.name + (/\b(4k|uhd)\b/i.test(latin) ? ' 4K' : '') + (/\(ru\)/i.test(latin) ? ' (רוסית)' : ''), category: e.category };
}

// ---- M3U ----
function parseAttrs(s) {
  const attrs = {}; let i = 0; const n = s.length, sp = c => /\s/.test(c);
  while (i < n) {
    if (s[i] === ',') return { attrs, name: s.slice(i + 1).trim() };
    if (sp(s[i])) { i++; continue; }
    const ks = i;
    while (i < n && s[i] !== '=' && s[i] !== ',' && !sp(s[i])) i++;
    if (s[i] !== '=') continue;
    const key = s.slice(ks, i).toLowerCase(); i++;
    if (s[i] === '"' || s[i] === "'") {
      const end = s.indexOf(s[i], i + 1);
      if (end < 0) return { attrs, name: s.slice(s.lastIndexOf(',') + 1).trim() };
      attrs[key] = s.slice(i + 1, end); i = end + 1;
    } else { const vs = i; while (i < n && s[i] !== ',' && !sp(s[i])) i++; attrs[key] = s.slice(vs, i); }
  }
  return { attrs, name: '' };
}
const kindOf = url => { const p = url.split('?')[0].toLowerCase(); return p.includes('/series/') ? 'series' : p.includes('/movie/') || /\.(mp4|mkv|avi)$/.test(p) ? 'movie' : 'live'; };
export const streamId = url => /\/(\d+)(?:\.\w+)?(?:\?.*)?$/.exec(url)?.[1] ?? null;

export class NotAPlaylist extends Error {}
/** xt: what an Xtream server knows: { timeZone, days: {id: n}, epg: {id: tvgId} } */
export function parseM3u(text, { name = '', selfUrl = '', xt = null } = {}) {
  const channels = [], cc = new Map(), kc = new Map();
  let def = {}, entry = null, ext = null, header = false;
  for (let line of text.split(/\r\n|\n|\r/)) {
    line = line.trim().replace(/^\uFEFF/, '');
    if (!line) continue;
    if (line.startsWith('#EXTM3U')) { header = true; def = parseAttrs(line.slice(7)).attrs; }
    else if (line.startsWith('#EXTINF:')) { entry = parseAttrs(line.slice(8)); ext = null; }
    else if (line.startsWith('#EXTGRP:')) ext = line.slice(8).trim();
    else if (/^#EXT-X-(STREAM-INF|TARGETDURATION)/.test(line)) {
      if (!selfUrl) throw new NotAPlaylist();
      return [{ name, alt: name, url: selfUrl, group: '', country: '', category: GENERAL, kind: 'live', catchup: null, key: name + '|' }];
    } else if (line[0] !== '#') {
      const e = entry; entry = null;
      if ((!e && !header) || !line.includes('://')) continue;
      channels.push(channel(e ?? { attrs: {}, name: line.slice(line.lastIndexOf('/') + 1) }, line.split('|')[0], ext, def, xt, cc, kc));
    }
  }
  if (!channels.length) throw new NotAPlaylist();
  return channels;
}
function channel(e, url, ext, def, xt, cc, kc) {
  const attr = k => e.attrs[k]?.trim() || undefined;
  const kind = kindOf(url), raw = e.name || attr('tvg-name') || 'ללא שם', group = attr('group-title') ?? ext ?? '';
  const sid = xt && streamId(url), tvgId = attr('tvg-id') ?? (sid ? xt.epg[sid] : undefined);
  const country = kind === 'live' ? detect(attr('tvg-country'), group, raw, tvgId, cc) : '';
  const ck = country + '\0' + group; if (!kc.has(ck)) kc.set(ck, categoryOf(group, country));
  const category = kc.get(ck), alt = cleanName(raw).trim(), he = country === 'IL' && !/[א-ת]/.test(alt) ? israeliChannel(alt) : null;
  const name = he?.name ?? alt;
  return { name, alt, tvgId, url, logo: attr('tvg-logo'), group, country, category: he && category === GENERAL ? he.category : category, kind, catchup: kind === 'live' ? catchup(e.attrs, def, url, sid, xt) : null, key: `${name}|${group}` };
}
const int = v => /^\s*-?\d+\s*$/.test(v ?? '') ? parseInt(v, 10) : undefined;
function catchup(a, def, url, sid, xt) {
  const get = (...k) => { for (const o of [a, def]) for (const n of k) if (o[n]?.trim()) return o[n].trim(); };
  const server = sid ? xt?.days[sid] : undefined;
  const own = int(a['catchup-days']) ?? int(a['tvg-rec']) ?? int(a.timeshift) ?? (int(a['catchup-time']) === undefined ? undefined : Math.floor(int(a['catchup-time']) / 86400));
  if (own === 0 && server === undefined) return null;
  const mode = get('catchup', 'catchup-type')?.toLowerCase();
  if (['none', 'disabled', '0'].includes(mode)) return null;
  const source = get('catchup-source'), days = own ?? server ?? int(get('catchup-days', 'tvg-rec', 'timeshift'));
  if (!mode && !source && !(days > 0)) return null;
  const m = modes.has(mode) ? mode : source ? 'default' : xtream.test(url) ? 'xc' : flussonicName.test(url) ? 'fs' : 'shift';
  return { mode: m, source, days: Math.min(60, Math.max(1, days ?? 7)), timeZone: xt?.timeZone };
}

// ---- recording addresses ----
const modes = new Set(['default', 'append', 'shift', 'timeshift', 'flussonic', 'fs', 'flussonic-ts', 'flussonic-hls', 'xc']);
const xtream = /^(https?:\/\/[^/]+)\/(?:live\/)?([^/]+)\/([^/]+)\/(\d+)(\.\w+)?(?:\?.*)?$/;
const flussonicName = /.+\/(mono|video|mpegts)(\.m3u8|\.ts)?(\?.*)?$/;
const SHIFT = '?utc={utc}&lutc={lutc}';
export function catchupUrl(ch, startMs, endMs, nowMs) {
  const c = ch.catchup; if (!c) return ch.url;
  const t = { start: Math.floor(startMs / 1000), dur: Math.max(60, Math.floor((endMs - startMs) / 1000)), now: Math.floor(nowMs / 1000) };
  const own = () => { const s = fill(c.source, t); return s.includes('://') ? s : join(ch.url, s); };
  if (['append', 'shift', 'timeshift'].includes(c.mode)) return join(ch.url, fill(c.source ?? SHIFT, t));
  if (c.source) return own();
  if (c.mode === 'xc') return xc(ch.url, t, c.timeZone);
  if (c.mode.startsWith('f')) return flussonic(ch.url, t);
  return join(ch.url, fill(SHIFT, t));
}
const join = (u, s) => s[0] === '?' && u.includes('?') ? u + '&' + s.slice(1) : s[0] === '&' && !u.includes('?') ? u + '?' + s.slice(1) : u + s;
function flussonic(url, t) {
  const m = /^(https?:\/\/.+)\/([^/?]+)(\?.*)?$/.exec(url); if (!m) return url;
  // The .ts form of the Android app cannot play on an iPhone, so every stream is asked for as HLS.
  const stem = m[2].replace(/\.(m3u8|ts)$/, ''), prefix = ['index', 'playlist', 'mpegts'].includes(stem) ? 'archive' : stem;
  return `${m[1]}/${prefix}-${t.start}-${t.dur}.m3u8${m[3] ?? ''}`;
}
function xc(url, t, tz) {
  const m = xtream.exec(url); if (!m) return join(url, fill(SHIFT, t));
  return `${m[1]}/timeshift/${m[2]}/${m[3]}/${Math.ceil(t.dur / 60)}/${format('Y-m-d:H-M', t.start, tz ?? 'UTC')}/${m[4]}.m3u8`;
}
const fill = (s, t) => s.replace(/\$?\{([a-zA-Z]+)(?::([^}]*))?\}/g, (all, k, arg) => {
  const time = v => arg ? format(arg, v, 'UTC') : String(v), div = v => String(Math.floor(v / (parseInt(arg, 10) > 0 ? parseInt(arg, 10) : 1)));
  if (k === 'utc' || k === 'start') return time(t.start);
  if (k === 'utcend' || k === 'end') return time(t.start + t.dur);
  if (['lutc', 'now', 'timestamp'].includes(k)) return time(t.now);
  if (k === 'duration') return div(t.dur);
  if (k === 'offset') return div(t.now - t.start);
  return /^[YmdHMS]$/.test(k) ? format(k, t.start, 'UTC') : all;
});
function format(pattern, sec, tz) {
  let f; const o = { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' };
  try { f = new Intl.DateTimeFormat('en', { ...o, timeZone: tz }); } catch { f = new Intl.DateTimeFormat('en', { ...o, timeZone: 'UTC' }); }
  const p = Object.fromEntries(f.formatToParts(sec * 1000).map(x => [x.type, x.value]));
  return pattern.replace(/[YmdHMiSs]/g, c => ({ Y: p.year, m: p.month, d: p.day, H: p.hour, M: p.minute, i: p.minute, S: p.second, s: p.second }[c]));
}

/** What an iPhone can actually open: a secure address, and HLS rather than a raw transport stream. */
export function playable(url) {
  let u = secure(url); const x = xtream.exec(u);
  if (x && !/\.(m3u8|mp4|mkv|avi)$/.test(x[5] ?? '')) u = `${x[1]}/live/${x[2]}/${x[3]}/${x[4]}.m3u8`;
  return u.replace(/\/mpegts(\?.*)?$/, '/index.m3u8$1');
}
export const secure = u => u.replace(/^http:\/\//i, 'https://').replace(/^(https:\/\/[^/:]+):80(?=\/|$)/, '$1');

// ---- folders ----
const he = new Intl.Collator('he');
const groupBy = (l, f) => { const m = new Map(); for (const x of l) { const k = f(x); m.has(k) ? m.get(k).push(x) : m.set(k, [x]); } return m; };
function byCategory(l) {
  const pos = c => { const i = israeliCategories.indexOf(c); return i < 0 ? 1e9 : i; };
  return [...groupBy(l, c => c.category)].sort((a, b) => pos(a[0]) - pos(b[0])).flatMap(x => x[1]);
}
export function folders(channels) {
  const live = channels.filter(c => c.kind === 'live'), by = groupBy(live, c => c.country), out = [];
  const countries = [...by].filter(([c]) => c).map(([c, l]) => ({ key: c, title: countryTitle(c), icon: flag(c), type: 'country', channels: byCategory(c === 'IL' ? [...l].sort((a, b) => rank(a.name) - rank(b.name)) : l) }))
    .sort((a, b) => (b.key === 'IL') - (a.key === 'IL') || he.compare(a.title, b.title));
  const rec = countries.flatMap(f => f.channels.filter(c => c.catchup)).concat((by.get('') ?? []).filter(c => c.catchup));
  if (rec.length) out.push({ key: 'archive', title: 'עם צפייה לאחור', type: 'archive', channels: rec });
  out.push(...countries);
  for (const [g, l] of groupBy(by.get('') ?? [], c => c.group)) out.push({ key: 'g:' + g, title: g.trim() ? hebrewName(g) : 'ללא קטגוריה', type: 'other', channels: l });
  for (const [kind, title] of [['movie', 'סרטים'], ['series', 'סדרות']]) { const l = channels.filter(c => c.kind === kind); if (l.length) out.push({ key: 'v:' + kind, title, type: 'vod', channels: byCategory(l) }); }
  return out;
}

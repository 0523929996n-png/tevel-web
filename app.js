import * as L from './logic.js?v=3';
import { ICONS } from './data.js?v=3';

// ---- small helpers ----
const $ = id => document.getElementById(id);
Object.assign(ICONS, {
  back: ['M8.59,16.59L13.17,12 8.59,7.41 10,6l6,6 -6,6z'], close: ['M19,6.41L17.59,5 12,10.59 6.41,5 5,6.41 10.59,12 5,17.59 6.41,19 12,13.41 17.59,19 19,17.59 13.41,12z'],
  share: ['M12,2l4,4 -1.4,1.4L13,5.8V15h-2V5.8L9.4,7.4 8,6zM6,9h3v2H7v9h10v-9h-2V9h3c0.55,0 1,0.45 1,1v11c0,0.55 -0.45,1 -1,1H6c-0.55,0 -1,-0.45 -1,-1V10c0,-0.55 0.45,-1 1,-1z'],
  starline: ['M22,9.24l-7.19,-0.62L12,2 9.19,8.63 2,9.24l5.46,4.73L5.82,21 12,17.27 18.18,21l-1.63,-7.03L22,9.24zM12,15.4l-3.76,2.27 1,-4.28 -3.32,-2.88 4.38,-0.38L12,6.1l1.71,4.04 4.38,0.38 -3.32,2.88 1,4.28L12,15.4z'],
  paste: ['M19,3h-4.18C14.4,1.84 13.3,1 12,1S9.6,1.84 9.18,3H5C3.9,3 3,3.9 3,5v14c0,1.1 0.9,2 2,2h14c1.1,0 2,-0.9 2,-2V5C21,3.9 20.1,3 19,3zM12,3c0.55,0 1,0.45 1,1s-0.45,1 -1,1 -1,-0.45 -1,-1S11.45,3 12,3zM19,19H5V5h2v3h10V5h2V19z'],
});
function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
  for (const d of ICONS[name]) { const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', d); s.append(p); }
  return s;
}
/** h('button.btn', {onclick}, ...children). Text always goes in as text, never as HTML. */
function h(tag, props, ...kids) {
  const [t, ...cls] = tag.split('.'), e = document.createElement(t);
  if (cls.length) e.className = cls.join(' ');
  if (t === 'button') e.type = 'button';
  for (const [k, v] of Object.entries(props ?? {})) k in e && !k.includes('-') ? e[k] = v : v !== undefined && e.setAttribute(k, v);
  e.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false));
  return e;
}
const bdi = s => h('bdi', null, s);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { toast('אין מקום פנוי לשמירה באייפון'); } } };
let toastTimer; function toast(s) { const t = $('toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 2600); }
const plural = (n, one, two, many) => n === 1 ? one : n === 2 && two ? two : `${n.toLocaleString('he')} ${many}`;
const channelsText = n => plural(n, 'ערוץ אחד', null, 'ערוצים');
const daysText = n => n === 1 ? 'יום אחד' : n === 2 ? 'יומיים' : n <= 10 ? `${n} ימים` : `${n} יום`;
const iOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

// ---- playlists. Addresses and contents stay on this device only. ----
let lists = store.get('lists', []), favorites = store.get('favorites', []), recents = store.get('recents', []);
let active = null, lib = null, loading = false, failure = '';
const files = {
  async get(id) { try { const r = await (await caches.open('playlists')).match('/' + id); return r ? await r.json() : null; } catch { return null; } },
  async put(id, v) { await (await caches.open('playlists')).put('/' + id, new Response(JSON.stringify(v))); },
  async remove(id) { try { await (await caches.open('playlists')).delete('/' + id); } catch { /* nothing kept */ } },
};

// ---- programme guide: small files prepared by the daily job, see tools/build_guide.py ----
const guide = new Map(); // address -> { at, data }
async function guideFile(path, maxAge) {
  const g = guide.get(path); if (g && Date.now() - g.at < maxAge) return g.data;
  const entry = { at: Date.now(), data: null }; guide.set(path, entry);
  entry.data = fetch(`guide/${path}.json`, { cache: 'no-cache', signal: AbortSignal.timeout(20000) }).then(r => r.ok ? r.json() : null)
    .catch(() => { guide.delete(path); return null; });
  return entry.data;
}
const M = 60e3, starts = p => p[0] * M, ends = p => (p[0] + p[1]) * M;
const during = (l, t) => l?.find(p => starts(p) <= t && t < ends(p));
const hasGuide = c => c.kind === 'live' && /^[\w.-]+$/.test(c.tvgId ?? '');
const span = p => h('bdi', { dir: 'ltr' }, `${clock(starts(p))}–${clock(ends(p))}`);
/** Fills in what is on now, for the rows on screen. Rows are drawn first and never wait for this. */
async function fillNow(root) {
  const rows = [...root.querySelectorAll('.now')].filter(e => e.channel);
  await Promise.all([...new Set(rows.map(e => e.channel.country || 'other'))].map(async cc => {
    const data = await guideFile('now/' + cc, 30 * M);
    for (const e of rows) if ((e.channel.country || 'other') === cc) {
      const p = during(data?.[e.channel.tvgId], Date.now()); e.hidden = !p; if (!p) continue;
      const bar = h('i'); bar.style.width = (Date.now() - starts(p)) / (ends(p) - starts(p)) * 100 + '%';
      e.replaceChildren(h('span.p', null, bdi(p[2])), h('span.bar', { 'aria-hidden': 'true' }, bar));
    }
  }));
}
setInterval(() => { if (!document.hidden && !W) fillNow($('page')); }, M);

class Problem extends Error {}
async function get(url) {
  let r;
  try { r = await fetch(L.secure(url), { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(60000) }); }
  catch (e) {
    if (!navigator.onLine) throw new Problem('אין חיבור לאינטרנט.');
    if (e.name === 'TimeoutError') throw new Problem('השרת לא ענה בזמן. כדאי לנסות שוב.');
    throw new Problem('לא ניתן לטעון את הרשימה באייפון. ייתכן שהקישור שגוי, שהספק חוסם אתרים או שאין לו חיבור מאובטח. אפשר לנסות להעלות אותה כקובץ.');
  }
  if (r.status === 401 || r.status === 403) throw new Problem('הספק דחה את הקישור. ייתכן שהמנוי הסתיים.');
  if (!r.ok) throw new Problem(`השרת החזיר שגיאה (${r.status}). כדאי לבדוק את הקישור.`);
  return r;
}
/** Xtream panels know which channels are recorded, which their M3U usually leaves out. */
async function xtream(url) {
  const u = new URL(url), user = u.searchParams.get('username'), pass = u.searchParams.get('password');
  if (!u.pathname.endsWith('/get.php') || !user || !pass) return null;
  const root = u.origin + u.pathname.replace(/get\.php$/, ''), api = a => get(`${root}player_api.php?${new URLSearchParams({ username: user, password: pass, ...(a && { action: a }) })}`).then(r => r.json());
  const [info, streams] = await Promise.all([api().catch(() => null), api('get_live_streams')]);
  const xt = { timeZone: info?.server_info?.timezone, days: {}, epg: {} };
  for (const s of streams) { xt.days[s.stream_id] = String(s.tv_archive) === '1' ? Math.max(1, parseInt(s.tv_archive_duration) || 0) : 0; if (s.epg_channel_id) xt.epg[s.stream_id] = s.epg_channel_id; }
  const m3u = async () => {
    const cats = new Map((await api('get_live_categories')).map(c => [c.category_id, c.category_name])), q = s => String(s ?? '').replace(/["\r\n]/g, ' ');
    return '#EXTM3U\n' + streams.map(s => `#EXTINF:-1 tvg-id="${q(s.epg_channel_id)}" tvg-logo="${q(s.stream_icon)}" group-title="${q(cats.get(s.category_id))}",${q(s.name)}\n${root}live/${user}/${pass}/${s.stream_id}.m3u8`).join('\n');
  };
  return { xt, m3u };
}
async function download(list) {
  const x = await xtream(list.url).catch(() => null);
  const read = async () => { const r = await get(list.url); if (+r.headers.get('content-length') > 80e6) throw new Problem('הרשימה גדולה מדי לאייפון.'); return r.text(); };
  let text; try { text = await read(); L.parseM3u(text, { selfUrl: list.url }); } catch (e) { if (!x) throw e; text = await x.m3u(); }
  return { text, xt: x?.xt ?? null, at: Date.now() };
}
const parse = (list, data) => L.parseM3u(data.text, { name: list.name, selfUrl: list.url, xt: data.xt });
const explain = e => e instanceof Problem ? e.message : e instanceof L.NotAPlaylist ? 'הקישור נפתח, אבל אין בו רשימת ערוצים בפורמט M3U.' : 'משהו השתבש בטעינת הרשימה.';
function useData(list, data) {
  const channels = parse(list, data);
  lib = { at: data.at, folders: L.folders(channels), channels, byKey: new Map(channels.map(c => [c.key, c])) };
}
let turn = 0;
async function open(id, { force = false } = {}) {
  const mine = ++turn, list = lists.find(l => l.id === id);
  if (active !== id) lib = null;
  active = id ?? null; failure = ''; store.set('active', active);
  if (!list) { loading = false; return render(); }
  loading = true; render();
  const old = await files.get(id); if (mine !== turn) return;
  if (old && !lib) { try { useData(list, old); render(); } catch { /* fetch it again */ } }
  if (list.url && (force || !lib || Date.now() - lib.at > 12 * 3600e3)) {
    try {
      const data = await download(list); if (mine !== turn) return;
      useData(list, data); await files.put(id, data).catch(() => {});
      if (force) toast('הרשימה עודכנה');
    } catch (e) { if (mine !== turn) return; failure = explain(e); if (lib && force) toast(failure); }
  } else if (!lib) failure = 'הקובץ של הרשימה לא נמצא. צריך להעלות אותו שוב.';
  if (mine !== turn) return;
  loading = false; render();
}
const saveLists = () => store.set('lists', lists);
const enabled = () => lists.filter(l => l.on);
const next = () => (enabled().find(l => l.fixed) ?? enabled()[0])?.id;
function setFixed(id) { lists.forEach(l => { l.fixed = l.id === id; }); lists.sort((a, b) => b.fixed - a.fixed); }

// ---- navigation ----
let view = { v: 'home' };
const same = (a, b) => a.v === b.v && a.key === b.key;
function go(to, replace = false) {
  history.replaceState({ ...history.state, y: scrollY }, '');
  history[replace ? 'replaceState' : 'pushState'](to, ''); view = to; render(); scrollTo(0, 0);
}
addEventListener('popstate', e => {
  const s = e.state ?? { v: 'home' };
  closeSheet(); if (!s.watch) stop();
  const to = { v: s.v ?? 'home', key: s.key }; if (!same(to, view)) { view = to; render(); }
  if (!s.watch) requestAnimationFrame(() => scrollTo(0, s.y ?? 0));
});
history.scrollRestoration = 'manual';

const TABS = [['home', 'tv', 'ערוצים'], ['fav', 'star', 'מועדפים'], ['search', 'search', 'חיפוש'], ['lists', 'list', 'רשימות']];
function tabs() {
  const on = view.v === 'folder' ? 'home' : view.v === 'add' ? 'lists' : view.v;
  $('tabs').hidden = !lists.length && view.v === 'home';
  $('tabs').replaceChildren(...TABS.map(([v, i, t]) => h('button', { 'aria-current': v === on ? 'page' : undefined, onclick: () => same(view, { v }) ? scrollTo({ top: 0, behavior: 'smooth' }) : go({ v }, view.v !== 'home' && view.v !== 'folder') }, icon(i), t)));
}

// ---- pages ----
const head = (title, { back, sub, extra, brand } = {}) => h(brand ? 'header.brand' : 'header', null,
  back && h('button.round', { 'aria-label': 'חזרה', onclick: () => history.back() }, icon('back')), h('h1', null, bdi(title), sub && h('span.sub', null, ' ', bdi(sub))), extra);
const empty = (i, title, text, ...more) => h('div.empty', null, i ? icon(i) : h('div.spin'), h('h2', null, title), text && h('p.note', null, text), more.length > 0 && h('div.stack', null, more));
function logo(c) {
  const box = h('span.logo', { 'aria-hidden': 'true' }), letters = c.name.replace(/[^\p{L}\p{N} ]/gu, '').trim().slice(0, 2);
  if (!c.logo) { box.append(letters); return box; }
  box.append(h('img', { loading: 'lazy', decoding: 'async', alt: '', src: L.secure(c.logo), onerror: () => box.replaceChildren(letters) }));
  return box;
}
function toggleFav(c, b) {
  const on = !favorites.includes(c.key); favorites = on ? [...favorites, c.key] : favorites.filter(k => k !== c.key);
  store.set('favorites', favorites); paintFav(b, on); toast(on ? 'נוסף למועדפים' : 'הוסר מהמועדפים');
}
function paintFav(b, on) { b.setAttribute('aria-pressed', on); b.replaceChildren(icon(on ? 'star' : 'starline')); }
function favButton(c, cls = 'fav') { const b = h('button.' + cls, { 'aria-label': `מועדפים: ${c.name}` }); paintFav(b, favorites.includes(c.key)); b.onclick = () => toggleFav(c, b); return b; }
function card(c, from) {
  const sub = c.catchup ? h('div.s', null, icon('history'), daysText(c.catchup.days) + ' לאחור') : c.kind === 'live' && from !== c.country && c.country ? h('div.s.plain', null, L.countryTitle(c.country)) : null;
  const now = hasGuide(c) ? h('div.now', { hidden: true }) : null; if (now) now.channel = c;
  return h('div.item', null, h('button.card', { onclick: () => watch(c) }, logo(c), h('div.b', null, h('div.t', null, bdi(c.name)), now, sub)), favButton(c));
}
/** Long lists are drawn as the user gets near their end. */
let watcher;
function cards(items, from, headings) {
  const box = h('div'); let i = 0, last = null;
  const more = () => {
    for (const end = Math.min(items.length, i + 80); i < end; i++) {
      const g = headings?.(items[i]); if (g && g !== last) { box.append(h('h2', null, bdi(g))); last = g; }
      box.append(card(items[i], from));
    }
    if (i < items.length) { const s = h('div'); s.style.height = '1px'; box.append(s); watcher.disconnect(); watcher.observe(s); }
    fillNow(box);
  };
  watcher?.disconnect(); watcher = new IntersectionObserver(e => { if (e[0].isIntersecting) { e[0].target.remove(); more(); } }, { rootMargin: '1200px' });
  more(); return box;
}
const pages = {
  home() {
    const list = lists.find(l => l.id === active);
    const top = head('תבל TV', { brand: true, sub: list?.name, extra: list?.url && h('button.round', { 'aria-label': 'רענון הרשימה', disabled: loading, onclick: () => open(active, { force: true }) }, icon('refresh')) });
    if (!lists.length) return iOS && !installed && !store.get('skipInstall', false) ? [installPage()] : [head('תבל TV', { brand: true }), h('p.note', null, 'ברוכים הבאים! מדביקים את הקישור לרשימת ההשמעה, והערוצים יסודרו לפי מדינות.'), addForm()];
    if (!lib && loading) return [top, empty(null, 'טוען את הערוצים…', 'בפעם הראשונה זה יכול לקחת כמה שניות.')];
    if (!lib) return [top, failure ? empty('refresh', 'הרשימה לא נטענה', failure, h('button.btn.main', { onclick: () => open(active, { force: true }) }, 'ניסיון חוזר'), h('button.btn', { onclick: () => go({ v: 'lists' }) }, 'רשימות השמעה'))
      : empty('list', 'אין רשימה פעילה', 'כל הרשימות כבויות. מדליקים רשימה או מוסיפים חדשה במסך הרשימות.', h('button.btn.main', { onclick: () => go({ v: 'lists' }) }, 'למסך הרשימות'))];
    const rec = recents.map(k => lib.byKey.get(k)).filter(Boolean), of = t => lib.folders.filter(f => f.type === t);
    const row = f => h(f.type === 'archive' ? 'button.row.special' : 'button.row', { onclick: () => go({ v: 'folder', key: f.key }) },
      f.type === 'country' ? h('span.flag', { 'aria-hidden': 'true' }, f.icon) : icon(f.type === 'archive' ? 'history' : f.type === 'vod' ? 'play' : 'list'), h('span.t', null, bdi(f.title)), h('span.n', null, f.channels.length.toLocaleString('he')));
    const section = (title, l) => l.length > 0 && [title && h('h2', null, title), h('div.group', null, l.map(row))];
    return [top, failure && h('div.error', null, 'מוצגת הרשימה השמורה. ' + failure),
      rec.length > 0 && [h('h2', null, 'נצפו לאחרונה'), h('div.strip', null, rec.map(c => h('button', { onclick: () => watch(c) }, logo(c), h('span.t', null, bdi(c.name)))))], h('div', { style: 'height:14px' }),
      section('', of('archive')), section('מדינות', of('country')), section('ערוצים נוספים', of('other')), section('סרטים וסדרות', of('vod'))].flat(3);
  },
  folder() {
    const f = lib?.folders.find(x => x.key === view.key);
    if (!f) return [head('', { back: true }), loading ? empty(null, 'טוען…') : empty('tv', 'הערוצים האלה כבר לא ברשימה')];
    const groupOf = f.type === 'archive' ? c => c.country ? L.countryTitle(c.country) : 'ערוצים נוספים' : c => c.category;
    const names = [...new Set(f.channels.map(groupOf))], rec = f.type === 'country' && f.channels.some(c => c.catchup) && f.channels.some(c => !c.catchup);
    const box = h('div.folder'), chips = h('div.chips', { role: 'group', 'aria-label': 'סינון' }), REC = '\0rec';
    const show = pick => {
      for (const b of chips.children) b.setAttribute('aria-pressed', b.pick === pick);
      const l = pick === '' ? f.channels : pick === REC ? f.channels.filter(c => c.catchup) : f.channels.filter(c => groupOf(c) === pick);
      box.lastChild.replaceWith(cards(l, f.key, names.length > 1 && (pick === '' || pick === REC) ? groupOf : null));
    };
    const chip = (pick, ...t) => { const b = h('button.chip', { onclick: () => { view.pick = pick; show(pick); scrollTo(0, 0); b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); } }, ...t); b.pick = pick; return b; };
    if (names.length > 1 || rec) chips.append(chip('', 'הכול'), ...(rec ? [chip(REC, icon('history'), 'לאחור')] : []), ...names.length > 1 ? names.map(n => chip(n, bdi(n))) : []);
    box.append(head(f.title, { back: true, sub: channelsText(f.channels.length) }), ...(chips.children.length ? [chips] : []), h('div'));
    show([...chips.children].some(b => b.pick === view.pick) ? view.pick : ''); return [box];
  },
  fav() {
    const l = lib ? favorites.map(k => lib.byKey.get(k)).filter(Boolean) : [];
    return [head('מועדפים', { sub: l.length ? channelsText(l.length) : '' }), l.length ? cards(l) : loading && !lib ? empty(null, 'טוען…') : empty('star', 'עדיין אין מועדפים', 'לחיצה על הכוכב ליד ערוץ תוסיף אותו לכאן.')];
  },
  search() {
    const out = h('div'), input = h('input', { type: 'search', placeholder: 'שם ערוץ, בעברית או באנגלית', 'aria-label': 'חיפוש ערוץ', value: view.q ?? '', enterKeyHint: 'search', autocomplete: 'off', oninput: () => run() });
    const norm = s => s.toLowerCase().replace(/["'׳״\-. ]/g, '');
    const run = () => {
      view.q = input.value; const q = norm(input.value);
      if (!q) return out.replaceChildren(empty('search', 'מה מחפשים?', 'למשל: ספורט 5, קשת או HBO'));
      if (!lib) return out.replaceChildren(empty('list', 'אין ערוצים לחיפוש'));
      const l = lib.channels.filter(c => norm(c.name).includes(q) || norm(c.alt).includes(q)).sort((a, b) => (b.country === 'IL') - (a.country === 'IL') || norm(b.name).startsWith(q) - norm(a.name).startsWith(q));
      out.replaceChildren(l.length ? h('div', null, h('h2', null, channelsText(l.length)), cards(l)) : empty('search', 'לא נמצאו ערוצים', 'כדאי לנסות מילה קצרה יותר.'));
    };
    run(); return [head('חיפוש'), input, out];
  },
  lists() {
    return [head('רשימות השמעה'), ...lists.map(l => {
      const on = l.id === active, sub = !l.on ? 'כבויה' : on && loading ? 'נטענת…' : on && failure ? 'לא נטענה' : on && lib ? `מוצגת עכשיו · ${channelsText(lib.channels.length)}` : 'מוכנה';
      const flip = h('button.switch', { role: 'switch', 'aria-checked': String(l.on), 'aria-label': `הפעלת ${l.name}`, onclick: () => {
        l.on = !l.on; saveLists();
        if (l.on && (l.fixed || !active)) open(l.id); else if (!l.on && on) open(next()); else render();
      } });
      return h(l.on ? 'div.list' : 'div.list.off', null, h('div.h', null, h('div', null, h('b', null, bdi(l.name)), l.fixed && h('span.tag', null, 'נטענת ראשונה'), h('p.note', null, bdi(l.url ? host(l.url) : 'קובץ מהאייפון'), ' · ', sub)), flip),
        h('div.btns', null, l.on && !on && h('button.btn.main', { onclick: () => { open(l.id); go({ v: 'home' }, true); } }, 'מעבר לרשימה'), h('button.btn', { onclick: () => options(l) }, 'אפשרויות')));
    }), h('button.btn', { onclick: () => go({ v: 'add' }) }, icon('add'), 'הוספת רשימה'),
    h('p.note', { style: 'margin-top:18px' }, 'הקישורים נשמרים רק במכשיר הזה.')];
  },
  add() { return [head(view.key ? 'עריכת רשימה' : 'הוספת רשימה', { back: true }), addForm(lists.find(l => l.id === view.key))]; },
};
const host = u => { try { return new URL(u).hostname; } catch { return ''; } };
function installPage() {
  const step = (i, ...t) => h('li', null, icon(i), h('div', null, ...t));
  return h('div.empty', { style: 'padding-top:4vh' }, h('img', { src: 'icon-192.png', alt: '', width: 88, height: 88, style: 'border-radius:22px;margin-bottom:16px' }), h('h2', null, 'התקנה במסך הבית'), h('p.note', null, 'כך תבל TV נפתחת במסך מלא, כמו אפליקציה רגילה.'),
    h('ol.steps', null, step('share', 'לוחצים בספארי על כפתור השיתוף. אם לא רואים אותו, הוא בתוך כפתור שלוש הנקודות.'), step('add', 'בוחרים "הוספה למסך הבית" ומאשרים.'), step('tv', 'פותחים את תבל TV מהאייקון החדש, ושם מדביקים את הקישור לרשימה.')),
    h('p.note', null, 'חשוב להדביק את הקישור רק אחרי ההתקנה: רשימה שנשמרה בספארי לא עוברת לאייקון.'), h('div.stack', null, h('button.btn', { onclick: () => { store.set('skipInstall', true); render(); } }, 'להמשיך בדפדפן בלי התקנה')));
}
function addForm(edit) {
  const first = !lists.some(l => l.fixed && l !== edit); let fixed = edit ? edit.fixed : first, busy = false;
  const name = h('input', { type: 'text', value: edit?.name ?? '', placeholder: first ? 'הרשימה הקבועה' : 'למשל: ספורט', maxLength: 40, autocomplete: 'off' });
  const url = h('textarea.ltr', { value: edit?.url ?? '', placeholder: 'מדביקים כאן את הקישור מהספק', inputMode: 'url', autocapitalize: 'off', autocomplete: 'off', spellcheck: false });
  const error = h('div.error', { hidden: true, role: 'alert' }), file = h('input', { type: 'file', hidden: true, onchange: () => file.files[0] && save(file.files[0]) });
  const sw = h('span.switch', { role: 'switch', 'aria-checked': String(fixed) });
  const main = h('button.btn.main', { onclick: () => save() }, edit ? 'שמירה' : 'טעינת הערוצים'), pick = h('button.btn', { onclick: () => file.click() }, icon('list'), 'העלאת קובץ');
  const paste = h('button.btn', { onclick: async () => { try { url.value = (await navigator.clipboard.readText()).trim(); } catch { url.focus(); toast('לוחצים לחיצה ארוכה על השדה ובוחרים "הדבקה"'); } } }, icon('paste'), 'הדבקה');
  const fail = t => { error.textContent = t; error.hidden = false; error.scrollIntoView({ block: 'nearest' }); };
  async function save(f) {
    if (busy) return; error.hidden = true;
    let link = url.value.replace(/\s+/g, '');
    if (!f) {
      if (!link && !(edit && !edit.url)) return fail('צריך להדביק קישור לרשימה.');
      if (link && !/^https?:\/\//i.test(link)) link = 'https://' + link;
      if (link) try { if (!new URL(link).hostname.includes('.')) throw 0; } catch { return fail('הקישור לא תקין. הוא צריך להתחיל ב-https://'); }
    }
    const list = { id: edit?.id ?? 'p' + Date.now().toString(36), name: name.value.trim() || edit?.name || (fixed ? 'הרשימה הקבועה' : f ? f.name.replace(/\.\w+$/, '') : host(link)), url: f ? '' : link, on: true, fixed };
    busy = true; main.disabled = pick.disabled = true; main.textContent = 'טוען…';
    try {
      if (f || link !== edit?.url) {
        const data = f ? { text: await f.text(), xt: null, at: Date.now() } : await download(list);
        parse(list, data); await files.put(list.id, data).catch(() => { if (f) throw new Problem('אין מקום פנוי לשמירת הקובץ.'); });
      }
      if (edit) lists = lists.map(l => l === edit ? list : l); else lists.push(list);
      if (fixed) setFixed(list.id);
      saveLists(); lib = null; view = { v: 'home' };
      history.replaceState(view, ''); open(list.id); scrollTo(0, 0); navigator.storage?.persist?.();
    } catch (e) { fail(explain(e)); } finally { busy = false; main.disabled = pick.disabled = false; main.textContent = edit ? 'שמירה' : 'טעינת הערוצים'; file.value = ''; }
  }
  return h('div', null, h('label.field', null, h('span', null, 'קישור לרשימת M3U או M3U8'), url), h('div.btns', { style: 'margin-top:-4px' }, paste, pick), file,
    h('label.field', null, h('span', null, 'שם הרשימה (לא חובה)'), name),
    h('button.check', { onclick: () => { fixed = !fixed; sw.setAttribute('aria-checked', String(fixed)); } }, h('span', null, 'הרשימה הקבועה', h('small', null, 'נטענת ראשונה בכל פתיחה')), sw), error, main);
}
let sheetClose;
function sheet(title, text, ...buttons) {
  const box = h('div', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('h2', null, bdi(title)), text && h('p.note', null, text), h('div.stack', null, buttons, h('button.btn', { onclick: closeSheet }, 'ביטול')));
  $('sheet').replaceChildren(box); $('sheet').hidden = false; $('sheet').onclick = e => { if (e.target === $('sheet')) closeSheet(); };
}
function closeSheet() { $('sheet').hidden = true; $('sheet').replaceChildren(); }
function options(l) {
  const b = (t, f, cls = 'btn') => h('button.' + cls, { onclick: () => { closeSheet(); f(); } }, t);
  sheet(l.name, '', l.url && l.on && b('רענון הערוצים', () => open(l.id, { force: true })), !l.fixed && b('הפיכה לרשימה הקבועה', () => { setFixed(l.id); saveLists(); render(); }), b('שינוי שם או קישור', () => go({ v: 'add', key: l.id })),
    b('מחיקה', () => sheet(`למחוק את "${l.name}"?`, 'הקישור יימחק מהמכשיר. אפשר גם רק לכבות את הרשימה.', b('מחיקה', () => { lists = lists.filter(x => x !== l); saveLists(); files.remove(l.id); if (l.id === active) open(next()); else render(); }, 'btn.bad')), 'btn.bad'));
}
function render() {
  // A refresh in the background must not wipe a form the user is filling in.
  if ((view.v === 'add' || (view.v === 'home' && !lists.length)) && $('page').dataset.v === view.v + (view.key ?? '') && $('page').querySelector('textarea')) return tabs();
  $('page').dataset.v = view.v + (view.key ?? '');
  $('page').replaceChildren(...pages[view.v]().filter(Boolean)); tabs();
}

// ---- watching ----
const HOUR = 3600e3, LENGTH = 2 * HOUR; // recordings are opened two hours at a time and continue by themselves
const clock = t => new Date(t).toLocaleTimeString('he', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const midnight = t => new Date(t).setHours(0, 0, 0, 0);
const dayBack = n => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - n); return d.getTime(); };
const daysAgo = t => Math.round((midnight(Date.now()) - midnight(t)) / 864e5);
const dayName = t => { const n = daysAgo(t); return n === 0 ? 'היום' : n === 1 ? 'אתמול' : new Date(t).toLocaleDateString('he', { weekday: 'long' }); };
const oldest = c => Date.now() - c.catchup.days * 864e5 + 5 * 60e3;
let W = null, byHour = false;

function watch(c) {
  if (W) return;
  history.replaceState({ ...history.state, y: scrollY }, ''); history.pushState({ ...view, watch: c.key }, '');
  recents = [c.key, ...recents.filter(k => k !== c.key)].slice(0, 15); store.set('recents', recents);
  const video = h('video', { controls: true, playsInline: true, autoplay: true, 'x-webkit-airplay': 'allow', preload: 'auto' });
  W = { c, video, rec: null, day: 0, tries: 0, over: h('div.over', { hidden: true }), state: h('div.state'), title: h('div.prog', { hidden: true }), guide: null, jump: h('div'), archive: h('div') };
  video.addEventListener('playing', () => { W.tries = 0; clearTimeout(W.timer); overlay(null); });
  video.addEventListener('waiting', () => { if (!video.paused) overlay('busy'); });
  video.addEventListener('canplay', () => { if (video.paused) overlay(null); });
  video.addEventListener('error', () => { if (video.getAttribute('src')) failed(); });
  video.addEventListener('ended', () => { if (W.rec) at(W.rec.end); else if (c.kind === 'live') live(); });
  video.addEventListener('timeupdate', paintState);
  $('watch').replaceChildren(h('div.stage', null, h('div.screen', null, video, W.over)), h('div.info', null,
    h('div.top', null, h('button.round', { 'aria-label': 'חזרה', onclick: () => history.back() }, icon('back')), h('div.b', null, h('h1', null, bdi(c.name)), W.state), favButton(c, 'round.fav')), W.title, W.jump, W.archive));
  $('watch').hidden = false; $('watch').scrollTop = 0; document.body.classList.add('locked'); $('page').inert = $('tabs').inert = true;
  live();
  if (hasGuide(c)) { const mine = W; guideFile('ch/' + c.tvgId, 60 * M).then(l => { if (W === mine && l?.length) { W.guide = l; paint(); } }); }
}
function stop() {
  if (!W) return;
  const { video, timer, retry } = W; clearTimeout(timer); clearTimeout(retry); W = null;
  video.pause(); video.removeAttribute('src'); video.load();
  $('watch').hidden = true; $('watch').replaceChildren(); document.body.classList.remove('locked'); $('page').inert = $('tabs').inert = false;
  if (navigator.mediaSession) navigator.mediaSession.metadata = null;
  if (view.v === 'home' || view.v === 'fav') { const y = scrollY; render(); scrollTo(0, y); }
}
function overlay(kind, text) {
  const o = W.over; o.hidden = !kind; o.className = kind === 'busy' ? 'over busy' : 'over';
  if (kind === 'busy') o.replaceChildren(h('div.spin'));
  if (kind === 'error') o.replaceChildren(h('p', null, text), h('button.btn', { onclick: () => { W.tries = 0; start(); } }, icon('refresh'), 'ניסיון חוזר'));
  if (kind === 'tap') o.replaceChildren(h('button.btn.main', { onclick: () => W.video.play() }, icon('play'), 'הפעלה'));
}
function live() { W.rec = null; W.tries = 0; start(); paint(); }
/** Plays the recording from a moment in the past; close to now means going live. */
function at(t) {
  const c = W.c, now = Date.now(); t = Math.floor(Math.max(t, oldest(c)) / 60e3) * 60e3;
  if (t > now - 90e3) return live();
  W.rec = { start: t, end: Math.min(t + LENGTH, Math.floor(now / 1000) * 1000) }; W.day = daysAgo(t); W.tries = 0; start(); paint();
}
function start() {
  const { c, video, rec } = W; clearTimeout(W.retry); clearTimeout(W.timer);
  overlay('busy');
  video.src = L.playable(rec ? L.catchupUrl(c, rec.start, rec.end, Date.now()) : c.url);
  video.play().catch(e => { if (W?.video === video && e.name === 'NotAllowedError') { clearTimeout(W.timer); overlay('tap'); } });
  W.timer = setTimeout(() => failed(true), 25000);
  if (navigator.mediaSession && window.MediaMetadata) navigator.mediaSession.metadata = new MediaMetadata({ title: c.name, artist: rec ? `${dayName(rec.start)} ${clock(rec.start)}` : 'שידור חי' });
}
function failed(slow) {
  if (!W) return; clearTimeout(W.timer);
  if (++W.tries <= 2 && navigator.onLine && !slow) { overlay('busy'); W.retry = setTimeout(start, 1200 * W.tries); return; }
  overlay('error', !navigator.onLine ? 'אין חיבור לאינטרנט.' : W.rec ? 'אין הקלטה זמינה לשעה הזאת, או שהספק לא ענה.' : 'הערוץ לא עולה כרגע. ייתכן שהוא לא משדר, או שהפורמט שלו לא מתאים לאייפון.');
}
const position = () => W.rec ? W.rec.start + (W.video.currentTime || 0) * 1000 : Date.now();
function jump(ms) {
  const t = position() + ms, { rec, video } = W;
  // Inside the open recording simply move; otherwise open the recording at the new time.
  if (rec && t >= rec.start && t < rec.end - 5000 && video.seekable.length && video.seekable.end(0) > (t - rec.start) / 1000 && /^(fs|flussonic|xc)/.test(W.c.catchup.mode)) { video.currentTime = (t - rec.start) / 1000; paintState(); } else at(t);
}
function paintState() {
  if (!W) return; const t = position(), text = W.rec ? `הקלטה · ${dayName(t)} ${clock(t)}` : W.c.kind === 'live' ? 'שידור חי' : 'וידאו לפי דרישה';
  if (W.shown !== text) { W.shown = text; W.state.className = W.rec ? 'state rec' : 'state'; W.state.replaceChildren(...[W.rec ? icon('history') : W.c.kind === 'live' ? h('i') : null].filter(Boolean), bdi(text)); }
  const p = during(W.guide, t), id = p ? p[0] : 0;
  if (W.prog !== id) {
    W.prog = id; W.title.hidden = !p;
    if (p) W.title.replaceChildren(h('b', null, bdi(p[2])), h('div.when', null, span(p)), p[3] ? h('p.note', null, bdi(p[3])) : '',
      W.c.catchup && !W.rec && starts(p) >= oldest(W.c) ? h('button.btn', { onclick: () => at(starts(p)) }, icon('history'), 'מתחילת התוכנית') : '');
    for (const b of W.archive.querySelectorAll('.show')) b.setAttribute('aria-current', String(b.time === id));
  }
  const hour = W.rec ? new Date(t).setMinutes(0, 0, 0) : 0;
  if (W.hour !== hour) { W.hour = hour; for (const b of W.archive.querySelectorAll('.slot')) b.setAttribute('aria-pressed', b.time === hour); }
}
function paint() {
  const c = W.c; W.shown = W.hour = W.prog = null;
  if (!c.catchup) { W.archive.replaceChildren(c.kind === 'live' ? h('p.note', { style: 'margin-top:22px' }, 'לערוץ הזה אין הקלטות אצל הספק.') : ''); return paintState(); }
  const j = (t, label, ms) => h('button', { 'aria-label': label, onclick: () => jump(ms) }, t, h('small', null, ms < 0 ? 'אחורה' : 'קדימה'));
  W.jump.replaceChildren(...(W.rec
    ? [h('div.jump', null, j('10 דק׳', '10 דקות אחורה', -600e3), j('30 שנ׳', '30 שניות אחורה', -30e3), j('30 שנ׳', '30 שניות קדימה', 30e3), j('10 דק׳', '10 דקות קדימה', 600e3)), h('div.nowbtns', null, h('button.btn', { onclick: live }, icon('tv'), 'חזרה לשידור חי'))]
    : [h('div.nowbtns', null, ...[[10, '10 דק׳ אחורה'], [30, '30 דק׳ אחורה'], [60, 'שעה אחורה']].map(([m, t]) => h('button.btn', { onclick: () => at(Date.now() - m * 60e3) }, t)))]));
  const days = Array.from({ length: c.catchup.days + 1 }, (_, n) => dayBack(n)).filter(d => d + 24 * HOUR > oldest(c));
  const day = days[W.day] ?? days[0], chips = h('div.chips.days', { role: 'group', 'aria-label': 'יום' }, days.map((d, i) => h('button.chip', { 'aria-pressed': d === day, onclick: () => { W.day = i; paint(); } }, dayName(d), h('small', null, new Date(d).toLocaleDateString('he', { day: 'numeric', month: 'numeric' })))));
  const parts = [['לילה', 0, 6], ['בוקר', 6, 12], ['צהריים', 12, 18], ['ערב', 18, 24]].map(([title, a, b]) => {
    const l = []; for (let hr = a; hr < b; hr++) { const t = new Date(day).setHours(hr, 0, 0, 0); if (new Date(t).getHours() === hr && t < Date.now() - 60e3 && t + HOUR > oldest(c)) { const s = h('button.slot', { onclick: () => { at(t); $('watch').scrollTo({ top: 0, behavior: 'smooth' }); } }, clock(t)); s.time = t; l.push(s); } }
    return l.length ? [h('h3', null, title), h('div.slots', null, l)] : [];
  });
  const time = h('input', { type: 'time', 'aria-label': 'שעה מדויקת' });
  const exact = h('div.exact', null, h('span', null, 'שעה מדויקת'), time, h('button.btn.main', { onclick: () => {
    if (!time.value) return toast('בוחרים שעה'); const [a, b] = time.value.split(':'), t = new Date(day).setHours(a, b, 0, 0);
    if (t > Date.now() - 90e3) return toast('השעה הזאת עוד לא שודרה'); if (t < oldest(c)) return toast('ההקלטה הזאת כבר נמחקה אצל הספק'); at(t); $('watch').scrollTo({ top: 0, behavior: 'smooth' });
  } }, 'ניגון'));
  // With a guide the day is a list of programmes; without one, or when asked for, it is a grid of hours.
  const shows = (W.guide ?? []).filter(p => ends(p) > Math.max(day, oldest(c)) && starts(p) < new Date(day).setHours(24, 0, 0, 0) && starts(p) < Date.now() && (starts(p) >= day || day === days.at(-1)));
  const list = h('div.shows', null, shows.map(p => {
    const play = h('button.go', { onclick: () => { at(starts(p)); $('watch').scrollTo({ top: 0, behavior: 'smooth' }); } }, h('time', null, clock(starts(p))), h('span.b', null, h('span.t', null, bdi(p[2])), ends(p) > Date.now() ? h('span.onair', null, 'משודרת עכשיו') : null), icon('play'));
    const b = h('div.show', null, play), text = p[3] && h('p.d', { hidden: true }, bdi(p[3]));
    if (text) { const more = h('button.more', { 'aria-expanded': 'false', 'aria-label': `תקציר: ${p[2]}`, onclick: () => { text.hidden = !text.hidden; more.setAttribute('aria-expanded', String(!text.hidden)); more.textContent = text.hidden ? 'תקציר' : 'הסתרה'; } }, 'תקציר'); b.append(more, text); }
    b.time = p[0]; return b;
  }));
  const named = shows.length > 0 && !byHour, late = shows.length > 0 && starts(shows[0]) - Math.max(day, oldest(c)) > 2 * HOUR;
  const mode = shows.length ? h('button.btn', { style: 'margin-top:12px', onclick: () => { byHour = !byHour; paint(); } }, icon(named ? 'clock' : 'list'), named ? 'בחירה לפי שעה' : 'בחירה לפי תוכנית')
    : W.guide ? h('p.note', { style: 'margin-top:12px' }, 'ליום הזה אין שמות תוכניות, אבל ההקלטות זמינות לפי שעה.') : null;
  const x = W.archive.querySelector('.chips')?.scrollLeft;
  W.archive.replaceChildren(h('h2', null, icon('history'), 'צפייה לאחור'), h('p.note', null, `${named ? 'בוחרים יום ותוכנית.' : 'בוחרים יום ושעה.'} נשמרים ${daysText(c.catchup.days)} לאחור.`), h('div', { style: 'height:8px' }), chips, ...(named ? [list, late ? h('p.note', { style: 'margin-top:10px' }, 'שעות מוקדמות יותר זמינות בבחירה לפי שעה.') : ''] : [mode && !shows.length ? mode : '', ...parts.flat()]), shows.length ? mode : '', exact);
  if (x !== undefined) chips.scrollLeft = x;
  paintState();
}
// Coming back from the lock screen or another app: a live channel must not continue from an old buffer.
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (W && !W.rec && W.c.kind === 'live' && W.video.paused && Date.now() - hiddenAt > 20000) live();
});

// ---- start ----
history.replaceState(view, '');
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
const last = store.get('active', null), fixed = lists.find(l => l.fixed && l.on);
open(fixed?.id ?? (enabled().some(l => l.id === last) ? last : next()));

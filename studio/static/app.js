// Scan Studio — interfaccia. Coordinate dei contorni: pixel della scansione a piena risoluzione.
'use strict';

// ------------------------------------------------------------ utilita'
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(c));
  return el;
}
const svg = s => h('span', { html: s, style: { display: 'contents' } });
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const qs = o => new URLSearchParams(o).toString();
const api = {
  async get(p, q) {
    const r = await fetch(`/api/${p}${q ? '?' + qs(q) : ''}`);
    const j = await r.json(); if (!r.ok) throw new Error(j.error || r.status); return j;
  },
  async post(p, body) {
    const r = await fetch(`/api/${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Studio': '1' }, body: JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error || r.status); e.status = r.status; e.body = j; throw e; }
    return j;
  },
};
function store(k, v) { try { if (v === undefined) return localStorage.getItem('studio.' + k); localStorage.setItem('studio.' + k, v); } catch (e) { return null; } }
const PREV_V = 2;      // alzare quando cambia il formato delle anteprime (2: PNG con trasparenza)
const bgCss = () => ({ white: '#fff', grey: '#8a8d91', dark: '#262a30', checker: 'repeating-conic-gradient(#e6e6e6 0% 25%, #fbfbfb 0% 50%) 0 0 / 16px 16px' }[S.bg] || 'linear-gradient(#eef4fb, #d6e4f3)');
const fmtSize = b => b > 1 << 20 ? (b / (1 << 20)).toFixed(1) + ' MB' : Math.round(b / 1024) + ' KB';
// il colore e' del pezzo (salvato con lui); quello per posizione solo se non ne ha ancora uno
const sheetColor = (sh, i) => sh?.color || COLORS[i % COLORS.length];
const COLORS = ['#3399ff', '#ff8c1a', '#2fb84f', '#c84ad0', '#e0b600', '#14b8c4', '#ff4d5e', '#7a6cff'];
const CMP_COLORS = { auto: '#00a2ff', classic: '#ff7a00', vision: '#d100d1', sam3: '#00b050' };

// ------------------------------------------------------------ icone (stile Vista, piccole)
const I = {
  addon: '<svg class="ico" viewBox="0 0 16 16"><defs><linearGradient id="ag" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9f0ff"/><stop offset="1" stop-color="#5aa7e6"/></linearGradient></defs><path d="M2 5.5h3.2a1.6 1.6 0 1 1 3.2 0H11.5v3a1.6 1.6 0 1 1 0 3.2V14.5H2z" fill="url(#ag)" stroke="#2f6aa8"/></svg>',
  folder: '<svg class="ico" viewBox="0 0 16 16"><defs><linearGradient id="vfb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fde49a"/><stop offset="1" stop-color="#e6b74f"/></linearGradient><linearGradient id="vff" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff0b8"/><stop offset="1" stop-color="#ecc160"/></linearGradient></defs><path d="M6 2.5h2.5l.7.8h3.8v11.2H6z" fill="url(#vfb)" stroke="#b8862a" stroke-width=".8" stroke-linejoin="round"/><path d="M3 4l3.5-1.6v12.4L3 15z" fill="url(#vff)" stroke="#b8862a" stroke-width=".8" stroke-linejoin="round"/><rect x="10.3" y="11" width="1.8" height="2.4" fill="#fff"/></svg>',
  folderBig: '<svg class="ico" viewBox="0 0 64 64"><defs><linearGradient id="vfB" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fde6a2"/><stop offset="1" stop-color="#ecc163"/></linearGradient><linearGradient id="vfF" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff1bd"/><stop offset=".6" stop-color="#f8da82"/><stop offset="1" stop-color="#eabf5e"/></linearGradient><linearGradient id="vfS" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#5c4313" stop-opacity=".35"/><stop offset="1" stop-color="#5c4313" stop-opacity="0"/></linearGradient><radialGradient id="vfG" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#000" stop-opacity=".25"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient><clipPath id="vfC"><path d="M16 9.5h33.6v49.6l-33.6 2z"/></clipPath></defs><ellipse cx="38" cy="60.5" rx="25" ry="2.4" fill="url(#vfG)"/><path d="M15 7.6q0-1.6 1.6-1.6h7.6l2 2.2h22.6q2 0 2 2V42h2.4q1 0 1 1v15.4q0 1-1 1.1l-36.6 2q-1.6.1-1.6-1.5z" fill="url(#vfB)" stroke="#c4952f" stroke-width=".8" stroke-linejoin="round"/><path d="M50.8 10.5V41.6" stroke="#b07f22" stroke-width="1" opacity=".55"/><g clip-path="url(#vfC)"><!--pages--><rect x="28" y="6" width="9" height="56" fill="url(#vfS)"/></g><rect x="52.2" y="46.5" width="2.2" height="9.5" rx=".4" fill="#fff" stroke="#d4c49e" stroke-width=".4"/><rect x="52.5" y="53" width="1.6" height="1.8" fill="#3d8fe0"/><path d="M14.2 8.4l13.6 5q1.2.4 1.2 1.6V39.5l-2.4 2.6v20.6q0 1.1-1.1.8L15 60.6q-.8-.2-.8-1.1z" fill="url(#vfF)" stroke="#c4952f" stroke-width=".8" stroke-linejoin="round"/><path d="M15.4 9.6v50" stroke="#e2b553" stroke-width=".5"/><path d="M16.3 10v50" stroke="#fff" stroke-width=".5" opacity=".6"/><path d="M15 9.2l12.7 4.7" stroke="#fff" stroke-width=".9" opacity=".85"/></svg>',
  pics: '<svg class="ico" viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="11" rx="1" fill="#e9f4ff" stroke="#3a6ea5"/><path d="M3 12l3.5-4 2.5 3 2-2 2.5 3z" fill="#2fa84f"/><circle cx="11" cy="5.5" r="1.4" fill="#ffc83d"/></svg>',
  tocut: '<svg class="ico" viewBox="0 0 16 16"><path d="M1.5 2.5h7l2 2v10h-9z" fill="#fff" stroke="#8a96a6"/><path d="M1.5 8.5h3.6" stroke="#c03030" stroke-width="1" stroke-dasharray="1.3 0.9"/><path d="M5 6.6L12.2 10.6" stroke="#6b7480" stroke-width="1.3" stroke-linecap="round"/><path d="M5 10.4L12.2 6.4" stroke="#9aa3ad" stroke-width="1.3" stroke-linecap="round"/><circle cx="9.2" cy="8.5" r=".7" fill="#333"/><circle cx="13.6" cy="5.6" r="1.5" fill="none" stroke="#c03030" stroke-width="1.2"/><circle cx="13.6" cy="11.4" r="1.5" fill="none" stroke="#c03030" stroke-width="1.2"/></svg>',
  cut: '<svg class="ico" viewBox="0 0 16 16"><circle cx="4" cy="12" r="2.3" fill="none" stroke="#c03030" stroke-width="1.4"/><circle cx="12" cy="12" r="2.3" fill="none" stroke="#c03030" stroke-width="1.4"/><path d="M5.5 10.5L12 2M10.5 10.5L4 2" stroke="#555" stroke-width="1.3"/></svg>',
  warn: '<svg class="ico" viewBox="0 0 16 16"><path d="M8 1.5l7 12.5H1z" fill="#ffd34d" stroke="#b58500"/><path d="M8 6v4" stroke="#333" stroke-width="1.6"/><circle cx="8" cy="12" r=".9" fill="#333"/></svg>',
  inbox: '<svg class="ico" viewBox="0 0 16 16"><path d="M1.5 9l2-6h9l2 6v4.5h-13z" fill="#dfeefe" stroke="#3a6ea5"/><path d="M1.5 9h4l1 2h3l1-2h4" fill="none" stroke="#3a6ea5"/></svg>',
  jobs: '<svg class="ico" viewBox="0 0 16 16"><rect x="1.5" y="3" width="13" height="10" rx="1" fill="#fff" stroke="#566d86"/><rect x="3" y="5" width="7" height="2" fill="#36b51a"/><rect x="3" y="9" width="10" height="2" fill="#9fd88f"/></svg>',
  scanner: '<img class="ico" src="scanner-icon.png" alt="">',
  script: '<svg class="ico" viewBox="0 0 16 16"><path d="M3 1.5h7l3 3v10H3z" fill="#fff" stroke="#566d86"/><path d="M5 7l-1.5 1.5L5 10M8 7l1.5 1.5L8 10" stroke="#2a72c9" fill="none"/></svg>',
  trash: '<svg class="ico" viewBox="0 0 16 16"><path d="M3.5 4.5h9l-.8 10h-7.4z" fill="#e6ebf1" stroke="#56677a"/><path d="M2 4.5h12M6 4.5V2.5h4v2M6.5 7v5.5M9.5 7v5.5" fill="none" stroke="#56677a"/></svg>',
  help: '<svg class="ico" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.5" fill="#e3f0fd" stroke="#2a72c9"/><path d="M6 6.2a2 2 0 1 1 2.8 1.8c-.6.3-.8.7-.8 1.3v.5" fill="none" stroke="#2a72c9" stroke-width="1.4"/><circle cx="8" cy="12" r=".9" fill="#2a72c9"/></svg>',
  text: '<svg class="ico" viewBox="0 0 16 16"><path d="M3 1.5h7l3 3v10H3z" fill="#fff" stroke="#566d86"/><path d="M5 6h6M5 8.5h6M5 11h4" stroke="#8a96a6"/></svg>',
  gear: '<svg class="ico" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5" fill="#cfd8e3" stroke="#56677a" stroke-width="2" stroke-dasharray="2 1.4"/><circle cx="8" cy="8" r="2" fill="#fff" stroke="#56677a"/></svg>',
  claude: '<svg viewBox="0 0 16 16"><path d="M8 1l1.6 4.6L14 4l-3 3.6L15 9l-4.6.6L11 15 8 11.2 5 15l.6-5.4L1 9l4-1.4L2 4l4.4 1.6z" fill="#e8835a" stroke="#fff" stroke-width=".6"/></svg>',
  // strumenti
  t_select: '<svg viewBox="0 0 16 16"><path d="M3 1.5v12l3-3 2 4.5 2-1-2-4.3h4.2z" fill="#fff" stroke="#000"/></svg>',
  t_points: '<svg viewBox="0 0 16 16"><path d="M2 12L6 3l8 4-5 7z" fill="none" stroke="#1f6fd0" stroke-width="1.2"/><rect x="0.5" y="10.5" width="3" height="3" fill="#fff" stroke="#000"/><rect x="4.5" y="1.5" width="3" height="3" fill="#fff" stroke="#000"/><rect x="12.5" y="5.5" width="3" height="3" fill="#1f6fd0" stroke="#000"/><rect x="7.5" y="12.5" width="3" height="3" fill="#fff" stroke="#000"/></svg>',
  t_lasso_add: '<svg viewBox="0 0 16 16"><path d="M8 2C3 2 1.5 5 2.5 7s5 2.5 8 1.5S14 4 8 2z" fill="#d6f5d6" stroke="#1e8a1e" stroke-dasharray="2 1"/><path d="M4 8c-1 2 0 4 2 5" fill="none" stroke="#333"/><path d="M11 10v5M8.5 12.5h5" stroke="#1e8a1e" stroke-width="1.8"/></svg>',
  t_lasso_sub: '<svg viewBox="0 0 16 16"><path d="M8 2C3 2 1.5 5 2.5 7s5 2.5 8 1.5S14 4 8 2z" fill="#fde0e0" stroke="#c22" stroke-dasharray="2 1"/><path d="M4 8c-1 2 0 4 2 5" fill="none" stroke="#333"/><path d="M8.5 12.5h5" stroke="#c22" stroke-width="1.8"/></svg>',
  t_brush_add: '<svg viewBox="0 0 16 16"><path d="M13.5 1.5L7 8l1.5 1.5L15 3z" fill="#c8a165" stroke="#6b4b18"/><path d="M6.5 8.5c-2 0-3 1.5-3 3 0 1-1 2-2.5 2.5 3 .5 6-.5 7-3z" fill="#2fb84f" stroke="#1a6b2c"/></svg>',
  t_brush_sub: '<svg viewBox="0 0 16 16"><path d="M9 2l5 5-6.5 6.5H4.5L2 11z" fill="#f7b6c2" stroke="#9b3048"/><path d="M5.5 7.5l5 5" stroke="#9b3048"/><path d="M4.5 13.5H14" stroke="#555"/></svg>',
  t_poly: '<svg viewBox="0 0 16 16"><path d="M2 13L4 3l7 1 3 6-5 4z" fill="#dbeeff" stroke="#1f6fd0"/><circle cx="2" cy="13" r="1.3" fill="#000"/><circle cx="4" cy="3" r="1.3" fill="#000"/><circle cx="11" cy="4" r="1.3" fill="#000"/></svg>',
  t_text: '<svg viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="11" fill="#fff" stroke="#4a6a8a" stroke-dasharray="2 1.5"/><path d="M5 5.5h6M8 5.5v6" stroke="#1e3287" stroke-width="1.6" fill="none"/></svg>',
  t_box: '<svg viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="10" fill="none" stroke="#000" stroke-dasharray="2 1.2"/><path d="M8 5.5l.9 1.8 2 .3-1.4 1.4.3 2L8 10.1 6.2 11l.3-2-1.4-1.4 2-.3z" fill="#ffb400" stroke="#9c6b00" stroke-width=".5"/></svg>',
  t_rect: '<svg viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="10" fill="#dbeeff" stroke="#000" stroke-dasharray="2 1.2"/></svg>',
  t_wand: '<svg viewBox="0 0 16 16"><path d="M2 14L10 6" stroke="#444" stroke-width="2.2" stroke-linecap="round"/><path d="M2 14L8.5 7.5" stroke="#d9d9d9" stroke-width="1"/><path d="M12 1l.7 1.8L14.5 3l-1.6 1 .4 1.9L12 5l-1.3.9.4-1.9-1.6-1 1.8-.2z" fill="#ffd21f" stroke="#a87b00" stroke-width=".5"/><circle cx="14" cy="8" r=".8" fill="#ffd21f"/><circle cx="8" cy="2" r=".7" fill="#ffd21f"/></svg>',
  t_sam: '<svg viewBox="0 0 16 16"><path d="M8 1.5l1.2 3.3 3.3-1.2-1.2 3.3 3.2 1.1-3.2 1.1 1.2 3.3-3.3-1.2L8 14.5l-1.2-3.3-3.3 1.2 1.2-3.3L1.5 8l3.2-1.1-1.2-3.3 3.3 1.2z" fill="#7b5cff" stroke="#3b2a99" stroke-width=".6"/><circle cx="8" cy="8" r="2" fill="#fff"/></svg>',
  t_hand: '<svg viewBox="0 0 16 16"><path d="M5 14c-1.5-1.5-3-4-3-5s1-1 1.5-.5L5 10V3.5c0-1 1.5-1 1.5 0V8V2.5c0-1 1.5-1 1.5 0V8V3c0-1 1.5-1 1.5 0v5.5V5c0-1 1.5-1 1.5 0v5c0 2-1 4-2 4z" fill="#fff" stroke="#000" stroke-width=".9"/></svg>',
  // barra in basso
  prev: '<svg viewBox="0 0 18 18"><path d="M11.5 4L6 9l5.5 5z" fill="#fff"/></svg>',
  next: '<svg viewBox="0 0 18 18"><path d="M6.5 4L12 9l-5.5 5z" fill="#fff"/></svg>',
  orb_cut: '<svg viewBox="0 0 20 20"><path d="M4 15l3-3M16 15l-3-3" stroke="#fff" stroke-width="1.6"/><circle cx="4.5" cy="15.5" r="2.5" fill="none" stroke="#fff" stroke-width="1.6"/><circle cx="15.5" cy="15.5" r="2.5" fill="none" stroke="#fff" stroke-width="1.6"/><path d="M7 12L14 2M13 12L6 2" stroke="#fff" stroke-width="1.6"/></svg>',
  orb_open: '<svg viewBox="0 0 20 20"><path d="M6 3l10 7-10 7z" fill="#fff"/></svg>',
  orb_scan: '<svg viewBox="0 0 20 20"><rect x="2" y="12.5" width="16" height="4.5" rx="1.2" fill="none" stroke="#fff" stroke-width="1.6"/><path d="M5 12.5V5.5a1 1 0 011-1h5.5L14.5 7v5.5" fill="none" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/><path d="M3 9.5h14" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>',
  zin: '<svg viewBox="0 0 18 18"><circle cx="7.5" cy="7.5" r="5" fill="none" stroke="#fff" stroke-width="1.6"/><path d="M11 11l5 5M5 7.5h5M7.5 5v5" stroke="#fff" stroke-width="1.6"/></svg>',
  pprev: '<svg viewBox="0 0 18 18"><path d="M4 4h2v10H4z" fill="#fff"/><path d="M14 4L7 9l7 5z" fill="#fff"/></svg>',
  pnext: '<svg viewBox="0 0 18 18"><path d="M12 4h2v10h-2z" fill="#fff"/><path d="M4 4l7 5-7 5z" fill="#fff"/></svg>',
  shuffle: '<svg viewBox="0 0 18 18"><path d="M2 5h3l6 8h4M2 13h3l6-8h4" fill="none" stroke="#fff" stroke-width="1.5"/><path d="M13 3l3 2-3 2zM13 11l3 2-3 2z" fill="#fff"/></svg>',
  tzin: '<svg class="ico" viewBox="0 0 16 16"><circle cx="6.5" cy="6.5" r="4.5" fill="#fff" stroke="#3a6ea5" stroke-width="1.4"/><path d="M10 10l4.5 4.5" stroke="#3a6ea5" stroke-width="1.8"/><path d="M4 6.5h5M6.5 4v5" stroke="#3a6ea5" stroke-width="1.3"/></svg>',
  tzout: '<svg class="ico" viewBox="0 0 16 16"><circle cx="6.5" cy="6.5" r="4.5" fill="#fff" stroke="#3a6ea5" stroke-width="1.4"/><path d="M10 10l4.5 4.5" stroke="#3a6ea5" stroke-width="1.8"/><path d="M4 6.5h5" stroke="#3a6ea5" stroke-width="1.3"/></svg>',
  zout: '<svg viewBox="0 0 18 18"><circle cx="7.5" cy="7.5" r="5" fill="none" stroke="#fff" stroke-width="1.6"/><path d="M11 11l5 5M5 7.5h5" stroke="#fff" stroke-width="1.6"/></svg>',
  fit: '<svg viewBox="0 0 18 18"><path d="M2 6V2h4M12 2h4v4M16 12v4h-4M6 16H2v-4" fill="none" stroke="#fff" stroke-width="1.6"/></svg>',
  undo: '<svg viewBox="0 0 18 18"><path d="M6 4L2 8l4 4" fill="none" stroke="#fff" stroke-width="1.6"/><path d="M2 8h9a4.5 4.5 0 010 9H8" fill="none" stroke="#fff" stroke-width="1.6"/></svg>',
  back: '<svg viewBox="0 0 18 18"><path d="M15 9H4M8 5L4 9l4 4" fill="none" stroke="#fff" stroke-width="1.8"/></svg>',
  fwd: '<svg viewBox="0 0 18 18"><path d="M3 9h11M10 5l4 4-4 4" fill="none" stroke="#fff" stroke-width="1.8"/></svg>',
  redo: '<svg viewBox="0 0 18 18"><path d="M12 4l4 4-4 4" fill="none" stroke="#fff" stroke-width="1.6"/><path d="M16 8H7a4.5 4.5 0 000 9h3" fill="none" stroke="#fff" stroke-width="1.6"/></svg>',
};

// ------------------------------------------------------------ stato
const S = {
  root: '', tree: [], dir: 'originals', items: [], sel: new Set(), anchor: null, filter: '',
  view: 'gallery', rel: null, info: null, st: null, names: {}, engines: [], settings: {},
  engine: 'auto', params: {}, tool: 'select', selSheet: null, brushMM: 1.5, showCut: true,
  mode: 'add', wandTol: 14, wandContig: true, bg: store('bg') || 'blue',
  loupe: store('loupe') === '1', densShut: store('densshut') === '1', loupeZoom: +(store('loupez') || 8), densR: +(store('densr') || 1), histLog: false, sam: null,
  compare: null, hist: [], fut: [], open: new Set(['originals']), jobs: [], chat: null,
};

S._primary = null; S.selSet = new Set();
Object.defineProperty(S, 'selSheet', { get() { return S._primary; }, set(v) { S._primary = v; S.selSet = new Set(v ? [v] : []); } });
const isSel = id => S.selSet.has(id);
const selSheets = () => (S.st?.sheets || []).filter(s => S.selSet.has(s.id));
function toggleSel(id) {
  if (S.selSet.has(id)) { S.selSet.delete(id); S._primary = [...S.selSet].pop() || null; }
  else { S.selSet.add(id); S._primary = id; }
}
function selectIds(ids, add) {
  if (!add) S.selSet = new Set();
  if (S.focus && S.focus.src === S.rel) ids = ids.filter(i => i === S.focus.part);    // ritocco dal taglio: solo la sua parte
  ids.forEach(i => S.selSet.add(i));
  S._primary = ids.length ? ids[ids.length - 1] : ([...S.selSet].pop() || null);
}

// ------------------------------------------------------------ (i): spiegazioni
let tipEl = null;
function hideTip() { if (tipEl) { tipEl.remove(); tipEl = null; } }
function info(text) {
  const b = h('span', { class: 'info', tabindex: 0, 'aria-label': 'More information' }, 'i');
  const show = () => {
    hideTip();
    const r = b.getBoundingClientRect();
    tipEl = h('div', { class: 'balloon' }, h('div', { class: 'bt' }, h('span', { class: 'info big' }, 'i'), ' ', text));
    document.body.append(tipEl);
    const w = tipEl.offsetWidth, hgt = tipEl.offsetHeight;
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - 28));
    const below = r.bottom + hgt + 14 < window.innerHeight;
    tipEl.style.left = left + 'px'; tipEl.style.top = (below ? r.bottom + 10 : r.top - hgt - 10) + 'px';
    tipEl.classList.add(below ? 'down' : 'up'); tipEl.style.setProperty('--ax', (r.left + r.width / 2 - left - 7) + 'px');
  };
  b.addEventListener('mouseenter', show); b.addEventListener('focus', show);
  b.addEventListener('mouseleave', hideTip); b.addEventListener('blur', hideTip);
  b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); tipEl ? hideTip() : show(); });
  return b;
}
const TIPS = {
  brush: 'Brush size in millimetres on the paper (not screen pixels). In Add mode it paints sheet in, in Cut mode it erases. [ and ] change it.',
  wand: 'Magic wand tolerance, per colour channel, like Photoshop: a click selects every pixel within this many levels of the clicked colour. The automatic cut uses about 13-15. Raise it if the wand stops at shadows, lower it if it leaks into the paper.',
  contig: 'Contiguous: only pixels connected to the click. Off: the same colour anywhere on the scan (e.g. every bit of lid showing through holes).',
  cutview: 'Darkens what will be cut away. Zoomed in, it shows the exact final edge pixel by pixel, not the simplified outline. O toggles it.',
  modes: 'What lasso, rectangle and wand do, like Photoshop: □ New makes a separate sheet from the selection (e.g. only the ink: wand with contig. off, click a black line), + adds to the sheet, − cuts away, ∩ keeps only the overlap (e.g. only the ink inside this page). While clicking: ⇧ adds, ⌥ cuts, ⇧⌥ intersects. X swaps + and −.',
  hist: 'How many pixels have each lightness (grey) and each R, G, B value. The dashed line is the background colour the automatic cut found (lid, card, table…). Read-only; click to switch linear/log.',
  template: 'How cuts are named: {batch} {stem} {sheet} (" a", " b"…) {letter} {n} {label} {date} {engine}. A / makes subfolders.',
  densit: 'Values of the real scan pixel under the cursor (or the 3×3 / 5×5 average, View menu). "vs background" is the colour distance from the background the automatic cut found (lid, card, table…); under the tolerance the pixel counts as background, above it as foreground.',
};

// ------------------------------------------------------------ menu a tendina
let openMenu = null;
function closeMenu() { if (openMenu) { openMenu.el.remove(); openMenu.btn.classList.remove('open'); openMenu = null; } }
function menu(btn, items) {
  if (openMenu && openMenu.btn === btn) return closeMenu();
  closeMenu();
  const r = btn.getBoundingClientRect();
  const el = h('div', { class: 'menu', style: { left: r.left + 'px', top: r.bottom + 1 + 'px' } },
    items.map(it => it === '-' ? h('div', { class: 'sep' }) :
      h('div', { class: 'mi' + (it.disabled ? ' disabled' : ''), title: it.title || null, onclick: () => { closeMenu(); it.do && it.do(); } },
        it.check ? h('span', { class: 'ck' }, '✓') : null, it.label, it.kbd ? h('span', { class: 'kbd' }, it.kbd) : null,
        it.note ? h('div', { class: 'mnote' }, it.note) : null)));
  document.body.append(el);
  btn.classList.add('open');
  openMenu = { el, btn };
}
document.addEventListener('mousedown', e => { if (openMenu && !openMenu.el.contains(e.target) && !openMenu.btn.contains(e.target)) closeMenu(); });

// ------------------------------------------------------------ barra comandi
function cmd(label, onclick, opts = {}) {
  const b = h('div', { class: 'cmd' + (opts.disabled ? ' disabled' : ''), title: opts.title || null },
    opts.icon ? svg(opts.icon) : null, label, opts.menu ? h('span', { class: 'arrow' }, '▼') : null);
  b.addEventListener('click', () => opts.menu ? menu(b, opts.menu()) : onclick && onclick());
  return b;
}
function renderCmdbar() {
  const bar = $('#cmdbar'); bar.innerHTML = '';
  const ed = S.view === 'editor';
  bar.append(
    cmd('File', null, { menu: () => [
      { label: 'Show in Finder', do: () => api.post('open', { what: 'finder', rel: S.rel || batchCtx().rels[0] }) , disabled: !S.rel && !batchCtx().rels.length },
      { label: 'Open scans folder', do: () => api.post('open', { what: 'finder' }) },
      { label: 'Next source to cut', do: () => nextToCut(), kbd: '⌘J', note: 'Opens the oldest source with no cut yet; again for the one after. The sidebar’s To cut lists them all.' },
      { label: 'Import folders…', do: importFoldersDialog, note: 'Folders the studio watches while it is open, like Eagle’s Auto-Import: new images come into the library.' },
      '-',
      { label: 'Settings…', do: settingsDialog, kbd: '⌘,' },
      { label: 'Reload', do: () => location.reload(), kbd: '⌘R' },
    ] }),
    cmd('Detect', null, { title: 'Find the sheets with an engine', menu: () => [
      ...S.engines.map(e => ({ label: e.name + (e.available ? '' : ' (not installed)'), check: S.engine === e.id, disabled: !e.available,
        do: () => { S.engine = e.id; renderSide(); if (ed) detect(); else if (batchCtx().rels.length) batch(false); else status(`${e.name} chosen: select sources to detect`); } })),
      // le azioni proprie del motore scelto (SAM 3: cosa cercare, lo strumento clic); gli altri motori le hanno nel pannello
      ...(S.engine === 'sam3' && S.engines.find(e => e.id === 'sam3')?.available ? ['-',
        { label: `Look for: “${samParams().prompt}”…`, do: samPromptDialog },
        { label: 'Add more (keep the parts there)', disabled: !ed, do: () => detect(null, 'sam3', true) },
        { label: 'Click or box tool: pick objects', kbd: 'S', disabled: !ed, do: () => setTool('sam') }] : []),
      '-', { label: 'Compare engines', check: !!S.compare, disabled: !ed, do: toggleCompare, kbd: 'C' },
      { label: 'Free memory (unload SAM 3, background and reading models)', do: () => api.post('sam_unload').then(() => { S.samLoaded = false; status('Models unloaded; they load again on next use'); }),
        note: 'Models run in their own process and unload by themselves after a few idle minutes.' },
    ] }),
    cmd('View', null, { menu: () => [
      ...[['blue', 'Light blue background'], ['white', 'White background'], ['grey', 'Grey background'], ['dark', 'Dark background'], ['checker', 'Checkerboard']].map(([b, l]) => ({ label: l, check: S.bg === b, do: () => setBg(b) })),
      '-', { label: 'Image only (hide parts, shading and boxes)', check: !!S.plain, disabled: !ed, kbd: 'Y', do: togglePlain },
      { label: 'Cut view', check: S.showCut, disabled: !ed, kbd: 'O', do: () => { S.showCut = !S.showCut; const cb = $('#cutview'); if (cb) cb.checked = S.showCut; requestTile(); draw(); } },
      { label: 'Compare engines', check: !!S.compare, disabled: !ed, kbd: 'C', do: toggleCompare },
      '-', { label: 'Loupe', check: S.loupe, kbd: 'G', do: () => { S.loupe = !S.loupe; store('loupe', S.loupe ? '1' : '0'); loupeDraw(); } },
      ...[4, 8, 16].map(z => ({ label: `   Loupe ${z}:1`, check: S.loupeZoom === z, do: () => { S.loupeZoom = z; store('loupez', z); } })),
      ...[[0, 'Densitometer: single pixel'], [1, 'Densitometer: 3×3 average'], [2, 'Densitometer: 5×5 average']].map(([r, l]) => ({ label: l, check: S.densR === r, do: () => { S.densR = r; store('densr', r); } })),
      '-', { label: 'Fit', disabled: !ed, kbd: '⌘0', do: fit }, { label: 'Actual pixels', disabled: !ed, kbd: '⌘1', do: actual },
      '-', { label: 'Sidebar', check: store('navhide') !== '1', kbd: '⌥⌘1', do: () => togglePane('navhide') },
      { label: 'Right pane', check: store('sidehide') !== '1', kbd: '⌥⌘2', do: () => togglePane('sidehide') },
      { label: 'Reset pane sizes', do: () => { store('navw', ''); store('sidew', ''); store('navhide', ''); store('sidehide', ''); applyPaneSizes(); } },
    ] }),
    cmd('Fix', null, { title: 'Corrections that change pixels: always a separate copy, never the source or its cuts', menu: () => [
      { label: 'About “fake pixels”…', do: fakePixelsDialog, note: 'Why these make extra copies and the rest of the studio never changes a pixel.' },
      '-',
      { label: 'Descreen (moiré on printed paper)', disabled: true, note: 'Coming. Notch filter on the image spectrum (FFT), like pro descreening. Saves a separate copy · fake pixels.' },
      { label: 'Levels and contrast', disabled: true, note: 'Coming. Curves on 16-bit data (48-bit scans via SANE). Saves a separate copy · fake pixels.' },
      { label: 'Noise and grain reduction', disabled: true, note: 'Coming. BM3D, a top-quality denoiser. Saves a separate copy · fake pixels.' },
      '-',
      { label: 'Dust and scratch removal', disabled: true, note: 'Not available: the LiDE 400 has no infrared channel, so dust cannot be told apart from ink. Software removal paints invented pixels over every speck.' },
    ] }),
    cmd('Text', null, { title: 'Read the writing on sheets and cuts (OCR)', menu: () => {
      const sel = ed ? selSheets() : [], picked = ed ? [] : batchCtx().rels, docs = picked.filter(r => !r.startsWith('cut/')), cuts = picked.filter(r => r.startsWith('cut/'));
      return [
        { label: 'Show text pane', kbd: 'T', check: !!S.textPane, disabled: !ed, do: () => toggleTextPane() },
        { label: 'Text side by side with the scan', check: !!S.textView, disabled: !ed, do: () => toggleTextView(), note: 'Each text where it is on the page, in its selection’s colour. Zoom and scroll move both.' },
        '-',
        { label: `Read text of the selected sheet${sel.length > 1 ? 's' : ''} (${sel.length})`, disabled: !ed || !sel.length, do: () => ocrSheets(sel), note: 'Apple Vision, on this Mac. The text appears under the sheet, editable, and goes into its cut and follows every correction.' },
        { label: `Read text of all sheets (${ed ? S.st?.sheets.length || 0 : 0})`, disabled: !ed || !S.st?.sheets.length, do: () => ocrSheets(S.st.sheets) },
        { label: ed ? 'Read the whole scan' : `Read the whole document${docs.length > 1 ? 's' : ''} (${docs.length})`, disabled: ed ? false : !docs.length, do: () => ed ? readWholeScan() : readDocs(docs), note: 'Every word on the page, shown in a reader. Sources are never changed.' },
        { label: `Read into the cut files (${cuts.length})`, disabled: ed || !cuts.length, do: () => readDocs(cuts, true), note: 'Also writes the text into each file’s description (XMP, IPTC, EXIF).' },
        '-',
        { label: 'Read text of the selection…', disabled: !batchCtx().rels.length && !(S.view === 'library' && LIB.mode === 'cutouts' && (LIB.cuts || []).length), do: () => S.view === 'library' && LIB.mode === 'cutouts' ? libReadCuts() : readFromCtx(batchCtx()), note: 'Choose the reader for this job, and whether to read only what has no text yet.' },
        { label: 'Read text automatically when cutting', check: !!S.settings?.ocr_on_export, do: async () => { S.settings = await api.post('settings', { ocr_on_export: !S.settings.ocr_on_export }); } },
        { label: 'Text settings…', do: textSettings, note: 'Default reader, reading each new cut (and with which reader), model memory.' },
        { label: 'Where the text is stored…', do: () => showHelpTopic('text/where-it-is-stored') },
      ];
    } }),
    cmd('Outputs', null, { title: 'What the library gives to other tools: text for nvim and LaTeX, files, the archive site', menu: () => [
      { label: 'Transcriptions for nvim…', do: journalDialog, note: 'One Markdown (or LaTeX) file per cut, by date, read-only; rewritten whenever a text changes.' },
      { label: 'Show the transcriptions folder', do: () => api.post('library/journal', { reveal: true }).then(r => r.error && status('Choose a folder first')) },
      '-',
      { label: 'Export cuts in folders…', do: exportCutsDialog, note: 'A copy of the cuts in a folder of your choice, by place (box and folder), by series, or all together. Same bytes, never over another file.' },
      '-',
      { label: 'Searchable PDF', disabled: true, note: 'Coming: the cut with its text laid over it, selectable.' },
      { label: 'Archive site (Directus)…', do: archiveDialog, note: 'Connect your archive with a read-only token: Scan Studio sees what is already there, never writes.' },
    ] }),
    cmd('Cut', () => ed ? doExport() : (c => c.edited.length ? exportMany(c.edited) : status(c.rels.length ? 'These sources have no parts yet: Detect first (or Batch › Detect + cut)' : 'Select sources first'))(batchCtx()), { disabled: ed && !S.st?.sheets.length, title: 'Cut: save the cuts of the parts (⌘S). After that they follow every change of their part.' }),
    cmd('Batch', null, { menu: () => { if (S.view === 'library' && LIB.mode === 'cutouts') { const cs = libPickedCuts(false); return [
      { label: cs.length ? `${cs.length} cut${cs.length > 1 ? 's' : ''} selected` : 'Select cuts (⌘-click, ⇧-click, ⌘A)', disabled: true }, ...cutBatchActions(cs), '-', { label: 'Jobs…', do: () => go('jobs') }]; }
      const c = batchCtx(), n = c.rels.length; return [
      { label: n ? `${n} source${n > 1 ? 's' : ''} selected` : 'Select sources in a gallery or in Library › Sources', disabled: true },
      ...batchActions(c),
      ...(S.view === 'gallery' ? ['-', { label: 'Detect and cut the whole folder', do: () => { selectAll(); batch(true); } }] : []),
      '-', { label: 'Jobs…', do: () => go('jobs') },
    ]; } }),
    cmd('Scripts', null, { menu: () => [
      ...S.engines.filter(e => e.kind === 'script').map(e => ({ label: e.name, check: S.engine === e.id, do: () => { S.engine = e.id; renderSide(); } })),
      S.engines.some(e => e.kind === 'script') ? '-' : null,
      { label: 'Scripts folder…', do: () => go('scripts') },
    ].filter(Boolean) }),
    cmd('Scanner', null, { icon: I.scanner, menu: () => [
      { label: 'Canon IJ Scan Utility', do: () => api.post('open', { what: 'canon' }) },
      { label: 'Image Capture', do: () => api.post('open', { what: 'imagecapture' }) },
      { label: 'Run the scan agent now', do: () => api.post('open', { what: 'kick' }).then(() => status('Agent started')) },
      '-', { label: 'Scanners…', do: () => go('scanners') },
    ] }),
    h('div', { class: 'grow' }),
    cmd('Ask', () => toggleChat(), { icon: I.claude, title: 'Ask Claude, or give it a job' }),
    searchBox(),
  );
}
// ------------------------------------------------------------ libreria (catalogo): oggetti, viste, zone, testo
// Ramo `library`: accanto alle cartelle. Ogni oggetto ha le sue viste (file: originale, retro, copie
// ritoccate in Affinity & co.), le zone (fogli, aree) con il loro testo, e la sua storia.
const LIB = { info: null, items: [], q: '', sel: null, detail: null, editors: null, mode: store('libmode') || 'objects', cut: null,
  sort: store('libsort') || 'added', dpi: store('libdpi') || '', picks: new Set() };
// ordinare e filtrare per risoluzione: dpi del file, o pixel
const LIB_SORTS = { added: 'Newest', name: 'Name', dpi: 'Resolution (dpi)', px: 'Pixel size' };
function libArrange(list) {
  const lo = { '': 0, '300': 300, '600': 600, '1200': 1200 }[LIB.dpi] ?? 0, under = LIB.dpi === '<300';
  let out = list.filter(x => under ? (x.dpi || 0) < 299 : (x.dpi || 0) >= lo - 1);
  const key = { added: x => -(Date.parse(x.added || x.date || 0) || 0), name: x => (x.title || x.name || '').toLowerCase(),
    dpi: x => -(x.dpi || 0), px: x => -((x.width || 0) * (x.height || 0)) }[LIB.sort];
  return out.slice().sort((a, b) => { const p = key(a), q = key(b); return p < q ? -1 : p > q ? 1 : 0; });
}
function libSortBar() {
  return h('span', { class: 'libsort' },
    h('select', { title: 'Sort', onchange: e => { LIB.sort = e.target.value; store('libsort', LIB.sort); libLoad(); } }, Object.entries(LIB_SORTS).map(([k, l]) => h('option', { value: k, selected: LIB.sort === k }, l))),
    h('select', { title: 'Filter by resolution', onchange: e => { LIB.dpi = e.target.value; store('libdpi', LIB.dpi); libLoad(); } },
      [['', 'Any dpi'], ['300', '≥ 300 dpi'], ['600', '≥ 600 dpi'], ['1200', '≥ 1200 dpi'], ['<300', '< 300 dpi']].map(([v, l]) => h('option', { value: v, selected: LIB.dpi === v }, l))));
}
// una serie o un posto della libreria, come una cartella: un clic la apre (da qualunque pagina), e la scheda e
// "indietro" la ricordano. Un altro clic sulla stessa, mentre e' aperta, torna a tutte le fonti
async function openLib(kind, uuid) {
  const shown = S.view === 'library' && (kind === 'series' ? LIB.series : LIB.place) === uuid;
  if (kind === 'series') { LIB.series = shown ? null : uuid; LIB.place = null; } else { LIB.place = shown ? null : uuid; LIB.series = null; }
  if (['texts', 'trash'].includes(LIB.mode)) LIB.mode = 'cutouts';
  store('libmode', LIB.mode);
  await go('library', shown ? 'view:library' : kind + ':' + uuid); renderNav();
}
// Sources, Cuts, Texts, Trash nella barra laterale: tutta la libreria (via il filtro di serie o posto)
// la stessa vista, senza perdere la serie o il posto aperto (il selettore nella barra della libreria)
function libSwitchMode(m) { if (m === LIB.mode) return; LIB.mode = m; store('libmode', m); LIB.cut = null; LIB.picks = new Set(); LIB.anchor = null; LIB.sel = null; LIB.detail = null; renderLibrary(); renderNav(); renderSide(); }
const LIB_MODE_NAMES = { objects: 'Sources', cutouts: 'Cuts', texts: 'Texts', trash: 'Trash' };
function libMode(m) { LIB.mode = m; store('libmode', m); LIB.cut = null; LIB.uncut = false; LIB.picks = new Set(); LIB.anchor = null; LIB.series = null; LIB.place = null; if (S.view === 'library') renderLibrary(); else go('library'); renderNav(); }
async function renderLibrary() {
  const main = $('#main'); main.innerHTML = '';
  main.append(h('div', { class: 'muted', style: { padding: '24px' } }, 'Loading the library…'));   // mai una pagina vuota
  const seq = LIB.renderSeq = (LIB.renderSeq || 0) + 1;      // due chiamate vicine: solo l'ultima disegna
  LIB.info = await api.get('library').catch(() => null);
  LIB.seriesList = await api.get('library/series').catch(() => []);
  await libPlaces(); renderNav(); renderTabs();
  if (S.view !== 'library' || seq !== LIB.renderSeq) return;
  main.innerHTML = '';
  const head = h('div', { class: 'libhead' });
  const where = LIB.place ? (LIB.places || []).find(p => p.uuid === LIB.place)?.name : LIB.series ? (LIB.seriesList || []).find(x => (x.uuid || 'none') === LIB.series)?.name || 'No series' : null;
  main.append(addressBar(null, null, 'Library · ' + (where ? where + ' · ' : '') + (LIB_MODE_NAMES[LIB.mode] || LIB.mode)), head);
  if (!LIB.info?.exists) {
    head.append(h('div', { class: 'libempty' },
      h('div', { class: 'big' }, 'No library yet'),
      h('div', { class: 'muted' }, `A library is an archive of your scans: each source with its parts, cuts, texts and history, searchable. Sources stay where they are. It will be created at ${LIB.info?.path || ''}.`),
      h('button', { class: 'btn default', onclick: libImport }, 'Create it from the scans folder')));
    return renderSide();
  }
  const search = h('input', { class: 'search', placeholder: LIB.mode === 'texts' ? 'Search the texts…' : 'Search the library (text, titles, labels)…', value: LIB.q,
    oninput: e => { LIB.q = e.target.value; clearTimeout(LIB.t); LIB.t = setTimeout(libLoad, 200); } });
  // il filtro in vigore (una serie, un posto) si vede qui, con la via per toglierlo
  const flt = LIB.uncut && LIB.mode === 'objects' ? null : LIB.place ? ['place', (LIB.places || []).find(p => p.uuid === LIB.place)?.name] : LIB.series ? ['series', (LIB.seriesList || []).find(x => (x.uuid || 'none') === LIB.series)?.name || 'No series'] : null;
  head.append(h('div', { class: 'libbar' }, h('b', {}, LIB.info.name),
    h('span', { class: 'muted' }, ` · ${LIB.info.items} sources · ${LIB.info.cutouts} cuts · ${LIB.info.texts} texts · ${LIB.info.edits} edited copies`),
    h('div', { class: 'segs libsegs', title: 'What this view shows; a series or a place stays open' }, [['objects', 'Sources'], ['cutouts', 'Cuts'], ['texts', 'Texts']].map(([m, l]) =>
      h('div', { class: 'seg' + (LIB.mode === m ? ' on' : ''), onclick: () => libSwitchMode(m) }, l))),
    LIB.uncut && LIB.mode === 'objects' ? h('span', { class: 'libflt', title: 'Only sources with no cut yet. Click to show all sources', onclick: () => { LIB.uncut = false; renderLibrary(); renderNav(); } }, 'not cut yet ×') : null,
    flt ? h('span', { class: 'libflt', title: 'Only this ' + flt[0] + ' is shown. Click to show the whole library' , onclick: () => { LIB.series = null; LIB.place = null; renderLibrary(); } }, `${flt[0]}: ${flt[1]} ×`) : null,
    h('div', { class: 'grow' }), LIB.mode !== 'texts' ? zoomBtns() : null, LIB.mode !== 'texts' ? libSortBar() : null, search,
    LIB.mode === 'cutouts' ? h('button', { class: 'btn small default', id: 'libread', title: 'Read the text of the selected cuts (or all shown), one job', onclick: libReadCuts }, 'Read text') : null,
    h('button', { class: 'btn small', title: 'Add new scans from the scans folder (nothing is copied, nothing duplicated)', onclick: libImport }, 'Update from folder'),
    LIB.info.packed ? null : h('button', { class: 'btn small', title: 'Move the sources and cuts inside the library (lossless JPEG XL, half the space): only the inbox stays as a folder', onclick: libSwitch }, 'Move files in…'),
    h('button', { class: 'btn small', title: 'Is everything consistent with the library? Files, cuts, their text, the journal. ⌥-click: also re-renders every cut and compares pixels', onclick: e => libCheck(e.altKey) }, 'Check')));
  const grid = h('div', { class: 'gallery libgrid', id: 'libgrid' }); grid.style.setProperty('--th', S.tz + 'px');
  main.append(grid);
  libLoad();
}
// ricaricata (un lavoro finito, un taglio nuovo) la griglia resta dov'era: niente salto in cima
async function libLoad() {
  const g0 = $('#libgrid'), keep = g0 ? g0.scrollTop : 0, mode = LIB.mode;
  await libLoadNow();
  const g1 = $('#libgrid');
  if (keep && g1 === g0 && LIB.mode === mode) g1.scrollTop = keep;
}
async function libLoadNow() {
  if (LIB.mode === 'trash') return libLoadTrash();
  if (LIB.mode === 'cutouts') return libLoadCutouts();
  if (LIB.mode === 'texts') return libLoadTexts();
  LIB.items = libArrange(await api.get('library/items', Object.assign(LIB.q ? { q: LIB.q } : {}, LIB.series ? { series: LIB.series } : {}, LIB.place ? { place: LIB.place } : {}, LIB.uncut ? { uncut: 1 } : {})).catch(() => []));
  if (LIB.uncut && !LIB.q && !LIB.series && !LIB.place) { LIB.toCutN = LIB.items.length; renderNavTree(); }
  const g = $('#libgrid'); if (!g) return;
  g.innerHTML = '';
  if (!LIB.items.length) g.append(h('div', { class: 'empty' }, LIB.q ? 'Nothing matches.' : LIB.uncut ? 'Nothing left to cut.' : 'Empty.'));
  LIB.picks = new Set([...LIB.picks].filter(u => LIB.items.some(x => x.uuid === u)));
  const busy = busyRels(), waits = busyRels(true);
  for (const [i, it] of LIB.items.entries()) g.append(h('div', { class: 'thumb' + (LIB.picks.has(it.uuid) || LIB.sel === it.uuid ? ' sel' : '') + (LIB.reveal === it.uuid ? ' reveal' : '') + (it.thumb && busy.has(it.thumb) ? ' working' : it.thumb && waits.has(it.thumb) ? ' queued' : ''), 'data-rel': it.thumb || '', 'data-uuid': it.uuid, title: it.title,
      onclick: e => libPickItem(e, it, i), ondblclick: e => libOpen(it.uuid, e),
      oncontextmenu: e => { e.preventDefault(); const el = e.currentTarget; const us = LIB.picks.has(it.uuid) && LIB.picks.size > 1 ? [...LIB.picks] : [it.uuid];
        menu(el, [{ label: 'Open', do: () => { libSelect(it.uuid).then(() => libOpen(it.uuid)); } }, '-',
          ...turnItems(deg => turnSources(us, deg)).map(x => ({ ...x, label: x.label + (us.length > 1 ? ` (${us.length} sources’ cuts)` : ' (its cuts)') })), '-', refreshItem(el)]); } },
    h('div', { class: 'badges' }, it.texts ? h('span', { class: 'badge studio', title: 'Has text' }, 'T') : null,
      it.cuts ? h('span', { class: 'badge edit', title: `${it.cuts} cut(s)` }, `${it.cuts} ✂`) : h('span', { class: 'badge uncut', title: 'Not cut yet' }, 'uncut')),
    it.cut_thumbs?.length ? h('div', { class: 'pic mosaic n' + Math.min(4, it.cut_thumbs.length) }, ...it.cut_thumbs.map((r, k) => h('img', { src: `/api/thumb?${qs({ rel: r, size: thumbPx() })}&v=${PREV_V}${it.cut_thumbs_v?.[k] ? '&k=' + it.cut_thumbs_v[k] : ''}`, loading: 'lazy', draggable: 'false', style: { background: bgCss() } })))
      : h('div', { class: 'pic' }, it.thumb ? h('img', { src: `/api/thumb?${qs({ rel: it.thumb, size: thumbPx() })}&v=${PREV_V}${it.thumb_v ? '&k=' + it.thumb_v : ''}`, loading: 'lazy', draggable: 'false' }) : null),
    h('div', { class: 'cap' }, it.title || '(untitled)', h('small', {}, [it.date, it.regions ? `${it.regions} sel.` : ''].filter(Boolean).join(' · ')))));
}
// il cestino della libreria: fonti e tagli tolti, da rimettere a posto o da cancellare davvero
async function libLoadTrash() {
  const list = await api.get('library/trash').catch(() => []);
  LIB.trashN = list.length; renderNav();
  const g = $('#libgrid'); if (!g) return;
  g.className = 'libtexts'; g.innerHTML = '';
  const days = S.settings?.trash_days || 91;
  g.append(h('div', { class: 'small muted libfilter' }, `Things here are deleted for good ${days} days after they were put here (Settings › Library). Until then they can go back exactly where they were.`,
    list.length ? h('button', { class: 'btn small', style: { marginLeft: '10px' }, onclick: async () => {
      if (await choose('Empty the Trash', `Delete ${list.length} thing(s) for good?`, 'Their files and everything the library knows about them are deleted. This cannot be undone.', [['yes', 'Delete for good', true], [null, 'Cancel']]) !== 'yes') return;
      await api.post('library/empty', {}); libLoadTrash(); } }, 'Empty Trash') : null));
  if (!list.length) g.append(h('div', { class: 'empty' }, 'The Trash is empty.'));
  for (const t of list) g.append(h('div', { class: 'ltext' },
    h('div', { class: 'lth' }, h('b', {}, t.title || '(untitled)'), h('span', { class: 'muted' }, ` · ${t.what === 'item' ? 'source with its cuts' : 'cut'} · ${t.files} file(s)`),
      h('span', { class: 'muted small', style: { marginLeft: 'auto' } }, `put here ${new Date(t.at).toLocaleDateString()} · deleted on ${t.empties}`)),
    h('div', { class: 'ltbody' }, t.rel ? h('img', { src: `/api/thumb?${qs({ rel: t.rel, size: 256 })}&v=${PREV_V}`, style: { maxHeight: '90px', background: bgCss() } }) : null,
      h('div', { class: 'btns' }, h('button', { class: 'btn small default', onclick: async () => { await api.post('library/restore', { uuid: t.uuid }); status('Put back'); libLoadTrash(); } }, 'Put back'),
        h('button', { class: 'btn small', onclick: async () => {
          if (await choose('Delete for good', `Delete “${t.title}” for good?`, 'This cannot be undone.', [['yes', 'Delete', true], [null, 'Cancel']]) !== 'yes') return;
          await api.post('library/empty', { uuids: [t.uuid] }); libLoadTrash(); } }, 'Delete now')))));
}
async function libTrash(body, what) {
  if (await choose('Move to Trash', `Move ${what} to the Trash?`, 'It waits in Library › Trash, where you can put it back, until the Trash empties by itself (Settings).', [['yes', 'Move to Trash', true], [null, 'Cancel']]) !== 'yes') return;
  const r = await api.post('library/trash', body).catch(e => ({ error: e.message }));
  if (r.error) return status(r.error);
  LIB.sel = null; LIB.detail = null; LIB.cut = null; status(`Moved to the Trash`); renderLibrary();
}

// ritagli: ognuno con i testi che mostra (gli stessi della sua zona sulla scansione)
async function libLoadCutouts() {
  let list = await api.get('library/cutouts', Object.assign(LIB.series ? { series: LIB.series } : {}, LIB.place ? { place: LIB.place } : {})).catch(() => []);
  if (LIB.q) { const q = LIB.q.toLowerCase(); list = list.filter(c => (c.name + ' ' + c.title + ' ' + c.texts.map(t => t.plain).join(' ')).toLowerCase().includes(q)); }
  list = libArrange(list);
  // i tagli che sono lo stesso pezzo di carta (un oggetto) stanno in una tessera sola, nell'ordine dei lati
  const byObj = new Map(), out = [];
  for (const c of list) {
    const ou = c.object?.uuid;
    if (!ou) { out.push(c); continue; }
    if (!byObj.has(ou)) { const e = { group: true, uuid: 'obj:' + ou, object: c.object, cuts: [], name: c.object.title || c.title, title: c.title, item: c.item, rel: c.rel, sha256: c.sha256, width: c.width, height: c.height, dpi: c.dpi, texts: [], region: null, kept: c.kept }; byObj.set(ou, e); out.push(e); }
    const e = byObj.get(ou); e.cuts.push(c); e.texts = e.texts.concat(c.texts);
  }
  for (const e of byObj.values()) e.cuts.sort((a, b) => (a.object.position ?? 0) - (b.object.position ?? 0));
  LIB.cuts = list = out;
  libReadLabel();
  const g = $('#libgrid'); if (!g) return;
  g.innerHTML = '';
  if (!list.length) g.append(h('div', { class: 'empty' }, LIB.q ? 'Nothing matches.' : 'No cuts yet: open a source, find its parts, Cut.'));
  for (const c of list) if (c.group) g.append(h('div', { class: 'thumb' + (LIB.picks.has(c.uuid) ? ' sel' : '') + (LIB.reveal === c.uuid ? ' reveal' : ''), 'data-uuid': c.uuid, title: `${c.name}: one object, ${c.cuts.length} sides (double-click shows them all)`, onclick: e => libPickCut(e, c), ondblclick: e => openLoc('object:' + c.object.uuid, e),
      oncontextmenu: e => { e.preventDefault(); const el = e.currentTarget; menu(el, [{ label: 'View all sides', do: () => openObject(c.object.uuid) }, { label: 'View all sides in a new tab', do: () => newTab('object:' + c.object.uuid) }, '-',
        ...c.cuts.map(x => ({ label: `Open ${x.object.side || x.name}`, do: () => openLoc('scan:' + x.rel) })), '-', ...cutBatchActions(c.cuts).filter(a => /^Turn/.test(a.label)), refreshItem(el)]); } },
    h('div', { class: 'badges' }, h('span', { class: 'badge obj', title: 'One object: these cuts are the same piece of paper' }, `⧉ ${c.cuts.length}`), c.texts.length ? h('span', { class: 'badge studio', title: `${c.texts.length} text(s)` }, `T ${c.texts.length}`) : null),
    h('div', { class: 'pic mosaic n' + Math.min(4, c.cuts.length) }, ...c.cuts.slice(0, 4).map(x => h('img', { src: `/api/thumb?${qs({ rel: x.rel, size: thumbPx() })}&v=${PREV_V}&s=${x.sha256.slice(0, 8)}`, loading: 'lazy', draggable: 'false', title: x.object.side || x.name, style: { background: bgCss() } }))),
    h('div', { class: 'cap' }, c.name, h('small', {}, c.cuts.map(x => x.object.side || x.name).join(' · ')), c.kept?.address ? h('small', { class: 'addr', title: c.kept.path }, c.kept.address) : null)));
  else g.append(h('div', { class: 'thumb' + (LIB.picks.has(c.uuid) ? ' sel' : '') + (LIB.reveal === c.uuid ? ' reveal' : ''), 'data-uuid': c.uuid, 'data-rel': c.rel || '', title: c.name + ' (double-click opens this cut)', onclick: e => libPickCut(e, c), ondblclick: e => c.rel && openLoc('scan:' + c.rel, e),
      oncontextmenu: e => { e.preventDefault(); const el = e.currentTarget; const cs = LIB.picks.has(c.uuid) && LIB.picks.size > 1 ? libPickedCuts(false) : [c];
        menu(el, [...(c.rel ? [{ label: 'Open', do: () => openLoc('scan:' + c.rel) }, { label: 'Open in new tab', do: () => newTab('scan:' + c.rel) }] : []), '-',
          ...turnItems(deg => turnRels(cs.map(x => x.rel), deg)).map(x => ({ ...x, label: x.label + (cs.length > 1 ? ` (${cs.length} cuts)` : '') })), '-', refreshItem(el)]); } },
    h('div', { class: 'badges' }, c.texts.length ? h('span', { class: 'badge studio', title: `${c.texts.length} text(s)` }, `T ${c.texts.length}`) : null),
    h('div', { class: 'pic' }, c.rel ? h('img', { src: `/api/thumb?${qs({ rel: c.rel, size: thumbPx() })}&v=${PREV_V}&s=${c.sha256.slice(0, 8)}`, loading: 'lazy', draggable: 'false', style: { background: bgCss() } }) : null),
    h('div', { class: 'cap' }, c.name, h('small', {}, [c.title, c.region?.label].filter(Boolean).join(' › ')), c.kept?.address ? h('small', { class: 'addr', title: c.kept.path }, c.kept.address) : null)));
}
// scegliere piu' ritagli: ⌘-clic aggiunge o toglie, ⇧-clic un tratto, clic solo uno
function libPickCut(e, c) {
  const i = LIB.cuts.indexOf(c);
  if (e.shiftKey && LIB.anchor != null) { const [a, b] = [Math.min(LIB.anchor, i), Math.max(LIB.anchor, i)]; if (!e.metaKey) LIB.picks.clear(); LIB.cuts.slice(a, b + 1).forEach(x => LIB.picks.add(x.uuid)); }
  else if (e.metaKey || e.ctrlKey) { LIB.picks.has(c.uuid) ? LIB.picks.delete(c.uuid) : LIB.picks.add(c.uuid); LIB.anchor = i; }
  else { LIB.picks = new Set([c.uuid]); LIB.anchor = i; }
  $$('#libgrid .thumb').forEach((el, k) => el.classList.toggle('sel', LIB.picks.has(LIB.cuts[k]?.uuid)));
  libReadLabel();
  libSelectCut(c, true);
}
function libReadLabel() { const b = $('#libread'); if (b) b.textContent = LIB.picks.size ? `Read text (${LIB.picks.size})` : `Read text (all ${LIB.cuts?.length || 0})`; }
// i tagli scelti nella vista Cuts (un oggetto vale per i suoi lati), o tutti quelli che si vedono
const libPickedCuts = (orAll) => { const e = LIB.picks.size ? (LIB.cuts || []).filter(c => LIB.picks.has(c.uuid)) : orAll ? (LIB.cuts || []) : []; return e.flatMap(c => c.group ? c.cuts : [c]); };
function libReadCuts() {
  const cuts = libPickedCuts(true);
  if (cuts.length) textDialog({ cuts: cuts.map(c => c.uuid), label: LIB.picks.size ? `${cuts.length} selected cut(s)` : `all ${cuts.length} cuts shown` });
}
// Leggere il testo, da ovunque: cosa (tagli, i tagli di alcune fonti, documenti interi), con quale lettore, e come
// (solo quelli non letti, con questo lettore, di nuovo). Il lettore vale per questo lavoro; "predefinito" lo tiene.
// t: { cuts: [uuid] } | { files: [rel di tagli] } | { sources: [rel di scansioni] }, label
async function textDialog(t) {
  const R = await api.get('readers').catch(() => ({ readers: [], default: 'vision' }));
  let reader = R.default, mode = 'new', what = t.sources ? 'cuts' : 'cuts', unload = false, makeDefault = false;
  const sel = h('select', { class: 'f', onchange: e => { if (e.target.value === '__more') { e.target.value = reader; closeAll(); return go('addons'); } reader = e.target.value; note.textContent = (R.readers.find(r => r.value === reader) || {}).line || ''; } },
    ...R.readers.map(r => h('option', { value: r.value, selected: r.value === reader, disabled: !r.ok }, r.name + (r.ok ? '' : ' (not installed)') + (r.value === R.default ? ' · default' : ''))),
    h('option', { value: '__more' }, 'Install more readers… (Add-ons)'));
  const note = h('div', { class: 'small muted', style: { whiteSpace: 'normal' } }, (R.readers.find(r => r.value === reader) || {}).line || '');
  const radio = (nm, v, label, on, set, title) => h('label', { class: 'radio', style: { display: 'block' }, title: title || '' }, h('input', { type: 'radio', name: nm, checked: on, onchange: () => set(v) }), ' ' + label);
  let closeAll = () => $('.dlg-back')?.remove();
  dialog('Read text', t.label || '', h('div', { style: { width: '560px', lineHeight: 1.6 } },
    t.sources ? [h('div', { class: 'gh' }, 'Read'),
      radio('tw', 'cuts', 'Their cuts, one by one (the text of each part)', true, v => what = v),
      radio('tw', 'docs', 'The whole scans (every word on the page, shown in a reader)', false, v => what = v)] : null,
    h('div', { class: 'gh', style: { marginTop: t.sources ? '8px' : 0 } }, 'Reader'),
    h('div', { class: 'row' }, sel), note,
    h('div', { class: 'gh', style: { marginTop: '8px' } }, 'Which'),
    radio('tm', 'new', 'Only those not read yet', true, v => mode = v, 'Cuts that already have a text (from any reader) are left as they are'),
    radio('tm', 'reader', 'Those not read with this reader', false, v => mode = v, 'Each is read with this reader unless it already was; texts from other readers stay as versions'),
    radio('tm', 'redo', 'All of them again', false, v => mode = v, 'A new reading of each; the earlier ones stay, under Versions, and you can go back to them'),
    h('div', { class: 'gh', style: { marginTop: '8px' } }, 'After'),
    h('label', { class: 'radio', style: { display: 'block' } }, h('input', { type: 'checkbox', onchange: e => makeDefault = e.target.checked }), ' Make this the default reader'),
    h('label', { class: 'radio', style: { display: 'block' } }, h('input', { type: 'checkbox', onchange: e => unload = e.target.checked }), ' Free the model’s memory when done'),
    h('div', { class: 'small muted', style: { whiteSpace: 'normal', marginTop: '6px' } }, 'Each text goes to the library: it is the text of the part, written into its cut file and the transcriptions, and follows every correction. Pixels never change. Reading runs in the background (Jobs).'),
    h('div', { class: 'small', style: { marginTop: '4px' } }, h('a', { href: '#', onclick: e => { e.preventDefault(); closeAll(); textSettings(); } }, 'Text settings…'))),
    [['Read', async () => {
      if (!(R.readers.find(r => r.value === reader) || {}).ok) { status('That reader is not installed: Add-ons'); return false; }
      if (makeDefault) S.settings = await api.post('settings', { ocr_engine: reader });
      if (t.sources && what === 'docs') {
        const j = await api.post('jobs', { kind: 'read', rels: t.sources, reader, mode });
        pollJobs(); status(`Reading ${t.sources.length} whole scan(s)… (see Jobs)`); waitShowReader(j);
      } else {
        const body = { kind: 'readcuts', reader, mode, unload };
        if (t.cuts) body.uuids = t.cuts; if (t.files) body.rels = t.files; if (t.sources) body.sources = t.sources;
        const r = await api.post('jobs', body).catch(e => ({ error: e.message }));
        if (r.error) { status(r.error); return false; }
        pollJobs(); status(`Reading ${t.label || 'the cuts'} with ${(R.readers.find(x => x.value === reader) || {}).name || reader}… (see Jobs)`);
      }
    }, true], ['Cancel', () => true]]);
}
async function waitShowReader(j) {
  let x = j;
  while (['queued', 'running'].includes(x.status)) { await new Promise(r => setTimeout(r, 900)); x = await api.get('job', { id: j.id }); }
  if ((x.result || []).length) showReader(x.result);
}
// le impostazioni del testo in un posto: il lettore predefinito, leggere a ogni taglio (e con quale), la memoria
async function textSettings() {
  const R = await api.get('readers').catch(() => ({ readers: [], default: 'vision' }));
  const opts = (v, empty) => [...(empty ? [h('option', { value: '', selected: !v }, empty)] : []),
    ...R.readers.map(r => h('option', { value: r.value, selected: r.value === v, disabled: !r.ok }, r.name + (r.ok ? '' : ' (not installed)')))];
  const def = h('select', { class: 'f' }, ...opts(R.default));
  const auto = h('input', { type: 'checkbox', checked: R.on_cut });
  const autoR = h('select', { class: 'f' }, ...opts(R.after_cut, 'The default reader'));
  dialog('Text settings', 'How writing is read', h('div', { style: { width: '560px', lineHeight: 1.6 } },
    h('div', { class: 'row' }, h('label', {}, 'Default reader'), def),
    h('div', { class: 'small muted', style: { whiteSpace: 'normal' } }, 'Used by the Text pane, the Text menu and every reading unless you choose another for that job. Apple Vision is instant; GLM-OCR and the other models read handwriting and keep the layout, and take seconds to minutes per page.'),
    h('div', { class: 'gh', style: { marginTop: '8px' } }, 'When cutting'),
    h('label', { class: 'radio', style: { display: 'block' } }, auto, ' Read each new cut'),
    h('div', { class: 'row' }, h('label', {}, 'With'), autoR),
    h('div', { class: 'small muted', style: { whiteSpace: 'normal' } }, 'Runs after the cut, as its own job: cutting is never slowed down. Only cuts without a text are read. A fast reader here (Apple Vision) and a careful one for chosen cuts is a good pair.'),
    h('div', { class: 'gh', style: { marginTop: '8px' } }, 'Readers'),
    h('div', { class: 'btns' }, h('button', { class: 'btn small', onclick: () => { $('.dlg-back')?.remove(); go('addons'); } }, 'Install or remove readers (Add-ons)'),
      h('button', { class: 'btn small', title: 'Frees the memory of the reading model now (it loads again when needed)', onclick: async () => { await api.post('sam_unload', {}).catch(() => null); status('Models unloaded: memory freed'); } }, 'Free model memory'))),
    [['Save', async () => {
      S.settings = await api.post('settings', { ocr_engine: def.value, ocr_on_export: auto.checked, ocr_on_export_engine: autoR.value });
      OCR_READERS = null; status(`Default reader: ${ocrName()}`); if (S.view === 'editor') renderTextPane();
    }, true], ['Cancel', () => true]]);
}
async function libSelectCut(c, keepPicks) {
  if (!c?.uuid) return;
  LIB.cut = c.uuid; LIB.sel = c.item; LIB.detail = await api.get('library/item', { uuid: c.item }).catch(() => null);
  if (!LIB.editors) LIB.editors = await api.get('library/editors').catch(() => []);
  if (!keepPicks) $$('#libgrid .thumb').forEach((el, i) => el.classList.toggle('sel', LIB.cuts[i]?.uuid === c.uuid));
  renderSide();
}
// testi: ognuno una cosa a se', con la sua zona sulla scansione e i ritagli che lo mostrano
LIB.hideEmpty = store('libhideempty') !== '0';          // "no text found": nascosti, finche' non si vuole vederli
async function libLoadTexts() {
  const all = await api.get('library/texts', Object.assign(LIB.q ? { q: LIB.q } : {}, LIB.series ? { series: LIB.series } : {}, LIB.place ? { place: LIB.place } : {})).catch(() => []);
  const list = LIB.hideEmpty ? all.filter(t => (t.plain || '').trim()) : all;
  const g = $('#libgrid'); if (!g) return;
  g.className = 'libtexts'; g.innerHTML = '';
  const hidden = all.length - list.length;
  g.append(h('label', { class: 'small muted libfilter' }, h('input', { type: 'checkbox', checked: LIB.hideEmpty, onchange: e => { LIB.hideEmpty = e.target.checked; store('libhideempty', LIB.hideEmpty ? '1' : '0'); libLoadTexts(); } }),
    ` Hide “no text found”${hidden ? ` (${hidden} hidden)` : ''}`));
  if (!list.length) g.append(h('div', { class: 'empty' }, LIB.q ? 'Nothing matches.' : all.length ? 'Only empty texts here.' : 'No texts yet: read some in the editor (Text pane).'));
  for (const t of list) g.append(h('div', { class: 'ltext' + (LIB.sel === t.item ? ' sel' : ''), style: { borderLeftColor: t.region?.color || '#8a96a6' },
      title: 'Click: open its source with this part · ⌘-click: in a new tab', onclick: e => libOpenPart(t, e) },
    h('div', { class: 'lth' }, h('b', {}, t.title || '(untitled)'), h('span', { class: 'muted' }, ' › ' + (t.whole ? 'whole scan' : t.region.label)),
      h('span', { class: 'muted small', style: { marginLeft: 'auto' } }, `${t.model || t.engine}${t.version ? ` · corrected ×${t.version}` : ''} · ${new Date(t.at).toLocaleDateString()}`)),
    h('div', { class: 'ltbody' },
      h('div', { class: 'mtext', html: t.plain ? mdToHtml(t.plain, null) : '<p class="mnone">no text found</p>' }),
      t.cutouts.length ? h('div', { class: 'ltcuts' }, ...t.cutouts.map(c => c.rel ? h('img', { title: c.name + ' (shows this text) · click opens this cut, ⌘-click in a new tab', onclick: e => { e.stopPropagation(); openRevealed(c.rel, textTarget(t), e); }, src: `/api/thumb?${qs({ rel: c.rel, size: 256 })}&v=${PREV_V}`, style: { background: bgCss() } }) : null))
        : h('div', { class: 'small muted' }, 'No cut yet.'))));
}
// da un testo al suo oggetto (Oggetti, scelto e in vista, la sua zona evidenziata)
const libGoItem = (item, regionUuid) => libReveal(item, regionUuid);
// clic su un testo: la sua fonte nell'editor, con la parte scelta e inquadrata, e il pannello Testo
// (⌘-clic: in una scheda nuova). Un testo di tutto il file apre il file intero.
async function libOpenPart(t, e) {
  const rel = t.region?.studio_rel || t.rel;
  if (!rel) return libGoItem(t.item, t.region?.uuid);
  return openRevealed(rel, textTarget(t), e);
}
// un testo della libreria (vista Testi): la sua zona sulla scansione (area o parte) e il testo stesso
const textTarget = t => ({ id: t.region ? t.region.studio_area || t.region.studio_id : null, uuid: t.uuid });
// inquadra una parte (il suo contorno, con un margine)
function fitPart(sh) {
  if (!S.info || !sh.poly?.length) return;
  const [x0, y0, x1, y1] = bbox(sh.poly), m = 40;
  const s = Math.min((V.cw - 2 * m) / Math.max(1, x1 - x0), (V.ch - 2 * m) / Math.max(1, y1 - y0), 16);
  V.s = s; V.ox = V.cw / 2 - (x0 + x1) / 2 * s; V.oy = V.ch / 2 - (y0 + y1) / 2 * s; viewChanged();
}
async function libRefresh() { if (S.view === 'library' && LIB.sel) { LIB.detail = await api.get('library/item', { uuid: LIB.sel }).catch(() => LIB.detail); renderSide(); } }
// fra le fonti: un clic sceglie una; ⇧ e ⌘ ne scelgono di piu' (per i lavori in blocco: passare intere, rilevare, un file a piu' pagine)
function libPickItem(e, it, i) {
  if (e.shiftKey && LIB.anchor != null) { const [a, b] = [Math.min(LIB.anchor, i), Math.max(LIB.anchor, i)]; if (!e.metaKey) LIB.picks.clear(); LIB.items.slice(a, b + 1).forEach(x => LIB.picks.add(x.uuid)); }
  else if (e.metaKey || e.ctrlKey) { LIB.picks.has(it.uuid) ? LIB.picks.delete(it.uuid) : LIB.picks.add(it.uuid); LIB.anchor = i; }
  else { LIB.picks = new Set([it.uuid]); LIB.anchor = i; }
  $$('#libgrid .thumb').forEach((el, k) => el.classList.toggle('sel', LIB.picks.has(LIB.items[k]?.uuid)));
  if (LIB.picks.size === 1) return libSelect([...LIB.picks][0], true);
  LIB.sel = null; LIB.detail = null; renderSide();
}
// "Show in the library": la fonte nella sua serie, scelta e fatta vedere con un riflesso giallo finche' non si fa
// altro (un clic o un tasto, ovunque)
async function libReveal(uuid, regionUuid) {
  const d = await api.get('library/item', { uuid }).catch(() => null);
  LIB.mode = 'objects'; store('libmode', 'objects'); LIB.q = ''; LIB.place = null; LIB.series = d?.item?.series_uuid || null;
  LIB.cut = null; LIB.picks = new Set([uuid]); LIB.sel = uuid; LIB.reveal = uuid; LIB.hilite = regionUuid || null;
  await go('library', LIB.series ? 'series:' + LIB.series : 'view:library'); renderNav();
  for (let i = 0; i < 80 && LIB.reveal === uuid; i++) {          // la griglia arriva dopo la pagina
    const el = document.querySelector(`#libgrid .thumb[data-uuid="${uuid}"]`);
    if (el) { el.classList.add('reveal'); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); break; }
    await new Promise(r => setTimeout(r, 100));
  }
  await libSelect(uuid);
  if (regionUuid) $(`#side [data-region="${regionUuid}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  untilAction();
}
// un oggetto nella libreria: la sua tessera fra i tagli (tutte le serie: i lati possono venire da scansioni diverse), accesa
async function libRevealObject(ou) {
  const key = 'obj:' + ou;
  LIB.mode = 'cutouts'; store('libmode', 'cutouts'); LIB.q = ''; LIB.place = null; LIB.series = null;
  LIB.picks = new Set([key]); LIB.reveal = key; LIB.hilite = null;
  await go('library', 'view:library'); renderNav();
  for (let i = 0; i < 80 && LIB.reveal === key; i++) {
    const el = document.querySelector(`#libgrid .thumb[data-uuid="${key}"]`);
    if (el) { el.classList.add('reveal'); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); break; }
    await new Promise(r => setTimeout(r, 100));
  }
  const c = (LIB.cuts || []).find(x => x.uuid === key);
  if (c) await libSelectCut(c, true); else return objectDialog(ou);       // un oggetto senza tagli ancora: le sue righe
  untilAction();
}
// il vetro giallo resta finche' non si fa altro: il primo clic o tasto, ovunque, lo spegne (libreria ed editor)
function untilAction() {
  const done = () => { removeEventListener('mousedown', done, true); removeEventListener('keydown', done, true); clearReveal(); };
  setTimeout(() => { addEventListener('mousedown', done, true); addEventListener('keydown', done, true); }, 0);
}
function clearReveal() {
  LIB.reveal = null; LIB.hilite = null; S.reveal = null;
  $$('.reveal').forEach(x => x.classList.remove('reveal'));
  $$('#mpage .mblock.lit').forEach(x => { x.classList.remove('lit'); x.style.boxShadow = ''; });
  if (S.view === 'editor') draw();
}
// nell'editor: una cosa fatta vedere dove si arriva. target: { id: parte 's1', area 's1/a2', 'loose:l1'; ids: piu' parti;
// uuid: un testo della libreria; all: ogni testo }. Il blocco nel pannello del testo, il rettangolo nella vista affiancata,
// la parte o l'area sulla scansione: lo stesso vetro giallo
const revealOn = () => S.reveal && S.reveal.rel === S.rel ? S.reveal : null;
const revealsId = id => { const r = revealOn(); return !!r && !!id && (r.all || r.id === id || (r.ids || []).includes(id)); };
const revealsText = t => { const r = revealOn(); return !!r && (r.all || (r.uuid && r.uuid === t.uuid) || revealsId(t.sid)); };
function applyReveal(target) {
  if (!target || S.view !== 'editor' || !S.st) return;
  S.reveal = { ...target, rel: S.rel, scrolled: false };
  toggleTextPane(true);
  const ids = [target.id, ...(target.ids || [])].filter(x => x && !x.startsWith('loose:')).map(x => x.split('/')[0]);
  const shs = S.st.sheets.filter(x => ids.includes(x.id));
  if (shs.length) { selectIds(shs.map(x => x.id)); renderSide(); }
  // inquadrata dopo che il pannello ha ristretto la tela
  if (shs.length === 1) requestAnimationFrame(() => { resize(); fitPart(shs[0]); draw(); });
  renderTextPane(); renderMirror(); draw();
  untilAction();
}
// aprire una scansione o un taglio facendo vedere una sua cosa; ⌘-clic: la scheda dietro la fa vedere quando ci si va
async function openRevealed(rel, target, e) {
  const loc = 'scan:' + rel;
  if (wantsTab(e)) {
    await newTab(loc, e);
    const t = TABS.list.find(x => x.loc === loc);
    if (t && t !== TABS.list[TABS.i]) t.reveal = target; else applyReveal(target);
    return;
  }
  await openScan(rel); applyReveal(target);
}
async function libSelect(uuid, picked) {
  if (!picked) { LIB.picks = new Set([uuid]); }
  LIB.sel = uuid; LIB.detail = await api.get('library/item', { uuid }).catch(() => null);
  if (!LIB.editors) LIB.editors = await api.get('library/editors').catch(() => []);
  $$('#libgrid .thumb').forEach((el, i) => el.classList.toggle('sel', LIB.items[i]?.uuid === uuid || LIB.picks.has(LIB.items[i]?.uuid)));
  renderSide();
}
// le fonti scelte, nell'ordine in cui si vedono
const libPickedItems = () => (LIB.items || []).filter(x => LIB.picks.has(x.uuid));
// un file a piu' pagine (PDF senza perdita, o TIFF) dalle fonti scelte: le scansioni, o i loro tagli, una pagina ciascuno
// cuts: tagli scelti uno per uno ([{uuid, title}]): le pagine sono loro, nell'ordine
function multipageDialog(items, cuts) {
  const first = cuts ? cuts[0] : items[0], series = first?.batch || (LIB.seriesList || []).find(x => (x.uuid || 'none') === LIB.series)?.name;
  const name = h('input', { type: 'text', class: 'f', value: series || (first?.title || '').replace(/\.[^.]+$/, '') || 'pages' });
  const dir = h('input', { type: 'text', class: 'f', value: store('multidir') || '~/Desktop/Scan Studio files' });
  let use = 'sources', fmt = 'pdf';
  const radio = (nm, v, label, on, set) => h('label', { class: 'radio', style: { display: 'block' } }, h('input', { type: 'radio', name: nm, checked: on, onchange: () => set(v) }), ' ' + label);
  dialog('Multipage file', cuts ? `${cuts.length} cut(s), in the order shown, one file` : `${items.length} source(s), in the order shown, one file`, h('div', { style: { width: '560px', lineHeight: 1.6 } },
    h('div', { class: 'row' }, h('label', {}, 'Name'), name),
    h('div', { class: 'row' }, h('label', {}, 'Into'), dir, h('button', { class: 'btn small', onclick: async () => { const r = await api.post('choose_folder', { prompt: 'Write the file into' }); if (r.dir) dir.value = r.dir; } }, 'Choose…')),
    cuts ? null : h('div', { class: 'gh', style: { marginTop: '8px' } }, 'Pages'),
    cuts ? null : radio('mp', 'sources', 'The scans, as they are', true, v => use = v),
    // senza tagli non c'e' niente da mettere: la scelta si vede spenta e dice perche'
    cuts ? null : (ncuts => h('label', { class: 'radio' + (ncuts ? '' : ' off'), style: { display: 'block', opacity: ncuts ? 1 : .5 } }, h('input', { type: 'radio', name: 'mp', disabled: !ncuts, onchange: () => use = 'cuts' }), ' Their cuts (one page per cut, transparent where cut away)' + (ncuts ? ` · ${ncuts}` : ' · none yet: cut them first')))(items.reduce((n, x) => n + (x.cuts || 0), 0)),
    h('div', { class: 'gh', style: { marginTop: '8px' } }, 'Format'),
    radio('mf', 'pdf', 'PDF, lossless (pages the size of the scan; opens anywhere)', true, v => fmt = v),
    radio('mf', 'tiff', 'TIFF with several pages, lossless', false, v => fmt = v),
    h('div', { class: 'small muted', style: { whiteSpace: 'normal' } }, 'Real pixels, 8 bits per channel, no JPEG. The file is a copy for reading or sending: the library keeps the sources and cuts. An existing file is never overwritten.')),
    [['Make the file', async () => {
      store('multidir', dir.value.trim());
      const j = await api.post('jobs', cuts ? { kind: 'multipage', cuts: cuts.map(x => x.uuid), use: 'cuts', format: fmt, name: name.value.trim(), dir: dir.value.trim() }
        : { kind: 'multipage', items: items.map(x => x.uuid), use, format: fmt, name: name.value.trim(), dir: dir.value.trim() }).catch(e => ({ error: e.message }));
      status(j.error || 'Making the file… (see Jobs; it opens in the Finder when done)'); pollJobs();
    }, true], ['Cancel', () => true]]);
}
function libOpen(uuid, e) {
  const d = LIB.sel === uuid ? LIB.detail : null;
  const a = d?.assets.find(x => x.rel) || null;
  if (a) openLoc('scan:' + a.rel, e); else libSelect(uuid);
}
async function libCheck(deep, before) {
  status(deep ? 'Checking everything, pixels included…' : 'Checking…', true);
  const p = await api.get('library/check', deep ? { deep: 1 } : {}).catch(e => [{ kind: 'error', what: e.message, detail: '' }]);
  status((before ? before + ' · ' : '') + (p.length ? `${p.length} problem(s) found` : 'Everything is consistent with the library'));
  const old = [...new Map(p.filter(x => ['cut older than its part', 'more than one cut of a part in place', 'old cut not linked to a part'].includes(x.kind) && x.rel && x.part)
    .map(x => [x.rel + '\n' + x.part, x])).values()];   // una volta per parte
  const strays = p.filter(x => x.kind === 'cut listed as a source');
  dialog('Check', p.length ? `${p.length} thing(s) do not match the library` : 'Everything is consistent', h('div', { style: { width: '560px', maxHeight: '60vh', overflow: 'auto' } },
    p.length ? h('table', { class: 'table' }, h('tr', {}, h('th', {}, 'What'), h('th', {}, 'Where'), h('th', {}, '')),
      ...p.map(x => h('tr', {}, h('td', {}, x.kind), h('td', {}, x.what), h('td', { class: 'small muted' }, (x.detail || '').split('/').slice(-2).join('/')))))
      : h('div', {}, `Every file is where the library says and unchanged; every cut matches its part${deep ? ' pixel for pixel' : ''} and carries its current text; nothing lives outside the library.`),
    old.length ? h('div', { class: 'btns', style: { marginTop: '8px' } },
      h('button', { class: 'btn default', onclick: async e => {
        // tagli fatti da una versione di prima della parte: si rifanno solo quelli (i file di prima restano nella storia)
        const btn = e.currentTarget; btn.disabled = true;
        for (const [k, x] of old.entries()) { status(`Re-cutting ${k + 1} of ${old.length}: ${x.what}`, true); await api.post('recut_part', { rel: x.rel, id: x.part }).catch(() => null); }
        btn.closest('.dlg-back')?.remove(); status(`${old.length} cut(s) redone from their parts; the previous files are in the history`); libCheck(deep);
      } }, `Re-cut these (${old.length})`),
      info('These cuts were made before their part was last changed, or are extra copies left beside a part’s cut. Re-cutting makes each part’s cut from the part as it is now and moves the old files to the history (studio-data/replaced).')) : null,
    strays.length ? h('div', { class: 'btns', style: { marginTop: '8px' } },
      h('button', { class: 'btn', onclick: async e => {
        e.currentTarget.disabled = true;
        const r = await api.post('library/strays', { uuids: strays.map(x => x.detail) }).catch(e => ({ error: e.message }));
        e.target.closest('.dlg-back')?.remove(); libCheck(deep, r.error || `${r.trashed} entr${r.trashed === 1 ? 'y' : 'ies'} moved to the Trash; their files stay where they are`);
      } }, `Remove these from Sources (${strays.length})`),
      info('Entries that are only a cut (already a cut of its real source, or an old one in the history), left from before the library. Only the entry goes to the Trash: the files and the real sources do not move. Restore from the Trash if needed.')) : null));
}
// i file dentro la libreria: prima il piano (niente cambia), poi, confermato, il lavoro (con la barra)
async function libSwitch() {
  const p = await api.get('library/switch').catch(e => ({ error: e.message }));
  if (p.error) return status(p.error);
  if (p.packed) return status('The files are already inside the library');
  const mb = b => `${Math.round(b / 1048576)} MB`;
  const where = p.package.split('/').slice(-2).join('/');
  const text = `${p.files} files (${mb(p.bytes)}) from Sources, Cuts and To check go inside ${where}, which the Finder shows as one file. ` +
    `${p.convert} PNG/TIFF become lossless JPEG XL, each checked pixel for pixel; ${p.keep} other files (JPEG…) stay as they are. ` +
    `About ${mb(p.estimate_bytes)} afterwards. Only the inbox stays as a folder; folders come back when you export. ` +
    `The files as they are now are kept aside (studio-data/replaced) until you remove them.` +
    (p.tools ? '' : ' JPEG XL tools are missing: install them first (Add-ons).');
  if (!p.tools || await choose('Move files into the library', `Move ${p.files} files in?`, text, [['yes', 'Move them in', true], [null, 'Cancel']]) !== 'yes') return;
  const j = await api.post('jobs', { kind: 'switch' }); pollJobs();
  status('Moving the files into the library… (see Jobs)');
  let x = j;
  while (['queued', 'running'].includes(x.status)) { await new Promise(r => setTimeout(r, 1200)); x = await api.get('job', { id: j.id }); }
  status(x.status === 'done' ? `${x.result.files} files inside the library, ${mb(x.result.saved_bytes)} less` : 'Moving failed: see Jobs');
  S.tree = (await api.get('tree')).tree; renderLibrary();
}
async function libImport() {
  const j = await api.post('jobs', { kind: 'libimport' }); pollJobs();
  status('Building the library from the scans folder… (see Jobs)');
  let x = j;
  while (['queued', 'running'].includes(x.status)) { await new Promise(r => setTimeout(r, 600)); x = await api.get('job', { id: j.id }); }
  status(x.status === 'done' ? `Library: ${x.result.files} sources, ${x.result.new_items} new` : 'Import failed: see Jobs');
  if (S.view === 'library') renderLibrary();
}
async function libEditIn(asset, app) {
  try { await api.post('library/edit_in', { asset: asset.uuid, app }); status(`Opened in ${app}: each time you save there, the library keeps it as a new version`); }
  catch (e) { alertDialog('Edit in', e.message); }
}
function sideLibrary(side) {
  const d = LIB.detail;
  if (LIB.mode === 'cutouts' && LIB.picks.size > 1) {
    const ents = (LIB.cuts || []).filter(x => LIB.picks.has(x.uuid)), cuts = ents.flatMap(x => x.group ? x.cuts : [x]);
    return side.append(group(`${cuts.length} cuts selected`,
      h('div', { class: 'small muted' }, 'In the order shown. ⌘-click adds or removes one, ⇧-click a run, ⌘A all. The same actions are in the Batch menu.'),
      h('div', { class: 'btns' }, cutBatchActions(cuts).filter(a => a !== '-').map(a => h('button', { class: 'btn small' + (a.default ? ' default' : ''), title: a.title, disabled: a.disabled, onclick: a.do }, a.label)))));
  }
  const c = LIB.mode === 'cutouts' && LIB.cut ? (LIB.cuts || []).find(x => x.uuid === LIB.cut) : null;
  if (c?.group) return side.append(objectGroup(c.object), group('Actions', h('div', { class: 'btns' },
    h('button', { class: 'btn small', title: 'Read the text of every side', onclick: libReadCuts }, 'Read text'))));
  if (c) {
    if (c.object) side.append(objectGroup(c.object));
    side.append(group(c.name,
      c.rel ? h('div', { style: { textAlign: 'center' } }, h('img', { src: `/api/thumb?${qs({ rel: c.rel, size: 512 })}&v=${PREV_V}`, style: { maxWidth: '100%', maxHeight: '260px', background: bgCss() } })) : null,
      h('div', { class: 'small muted' }, `${c.width} × ${c.height} px${c.dpi ? ` · ${Math.round(c.dpi)} dpi` : ''} · ${c.sha256.slice(0, 12)}…`),
      h('div', { class: 'small' }, 'From ', h('a', { href: '#', onclick: e => { e.preventDefault(); libReveal(c.item, c.region?.uuid); } }, c.title), c.region ? h('span', {}, ' › ', h('span', { class: 'sw', style: { display: 'inline-block', width: '9px', height: '9px', background: c.region.color, marginRight: '4px' } }), c.region.label) : null)),
      group(`Texts (${c.texts.length})`, ...(c.texts.length ? c.texts.map(t => h('div', { class: 'libregion', style: { borderLeftColor: c.region?.color || '#ccc' } },
        h('div', { class: 'small lrtext' }, t.plain || '(no text found)'), h('div', { class: 'small muted' }, `${t.model || t.engine}${t.corrected_version ? ` · corrected ×${t.corrected_version}` : ''}${t.earlier ? ` · ${t.earlier} earlier reading(s) kept` : ''}`)))
        : [h('div', { class: 'small muted' }, 'No text read for this part yet.')])),
      group('Actions', h('div', { class: 'btns' },
        c.rel ? h('button', { class: 'btn small default', title: 'Opens this cut in the editor', onclick: e => openLoc('scan:' + c.rel, e) }, 'Open cut') : null,
        h('button', { class: 'btn small', title: 'Opens the source it was cut from', onclick: async e => { if (c.region?.studio_rel) return openRevealed(c.region.studio_rel, { id: c.region.studio_id }, e); await libSelect(c.item); libOpen(c.item, e); } }, 'Open its source'),
        ...(LIB.editors || []).slice(0, 2).map(app => h('button', { class: 'btn small', onclick: () => libEditIn(c, app) }, `Edit in ${app}`)),
        c.rel ? h('button', { class: 'btn small', onclick: () => api.post('open', { what: 'finder', rel: c.rel }) }, 'Show in Finder') : null,
        h('button', { class: 'btn small', title: 'This cut goes to the Trash; its part is left out of the cut until it comes back', onclick: () => libTrash({ cuts: [c.uuid] }, `“${c.name}”`) }, 'Move to Trash'))));
    return;
  }
  if (LIB.mode === 'objects' && LIB.picks.size > 1) {
    // piu' fonti scelte: i lavori in blocco, come nella galleria, e il file a piu' pagine
    const items = libPickedItems(), rels = items.map(x => x.thumb).filter(Boolean);
    return side.append(group(`${items.length} sources selected`,
      h('div', { class: 'small muted' }, 'In the order shown. ⌘-click adds or removes one, ⇧-click a run, ⌘A all. The same actions are in the Batch menu.'),
      batchButtons({ rels, edited: items.filter(x => x.regions && x.thumb).map(x => x.thumb), items })),
      group('Engine', engineChooser()));
  }
  if (!d) return side.append(group('Library', h('div', { class: 'muted' }, LIB.mode === 'cutouts' ? 'Select a cut. Double-click opens it in the editor.'
    : LIB.mode === 'texts' ? 'Every text read, each beside the part it comes from.' : LIB.mode === 'trash' ? 'Each entry has its own Put back and Delete now.'
    : 'Select a source. Double-click opens it in the editor.')));
  const it = d.item;
  const roleName = { view: 'Source', front: 'Front', back: 'Back', detail: 'Detail', edit: 'Edited copy', cutout: 'Cut' };
  side.append(group(it.title || '(untitled)',
    h('div', { class: 'small muted' }, [it.kind, it.date, it.batch].filter(Boolean).join(' · ')),
    h('div', { class: 'btns' }, h('button', { class: 'btn default', title: 'Opens here; ⌘-click: in a new tab', onclick: e => libOpen(it.uuid, e) }, 'Open'),
      h('button', { class: 'btn', title: 'The source and its cuts go to the library’s Trash', onclick: () => libTrash({ items: [it.uuid] }, `“${it.title}” and its cuts`) }, 'Move to Trash'))),
    keptGroup(d),
    archiveGroup(d),
    (() => { const cuts = d.assets.filter(a => a.role === 'cutout'); return group(`Cuts (${cuts.length})`, cuts.length ? h('div', { class: 'libcuts' }, ...cuts.map(a => a.rel ? h('img', { title: a.original_name + ' · click: open · ⌘-click: new tab', src: `/api/thumb?${qs({ rel: a.rel, size: 256 })}&v=${PREV_V}`, style: { background: bgCss() }, onclick: e => openLoc('scan:' + a.rel, e) }) : null))
      : h('div', { class: 'small muted' }, 'Not cut yet: open it, find the parts, Cut.')); })(),
    group(`Source and other files (${d.assets.filter(a => a.role !== 'cutout').length})`, ...d.assets.filter(a => a.role !== 'cutout').map(a => h('div', { class: 'libasset' },
      a.rel ? h('img', { src: `/api/thumb?${qs({ rel: a.rel, size: 256 })}&v=${PREV_V}` }) : h('div', { class: 'noimg' }),
      h('div', { class: 'f' }, h('b', {}, roleName[a.role] || a.role), a.made_with ? h('span', { class: 'muted' }, ` · ${a.made_with}`) : null,
        h('div', { class: 'small muted' }, `${a.width || '?'} × ${a.height || '?'} px${a.dpi ? ` · ${Math.round(a.dpi)} dpi` : ''} · ${a.bits || 8} bit · ${fmtSize(a.size)}`),
        a.capture ? h('div', { class: 'small muted', title: 'How this file arrived (recorded when it was made)' }, a.capture.how === 'scanner'
          ? `Scanned ${new Date(a.capture.captured_at).toLocaleString()} · ${(a.capture.device || '').split(':').pop()} · ${a.capture.settings.res} dpi · ${a.capture.settings.mode}${a.capture.settings.area ? ` · area ${Math.round(a.capture.settings.area[2])} × ${Math.round(a.capture.settings.area[3])} mm` : ' · whole bed'}`
          : `Added ${new Date(a.capture.captured_at).toLocaleString()} as “${a.capture.name}”`) : null,
        h('div', { class: 'small muted', title: 'SHA-256: the file is always this one (fixity)' }, `${a.storage} · ${a.sha256.slice(0, 12)}…`),
        h('div', { class: 'btns' }, ...(LIB.editors || []).slice(0, 3).map(app => h('button', { class: 'btn small', title: `A lossless working copy opens in ${app}; every save comes back here as a new version. The file itself never changes.`, onclick: () => libEditIn(a, app) }, `Edit in ${app}`)),
          a.rel ? h('button', { class: 'btn small', onclick: e => openLoc('scan:' + a.rel, e) }, 'Cut / read') : null))))),
    group(`Selections (${d.regions.length})`, ...(d.regions.length ? d.regions.map((g, i) => h('div', { class: 'libregion' + (LIB.hilite === g.uuid ? ' hilite reveal' : ''), 'data-region': g.uuid, style: { borderLeftColor: g.color || COLORS[i % COLORS.length] } },
      h('div', { class: 'lrh' }, h('span', { class: 'sw', style: { background: g.color || COLORS[i % COLORS.length] } }), h('b', {}, g.label || `${g.kind} ${i + 1}`),
        g.export_on ? null : h('span', { class: 'muted small' }, ' · out of the cut')),
      g.object ? objectLine(g.object) : null,
      // il ritaglio di questa zona e il suo testo, insieme
      h('div', { class: 'lrbody' },
        g.cutout?.rel ? h('img', { class: 'lrcut', title: g.cutout.name, src: `/api/thumb?${qs({ rel: g.cutout.rel, size: 256 })}&v=${PREV_V}&t=${encodeURIComponent(g.cutout.at)}`, style: { background: bgCss() } })
          : h('div', { class: 'lrcut none', title: 'Not cut yet' }, 'no cut'),
        h('div', { class: 'f' },
          g.cutout ? h('div', { class: 'small muted' }, g.cutout.name) : null,
          g.text ? h('div', { class: 'small lrtext' }, g.text.plain.slice(0, 400) + (g.text.plain.length > 400 ? '…' : '')) : h('div', { class: 'small muted' }, 'No text read.'),
          g.text ? h('div', { class: 'small muted' }, `${g.text.model || g.text.engine}${g.text.corrected_version ? ` · corrected ×${g.text.corrected_version}` : ''}`) : null)))) : [h('div', { class: 'small muted' }, 'None yet: open it and Detect.')])),
    group('History', ...d.events.slice(0, 12).map(e => h('div', { class: 'small' }, h('span', { class: e.outcome === 'ok' ? 'muted' : 'warn' }, new Date(e.at).toLocaleString() + ' · '), e.type))));
}

// ------------------------------------------------------------ oggetti: parti che sono lo stesso pezzo di carta
// Fronte e retro, le due pagine di una doppia, un disegno scandito in due volte. L'unione sta nella libreria (un legame
// fra le parti, niente file): ogni vista la mostra, il posto dell'oggetto vale per i suoi lati, separare la scioglie.
const SIDES = ['front', 'back', 'left', 'right', 'top', 'bottom', 'inside', 'outside'];
const sideSelect = (value, onchange) => h('select', { class: 'f', title: 'Which side or page this part is', onchange: e => onchange(e.target.value) },
  h('option', { value: '', selected: !value }, '— side'), ...SIDES.map(x => h('option', { value: x, selected: value === x }, x)),
  ...(value && !SIDES.includes(value) ? [h('option', { value, selected: true }, value)] : []), h('option', { value: '…' }, 'other…'));
const cutOfSheet = sh => { const n = S.names?.[sh.id]; return n ? (n.startsWith('cut/') ? n : null) : null; };
// dopo unire o separare: tutte le viste aperte si rifanno dalla libreria
async function objectsChanged() {
  if (S.view === 'library') { if (LIB.sel) LIB.detail = await api.get('library/item', { uuid: LIB.sel }).catch(() => LIB.detail); await libLoad(); }
  if (S.view === 'editor' && S.rel) { S.where = await api.get('library/where', { rel: S.rel }).catch(() => S.where); }
  renderSide();
}
// la riga "lato di un oggetto" sotto una parte, con gli altri lati da aprire e il modo di separarla
function objectLine(o, selfRef) {
  const others = o.parts.filter(p => p.side !== o.side || p.position !== o.position);
  const open = p => e => { e.preventDefault(); if (p.cut?.rel) openLoc('scan:' + p.cut.rel, e); else if (p.studio_rel) openRevealed(p.studio_rel, { id: p.studio_id }, e); };
  return h('div', { class: 'small objline', title: 'This part is one side of an object: the same piece of paper as the others' },
    '⧉ ', h('b', {}, o.side || 'side'), ` of “${o.title}”`, others.length ? [' · with '] : null,
    ...others.flatMap((p, i) => [i ? ', ' : null, h('a', { href: '#', title: `Open ${p.cut ? 'its cut' : 'its source'} · ⌘-click: new tab`, onclick: open(p) }, `${p.side || p.label} (${p.title})`)]),
    ' · ', h('a', { href: '#', title: 'Show all the sides of the object in the main view (⌘-click: in a new tab)', onclick: e => { e.preventDefault(); openLoc('object:' + o.uuid, e); } }, 'object'),
    selfRef ? [' · ', h('a', { href: '#', title: 'This part leaves the object (the others stay joined if they are two or more)', onclick: async e => { e.preventDefault(); await api.post('library/separate', { parts: [selfRef] }); status('Separated'); objectsChanged(); } }, 'separate')] : null);
}
// il pannello di un oggetto: titolo, i lati nell'ordine (lato, apri, separa), il posto
function objectGroup(o) {
  const title = h('input', { type: 'text', class: 'f', value: o.title || '', title: 'The name of the object', onchange: async e => { await api.post('library/join', { object: o.uuid, parts: [], title: e.target.value }); status('Renamed'); objectsChanged(); } });
  const open = p => e => { if (p.cut?.rel) openLoc('scan:' + p.cut.rel, e); else if (p.studio_rel) openRevealed(p.studio_rel, { id: p.studio_id }, e); };
  return group(`Object · ${o.n} sides`,
    h('div', { class: 'small muted' }, 'These parts are the same piece of paper. Each keeps its own cut and text; the object has one place.'),
    h('div', { class: 'row' }, h('label', {}, 'Name'), title),
    ...o.parts.map(p => h('div', { class: 'libregion', style: { borderLeftColor: p.color || '#8a96a6' } },
      h('div', { class: 'lrh' }, h('b', {}, p.side || p.label), h('span', { class: 'muted small' }, ` · ${p.title} › ${p.label}`)),
      h('div', { class: 'lrbody' },
        p.cut?.rel ? h('img', { class: 'lrcut', title: p.cut.name + ' · click: open', src: `/api/thumb?${qs({ rel: p.cut.rel, size: 256 })}&v=${PREV_V}`, style: { background: bgCss(), cursor: 'pointer' }, onclick: open(p) }) : h('div', { class: 'lrcut none', title: 'Not cut yet' }, 'no cut'),
        h('div', { class: 'f' },
          h('div', { class: 'row' }, sideSelect(p.side, async v => { if (v === '…') v = prompt('Which side or page is this part?', p.side || '') || ''; await api.post('library/join', { object: o.uuid, parts: [p.region], sides: { [p.region]: v } }); objectsChanged(); })),
          h('div', { class: 'btns' }, h('button', { class: 'btn small', onclick: open(p) }, p.cut ? 'Open cut' : 'Open source'),
            h('button', { class: 'btn small', title: 'This part leaves the object (the others stay joined if they are two or more)', onclick: async () => { await api.post('library/separate', { parts: [p.region] }); status('Separated'); objectsChanged(); } }, 'Separate')))))),
    h('div', { class: 'row' }, h('label', {}, 'Place'), placeSelect(o.place, v => libPut({ items: [o.uuid], place: v }).then(objectsChanged), 'Not placed')),
    o.kept?.address ? h('div', { class: 'small muted' }, `${o.kept.path} · ${o.kept.address.replace(/ · \?$/, '')}`) : h('div', { class: 'small muted' }, 'Not placed: each side follows its own source.'),
    h('div', { class: 'btns' }, h('button', { class: 'btn small', title: 'The object dissolves: the parts stay as they are, each with its own cut', onclick: async () => {
      if (await choose('Separate all', `Separate the ${o.n} sides of “${o.title}”?`, 'The parts and their cuts stay exactly as they are; only the link between them goes.', [['yes', 'Separate', true], [null, 'Cancel']]) !== 'yes') return;
      await api.post('library/separate', { object: o.uuid }); status('Separated'); objectsChanged(); } }, 'Separate all')));
}
async function objectDialog(uuid) {
  const o = await api.get('library/object', { uuid }).catch(() => null);
  if (!o || o.error) return status('No such object any more');
  dialog(o.title || 'Object', null, h('div', { style: { width: '460px' } }, objectGroup(o)), [['Close', () => true, true]]);
}
// girare dai menu rapidi (clic destro su una miniatura): un taglio gira lui; una fonte gira i suoi tagli (e le loro
// parti); un lavoro dietro le quinte, le miniature girano intanto
async function turnRels(rels, deg) {
  rels = rels.filter(Boolean);
  if (!rels.length) return status('Nothing cut yet to turn: open the source and turn its parts');
  const r = await api.post('jobs', { kind: 'rotate', rels, deg }).catch(e => ({ error: e.message }));
  status(r.error || `Turning ${rels.length} cut(s) ${deg > 0 ? 'right' : 'left'}, losslessly, in the background`); pollJobs();
}
async function cutsOfSource(uuid) {
  const d = await api.get('library/item', { uuid }).catch(() => null);
  return (d?.assets || []).filter(a => a.role === 'cutout' && a.rel).map(a => a.rel);
}
async function turnSources(uuids, deg) { const rels = []; for (const u of uuids) rels.push(...await cutsOfSource(u)); return turnRels(rels, deg); }
const turnItems = (fn) => [{ label: 'Turn left', do: () => fn(-90) }, { label: 'Turn right', do: () => fn(90) }];
// la vista di un oggetto (fronte e retro, una doppia pagina, un disegno in due scansioni): tutti i lati nella cornice
// principale, uno dopo l'altro (di base) o affiancati; un clic su un lato lo apre nell'editor
const OBJ = { names: {}, o: null, mode: store('objmode') || 'seq' };
async function openObject(uuid) { OBJ.uuid = uuid; await go('object', 'object:' + uuid); }
async function renderObjectView() {
  const main = $('#main'); main.innerHTML = '';
  const uuid = OBJ.uuid, o = await api.get('library/object', { uuid }).catch(() => null);
  if (S.view !== 'object' || OBJ.uuid !== uuid) return;
  if (!o || o.error) { main.append(h('div', { class: 'empty', style: { padding: '24px' } }, 'This object is gone (separated, or in the Trash).')); return; }
  OBJ.o = o; OBJ.names[uuid] = o.title || 'Object'; renderTabs(); renderSide();
  const seg = (m, l, t) => h('div', { class: 'seg' + (OBJ.mode === m ? ' on' : ''), title: t, onclick: () => { OBJ.mode = m; store('objmode', m); renderObjectView(); } }, l);
  main.append(addressBar(null, null, `Library · Cuts · ⧉ ${o.title || 'Object'} · ${o.n} sides`),
    h('div', { class: 'libbar objbar' }, h('b', {}, '⧉ ' + (o.title || 'Object')), h('span', { class: 'muted' }, ` · ${o.n} sides · the same piece of paper`),
      h('div', { class: 'segs libsegs' }, seg('seq', 'One after the other', 'Each side full width, one under the other'), seg('side', 'Side by side', 'All sides next to each other, the same height')),
      h('div', { class: 'grow' }),
      h('button', { class: 'btn small', onclick: () => { libMode('cutouts'); } }, 'Back to Cuts')));
  const box = h('div', { class: 'objview ' + OBJ.mode });
  for (const p of o.parts) {
    const label = [p.side, p.label].filter(Boolean).join(' · ') || 'side';
    box.append(h('figure', { class: 'objside', style: { borderTopColor: p.color || '#8a96a6' } },
      p.cut?.rel ? h('img', { src: `/api/thumb?${qs({ rel: p.cut.rel, size: 1600 })}&v=${PREV_V}`, style: { background: bgCss() }, title: 'Click: open this side · ⌘-click: in a new tab',
        onclick: e => openLoc('scan:' + p.cut.rel, e) })
        : h('div', { class: 'objnone', title: 'Not cut yet: click to open its source', onclick: e => openRevealed(p.studio_rel, { id: p.studio_id }, e) }, 'not cut yet'),
      h('figcaption', {}, h('b', {}, label), p.title ? h('span', { class: 'muted' }, ' · ' + p.title) : null)));
  }
  main.append(box);
}
// unire: le parti date (ogni riga: tenerla, il lato), il nome; parts: [{ref, label, title, rel, side}]
function joinDialog(parts) {
  if (parts.length < 2) return status('Choose at least two parts to join');
  const name = h('input', { type: 'text', class: 'f', value: parts[0].title?.replace(/\.[^.]+$/, '') || '' });
  const rows = parts.map((p, i) => ({ p, on: true, side: p.side || (parts.length === 2 ? ['front', 'back'][i] : ''), sel: null }));
  const body = h('div', { style: { width: '520px', lineHeight: 1.6 } },
    h('div', { class: 'small muted' }, 'The same piece of paper, seen more than once: front and back, the two pages of a double page, a drawing scanned in two goes. Nothing is copied or merged: the parts stay as they are, each with its own cut; the library knows they are one object and shows them together. The object has one place.'),
    h('div', { class: 'row' }, h('label', {}, 'Name'), name),
    h('div', { class: 'gh', style: { marginTop: '8px' } }, 'Sides, in this order'),
    ...rows.map(r => h('div', { class: 'row', style: { alignItems: 'center' } },
      h('input', { type: 'checkbox', checked: true, onchange: e => r.on = e.target.checked }),
      r.p.rel ? h('img', { src: `/api/thumb?${qs({ rel: r.p.rel, size: 256 })}&v=${PREV_V}`, style: { width: '44px', height: '44px', objectFit: 'contain', background: bgCss(), border: '1px solid #d5dfe9' } }) : h('div', { style: { width: '44px' } }),
      h('div', { class: 'f' }, h('b', {}, r.p.label), h('div', { class: 'small muted' }, r.p.title)),
      (r.sel = sideSelect(r.side, v => { if (v === '…') { v = prompt('Which side or page is this part?', r.side) || ''; } r.side = v; })))));
  dialog('Join as one object', `${parts.length} parts`, body, [['Join', async () => {
    const on = rows.filter(r => r.on);
    if (on.length < 2) { status('An object needs at least two parts'); return false; }
    const refs = on.map(r => r.p.ref), sides = {};
    on.forEach(r => { sides[typeof r.p.ref === 'object' ? r.p.ref.id : r.p.ref] = r.side; });
    const res = await api.post('library/join', { parts: refs, sides, title: name.value.trim() }).catch(e => ({ error: e.message }));
    if (res.error) { status(res.error); return false; }
    status(`Joined as “${name.value.trim() || parts[0].title}”`); objectsChanged();
  }, true], ['Cancel', () => true]]);
}
// dalle fonti scelte (galleria o libreria): tutte le loro parti, da unire
async function joinFromRels(rels) {
  const parts = [];
  for (const rel of rels) {
    const w = await api.get('library/where', { rel }).catch(() => null);
    if (!w?.item) continue;
    const d = await api.get('library/item', { uuid: w.item }).catch(() => null);
    for (const g of d?.regions || []) parts.push({ ref: g.uuid, label: g.label || `${g.kind} ${g.position + 1}`, title: d.item.title, rel: g.cutout?.rel || null, side: g.object?.side });
  }
  if (parts.length < 2) return status('These sources have fewer than two parts: find the parts first (Detect, or Pass whole)');
  joinDialog(parts);
}

// ------------------------------------------------------------ dove sono le cose (posti, numeri, categorie)
// Come l'archivio del sito: un posto tiene cose e altri posti; ogni foglio e' in un posto solo, con un numero li'.
// Un foglio senza posto suo ha quello della sua fonte. Le regole le tiene la libreria: qui si sceglie.
async function libPlaces() { const r = await api.get('library/places').catch(() => ({ places: [], categories: [] })); LIB.places = r.places; LIB.cats = r.categories; LIB.trashN = (await api.get('library/trash').catch(() => [])).length; }
const placeLabel = p => `${p.address.replace(/ · \?$/, '')}  ${p.name}`;
function placeTree(node) {
  const ps = LIB.places || [], kids = u => ps.filter(p => (p.parent || null) === u);
  const mk = p => node(p.name, p.kind === 'work' ? I.pics : I.folder, 'place:' + p.uuid, { count: p.things || null, sel: S.view === 'library' && LIB.place === p.uuid,
    kids: kids(p.uuid).map(mk), onclick: () => openLib('place', p.uuid) });
  return h('div', { class: 'tree' }, ...kids(null).map(mk), h('div', { class: 'node muted', onclick: () => placeDialog() }, h('span', { class: 'tw' }), '+ New place…'));
}
function placeSelect(value, onchange, empty) {
  const sel = h('select', { class: 'f', onchange: async e => { if (e.target.value === '__new') { const u = await placeDialog(); if (u) onchange(u); else e.target.value = value || ''; return; } onchange(e.target.value || null); } },
    h('option', { value: '' }, empty), ...(LIB.places || []).map(p => h('option', { value: p.uuid, selected: p.uuid === value }, placeLabel(p))), h('option', { value: '__new' }, 'New place…'));
  return sel;
}
function catSelect(value, onchange, empty) {
  return h('select', { class: 'f', onchange: e => onchange(e.target.value || null) }, h('option', { value: '' }, empty),
    ...(LIB.cats || []).map(c => h('option', { value: c.key, selected: c.key === value }, c.label)));
}
// un posto nuovo (o da cambiare): nome, dentro quale, numero li', se e' un'opera che tiene cose
function placeDialog(p = {}) {
  return new Promise(res => {
    const name = h('input', { class: 'f', value: p.name || '', placeholder: 'Box 24, Folder 5, Chest of drawers…' });
    const num = h('input', { class: 'f', type: 'number', min: 1, value: p.number || '', placeholder: 'empty: the archive gives it', style: { width: '160px' } });
    let parent = p.parent || null;
    const kind = h('select', { class: 'f' }, h('option', { value: 'storage' }, 'Storage (box, folder, drawer)'), h('option', { value: 'work', selected: p.kind === 'work' }, 'A work that keeps things (a book, a folder that is a work)'));
    const err = h('div', { class: 'warn small' });
    const body = h('div', { style: { width: '440px', display: 'grid', gap: '8px' } },
      h('label', {}, 'Name', name), h('label', {}, 'Kept in', placeSelect(parent, v => { parent = v; }, 'Nowhere (outermost)')),
      h('label', {}, 'Number there ', h('span', { class: 'muted small' }, '(numbers run through the whole place; two things there never share one)'), num),
      h('label', {}, 'Kind', kind), err);
    const back = dialog(p.uuid ? 'Place' : 'New place', p.uuid ? `Change “${p.name}”` : 'Where things are kept, as in the archive', body, [
      ...(p.uuid ? [['Delete', async () => { const r = await api.post('library/place', { uuid: p.uuid, delete: true }).catch(e => ({ error: e.message })); if (r.error) { err.textContent = r.error; return false; } await libPlaces(); renderNav(); res(null); }]] : []),
      ['Cancel', () => { res(null); }],
      [p.uuid ? 'Save' : 'Create', async () => {
        const r = await api.post('library/place', { uuid: p.uuid, name: name.value.trim(), parent, number: num.value || null, kind: kind.value }).catch(e => ({ error: e.message }));
        if (r.error) { err.textContent = r.error.replace(/^IntegrityError: /, ''); return false; }
        LIB.places = r.places; renderNav(); if (S.view === 'library') renderSide(); res(r.uuid);
      }, true]]);
    setTimeout(() => name.focus(), 0);
  });
}
async function libPut(body) {
  const r = await api.post('library/put', body).catch(e => ({ error: e.message }));
  if (r.error) { status(r.error.replace(/^IntegrityError: /, '')); return false; }
  await libPlaces(); await libRefresh(); renderNav(); return true;
}
// il gruppo "Dove si tiene" di una fonte: per tutta la fonte e per ogni parte (numero, categoria)
function keptGroup(d) {
  const it = d.item, catName = k => (LIB.cats || []).find(c => c.key === k)?.label || k;
  const addr = h('input', { class: 'f', placeholder: 'or type an address: 24-05, 1 · 24 · 5', style: { width: '100%' }, onkeydown: async e => {
    if (e.key === 'Enter' && e.target.value.trim()) { if (await libPut({ items: [it.uuid], place: null, address: e.target.value.trim() })) status('Placed'); } } });
  return group('Kept in',
    h('div', { class: 'small muted' }, it.kept?.address ? `${it.kept.path} · ${it.kept.address.replace(/ · \?$/, '')}` : 'Not placed yet. Parts without a place of their own follow this.'),
    h('div', { class: 'row' }, h('label', {}, 'Place'), placeSelect(it.place, v => libPut({ items: [it.uuid], place: v }), 'Not placed')),
    h('div', { class: 'row' }, addr),
    h('div', { class: 'row' }, h('label', {}, 'Category'), catSelect(it.category, v => libPut({ items: [it.uuid], category: v }), 'None')),
    ...d.regions.map((g, i) => {
      const k = g.kept || {};
      return h('div', { class: 'keptpart', style: { borderLeftColor: g.color || COLORS[i % COLORS.length] } },
        h('div', { class: 'small' }, h('b', {}, g.label || `Part ${i + 1}`), h('span', { class: 'muted' }, k.address ? ` · ${k.address}` : '')),
        h('div', { class: 'row' }, placeSelect(k.own_place ? k.place : null, v => libPut({ regions: [g.uuid], place: v }), it.place ? 'Same as the source' : 'Not placed'),
          h('input', { class: 'f', type: 'number', min: 1, placeholder: 'No.', title: 'Its number in the place (empty: the archive gives the next free one)', value: k.number || '', style: { width: '64px' }, disabled: !k.place,
            onchange: e => libPut({ regions: [g.uuid], place: k.place, number: e.target.value || null }) })),
        h('div', { class: 'row' }, catSelect(k.own_category ? k.category : null, v => libPut({ regions: [g.uuid], category: v }), it.category ? `Same as the source (${catName(it.category)})` : 'No category')));
    }));
}

// il gruppo "Archive" di una fonte: ogni parte e' un record dell'archivio (il sito), con il suo testo; la fonte
// e' il record di cui le parti sono "Part of". Mandare due volte aggiorna solo testo, misure e file del taglio.
function archiveGroup(d) {
  const it = d.item, parts = d.regions.filter(g => g.part);
  const box = h('div', { class: 'small muted' }, 'Looking…');
  const sel = h('select', { class: 'f', title: 'How the transcribed texts travel' },
    h('option', { value: 'inline' }, 'Text inside each part (Inscriptions)'),
    h('option', { value: 'both' }, 'Inside each part, and a record of its own too'),
    h('option', { value: 'records' }, 'A record of its own per text only'));
  sel.value = store('archivetexts') || 'inline';
  sel.onchange = () => store('archivetexts', sel.value);
  const run = async body => {
    status('Preparing for the archive…', true);
    const r = await api.post('library/archive', { items: [it.uuid], texts: sel.value, ...body }).catch(e => ({ error: e.message }));
    if (r.error) return status(r.error);
    status(`Archive job started (${r.id}): see Jobs`); pollJobs?.();
  };
  const pack = async () => {
    const r = await api.post('choose_folder', { prompt: 'Write the archive package into' });
    if (r.dir) run({ dir: r.dir });
  };
  (async () => {
    const a = await api.get('library/archive', { uuids: [it.uuid, ...parts.map(g => g.part.uuid)].join(',') }).catch(() => null);
    box.innerHTML = '';
    if (!a) return box.append('The archive is not reachable.');
    const sent = a.sent || {}, n = parts.filter(g => sent[g.part.uuid]).length;
    box.append(h('div', {}, `${parts.length} part(s) as records${sent[it.uuid] ? ', source sent' : ''}; ${n} already in the archive.`),
      a.url ? h('div', { class: 'small muted' }, `${a.url}${a.has_token ? '' : ' · no token in the Keychain yet (Library menu › Archive site)'}`) : h('div', { class: 'small muted' }, 'No archive connected yet (Library menu › Archive site). A package works without one.'),
      ...parts.map((g, i) => h('div', { class: 'small', style: { borderLeft: `3px solid ${g.color || COLORS[i % COLORS.length]}`, paddingLeft: '6px', margin: '2px 0' } },
        h('b', {}, g.label || `Part ${i + 1}`), h('span', { class: 'muted' }, sent[g.part.uuid] ? ` · in the archive since ${new Date(sent[g.part.uuid].at).toLocaleDateString()}` : ' · not sent yet'))),
      h('div', { class: 'row', style: { marginTop: '6px' } }, h('label', {}, 'Texts'), sel),
      h('div', { class: 'btns' },
        h('button', { class: 'btn small default', disabled: !(a.url && a.has_token), title: 'Each part becomes a draft record on the site (Directus); the source is their “Part of”. Sent again: only text, size and the cut file change. Needs a token allowed to create records and files.', onclick: () => run({}) }, 'Send to archive'),
        h('button', { class: 'btn small', title: 'A folder with records.json and the cut files, for the archive’s importer', onclick: pack }, 'Package…')));
  })();
  return group('Archive', box);
}

// ------------------------------------------------------------ ricerca
// scansioni e ritagli di tutte le cartelle, etichette e testo letto, argomenti d'aiuto; Invio apre il
// primo risultato, e le ultime righe chiedono all'assistente o a Claude. Nella galleria filtra anche.
function searchBox() {
  const wrap = h('div', { class: 'searchwrap' });
  const pop = h('div', { class: 'searchpop' });
  let seq = 0, items = [], timer = null;
  const inp = h('input', { class: 'search', placeholder: 'Search scans, text, help…', value: S.filter,
    oninput: e => { S.filter = e.target.value; if (S.view === 'gallery') renderGallery(); clearTimeout(timer); timer = setTimeout(run, 180); },
    onkeydown: e => {
      if (e.key === 'Escape') { inp.value = ''; S.filter = ''; pop.classList.remove('on'); if (S.view === 'gallery') renderGallery(); inp.blur(); }
      if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); run().then(() => items[0]?.do()); }
    },
    onfocus: () => { if (inp.value.trim()) run(); }, onblur: () => setTimeout(() => pop.classList.remove('on'), 200) });
  async function run() {
    const q = inp.value.trim(), my = ++seq;
    if (!q) { pop.classList.remove('on'); items = []; return; }
    const r = await api.get('search', { q }).catch(() => ({ files: [], objects: [], text: [], help: [] }));
    if (my !== seq) return;
    items = [];
    const sect = (title, list) => { if (list.length) { pop.append(h('div', { class: 'sh' }, title)); list.forEach(x => { items.push(x); pop.append(h('div', { class: 'si', onmousedown: e => { e.preventDefault(); pop.classList.remove('on'); x.do(e); } }, x.label, x.sub ? h('small', {}, x.sub) : null)); }); } };
    pop.innerHTML = '';
    sect('Scans and cuts', r.files.map(f => ({ label: f.name, sub: f.rel.split('/').slice(0, -1).join(' › '), do: e => (e?.metaKey ? newTab('scan:' + f.rel, e) : openScan(f.rel)) })));
    // un oggetto: la sua tessera fra i tagli, accesa
    sect('Objects', (r.objects || []).map(o => ({ label: '⧉ ' + o.title, sub: o.sides.join(' · ') + (o.snippet ? ' · …' + o.snippet + '…' : ''), do: () => libRevealObject(o.uuid) })));
    // un testo trovato apre il taglio che lo mostra (⌘: in una scheda nuova); ⌥-clic, o senza taglio, la fonte
    // con la parte scelta. Le aree di testo dentro una parte (strisce lette con "Read a box") contano come la parte
    sect('Labels and text', r.text.map(t => ({
      label: (t.cut ? t.cut.split('/').pop() : t.rel.split('/').pop()) + (t.label ? ' · ' + t.label : '') + (t.area ? ' › ' + t.area : ''),
      sub: '…' + t.snippet + '…' + (t.cut ? '' : ' · not cut yet: opens the source'),
      do: async e => {
        const words = q.toLowerCase().split(/\s+/).filter(Boolean);
        await openRevealed(t.cut && !e?.altKey ? t.cut : t.rel, t.sheet ? { id: t.sheet } : { all: true }, e);
        if (!wantsTab(e)) findInText(words);
      } })));
    sect('Help', [...r.help.map(x => ({ label: x.title, sub: x.chapter + ' · ' + x.snippet, do: () => showHelpTopic(x.id) })),
                  { label: `Search the help for “${q}”`, do: () => openHelp(q) }]);
    sect('Ask', [{ label: `Ask Claude: “${q}”`, sub: 'can also do jobs for you', do: () => toggleChat(true, 'claude', q) }]);
    pop.classList.add('on');
  }
  wrap.append(inp, pop);
  return wrap;
}
const engName = id => (S.engines.find(e => e.id === id) || { name: id }).name;

// ------------------------------------------------------------ albero a sinistra
const ICON_TOP = { originals: I.pics, cut: I.cut, failed: I.warn, inbox: I.inbox };
function renderNav() { renderNavTree(); updateJobBadge(); }
function renderNavTree() {
  const nav = $('#nav'); nav.innerHTML = '';
  const node = (label, icon, key, { count, kids, onclick, sel, more } = {}) => {
    const wrap = h('div', { class: S.open.has(key) ? 'open' : '' });
    const loc = key.startsWith('v:') ? 'view:' + key.slice(2) : /^(series|place):/.test(key) ? key : 'dir:' + key;
    const row = h('div', { class: 'node' + (sel ? ' sel' : ''), 'data-key': key, onclick: e => (wantsTab(e) && key !== 'v:settings' ? newTab(loc, e) : onclick?.(e)), ondblclick: () => kids && toggle(),
      onauxclick: e => { if (e.button === 1 && key !== 'v:settings') { e.preventDefault(); newTab(loc, e); } },
      oncontextmenu: key === 'v:settings' ? null : e => { e.preventDefault(); tabMenu(row, loc, onclick, more || []); } },
      h('span', { class: 'tw', onclick: e => { e.stopPropagation(); toggle(); } }, kids?.length ? (S.open.has(key) ? '◢' : '▷') : ''),
      svg(icon), h('span', {}, label), count != null ? h('span', { class: 'count', id: key === 'v:jobs' ? 'jobcount' : null }, count) : null);
    function toggle() { S.open.has(key) ? S.open.delete(key) : S.open.add(key); renderNav(); }
    wrap.append(row);
    if (kids?.length) wrap.append(h('div', { class: 'kids', style: { paddingLeft: '14px' } }, kids));
    return wrap;
  };
  queueMicrotask(() => $$('#nav h4').forEach(x => { const key = 'n:' + x.textContent; x.classList.toggle('shut', SHUT.has(key)); x.onclick = () => shutToggle(key, x); }));
  // le cartelle non sono la struttura: fonti e tagli si guardano per serie e per posto; restano due cartelle vere,
  // le scansioni da guardare (To check) e quelle appena arrivate (Inbox, finche' l'agente non le archivia)
  const top = n => (S.tree || []).find(t => t.name === n);
  const folderNode = (n, label, always) => {
    const t = top(n);
    return t && (always || t.count) ? [node(label, ICON_TOP[n], t.rel, { count: t.count || null, sel: (S.view === 'gallery' || S.view === 'editor') && (S.dir || '').split('/')[0] === n, onclick: () => openDir(t.rel) })] : [];
  };
  nav.append(h('h4', {}, 'Library'), h('div', { class: 'tree' },
      node('Sources', I.pics, 'v:library', { sel: S.view === 'library' && LIB.mode === 'objects', onclick: () => libMode('objects') }),
      node('Cuts', I.cut, 'v:library-cutouts', { sel: S.view === 'library' && LIB.mode === 'cutouts', onclick: () => libMode('cutouts') }),
      node('Texts', I.text, 'v:library-texts', { sel: S.view === 'library' && LIB.mode === 'texts', onclick: () => libMode('texts') }),
      node('To cut', I.tocut, 'v:library-tocut', { count: LIB.toCutN || null, sel: S.view === 'library' && LIB.mode === 'objects' && !!LIB.uncut, onclick: libToCut,
        title: 'Sources with no cut yet, your work queue. ⌘J opens the next one' }),
      ...folderNode('failed', 'To check', true), ...folderNode('inbox', 'Inbox'),
      node('Trash', I.trash, 'v:library-trash', { count: LIB.trashN || null, sel: S.view === 'library' && LIB.mode === 'trash', onclick: () => libMode('trash') })),
    // le serie vengono dal catalogo (non dalle cartelle)
    ...((LIB.seriesList || []).length ? [h('h4', {}, 'Series')] : []),
    ...((LIB.seriesList || []).length ? [h('div', { class: 'tree' }, ...LIB.seriesList.filter(x => x.items).map(x =>
      node(x.name || 'No series', I.folder, 'series:' + (x.uuid || 'none'), { count: x.items, sel: S.view === 'library' && LIB.series === (x.uuid || 'none'),
        onclick: () => openLib('series', x.uuid || 'none'),
        more: x.uuid ? [{ label: 'Rename…', do: () => renameSeriesDialog(x) }, { label: 'Move to Trash…', do: () => trashSeries(x) }] : [] })))] : []),
    h('h4', {}, 'Places'), placeTree(node),
    h('h4', {}, 'Studio'), h('div', { class: 'tree' },
    node('Jobs', I.jobs, 'v:jobs', { sel: S.view === 'jobs', onclick: () => go('jobs'), count: '' }),
    node('Scanners', I.scanner, 'v:scanners', { sel: S.view === 'scanners', onclick: () => go('scanners') }),
    node('Scripts', I.script, 'v:scripts', { sel: S.view === 'scripts', onclick: () => go('scripts') }),
    node('Add-ons', I.addon, 'v:addons', { sel: S.view === 'addons', onclick: () => go('addons') }),
    node('Settings', I.gear, 'v:settings', { onclick: settingsDialog }),
    node('Help', I.help, 'v:help', { sel: S.view === 'help', onclick: () => openHelp() }),
  ), ...(S.version ? [h('div', { class: 'small muted', style: { padding: '14px 10px 4px' } }, `Scan Studio ${S.version.replace('-', ' ')}`)] : []));
}

// ------------------------------------------------------------ viste
async function go(view, loc) {
  if (['jobs', 'scanners', 'scripts', 'addons', 'library', 'help', 'object'].includes(view)) remember(loc || 'view:' + view);
  if (S.view === 'editor' && view !== 'editor') leaveEditor();
  S.view = view;
  renderCmdbar(); renderNav(); renderNavbar();
  if (view === 'gallery') renderGallery();
  if (view === 'jobs') { renderJobs(); pollJobs(); }                 // la lista fresca: anche le scansioni in corso
  if (view === 'scanners') renderScanners();
  if (view === 'scripts') renderScripts();
  if (view === 'addons') renderAddons();
  if (view === 'library') renderLibrary();
  if (view === 'object') renderObjectView();
  if (view === 'help') renderHelp();
  renderSide();
}
// motore e impostazioni dell'ultimo export della stessa serie: si riprendono entrando nella serie
// (una volta sola: se poi si sceglie un altro motore, resta quello)
async function useRemembered(rel) {
  const m = await api.get('remembered', { rel }).catch(() => null);
  if (!m || m.batch === S.memBatch) return;
  S.memBatch = m.batch;
  const e = m.engine && S.engines.find(x => x.id === m.engine);
  if (!e?.available) return;
  S.engine = e.id; Object.assign(S.params, m.params || {});
  status(`${m.batch}: ${e.name}${m.params?.prompt ? ` “${m.params.prompt}”` : ''}, as in your last cut of this series`);
  renderSide(); if (S.view === 'editor') renderOptions();
}
// una serie dal nome della sua cartella (la chiave d'arrivo: una serie rinominata la tiene)
const seriesOfBatch = b => b && (LIB.seriesList || []).find(x => x.uuid && (x.batch || x.name || '').toLowerCase() === b.toLowerCase());
// la coda di lavoro: le fonti senza tagli (nella libreria), e la prossima da aprire nell'editor (⌘J)
function libToCut() {
  LIB.mode = 'objects'; store('libmode', 'objects'); LIB.uncut = true; LIB.cut = null; LIB.series = null; LIB.place = null; LIB.q = ''; LIB.picks = new Set(); LIB.anchor = null;
  if (S.view === 'library') renderLibrary(); else go('library'); renderNav();
}
async function toCutFresh() { const l = await api.get('library/to_cut').catch(() => null); if (l) LIB.toCutN = l.length; return l || []; }
async function nextToCut(e) {
  const l = await toCutFresh(); renderNavTree();
  const i = l.findIndex(x => x.rel === S.rel), nx = l[i + 1] || l.find(x => x.rel !== S.rel);
  if (!nx) return status('Nothing left to cut');
  status(`${l.length - (i >= 0 ? 1 : 0)} source(s) to cut · ${nx.title || nx.rel.split('/').pop()}`);
  return openLoc('scan:' + nx.rel, e);
}
async function seriesListFresh() { LIB.seriesList = await api.get('library/series').catch(() => LIB.seriesList || []); return LIB.seriesList; }
// originals/<serie> e cut/<serie> (indirizzi di prima, schede salvate, dopo una scansione): la serie nella libreria
async function openFolderAsLib(topName, batch) {
  if (!LIB.seriesList || (batch && !seriesOfBatch(batch))) await seriesListFresh();
  const x = seriesOfBatch(batch);
  LIB.mode = topName === 'cut' ? 'cutouts' : 'objects'; store('libmode', LIB.mode);
  LIB.cut = null; LIB.picks = new Set(); LIB.anchor = null; LIB.place = null; LIB.series = x ? x.uuid : null;
  if (x && topName === 'originals') useRemembered('originals/' + batch);
  await go('library', x ? 'series:' + x.uuid : 'view:library'); renderNav();
}
function renameSeriesDialog(x) {
  // cambia solo il nome: i file restano dove sono, le scansioni nuove con il nome di prima arrivano ancora qui
  const inp = h('input', { class: 'f', value: x.name || '', style: { width: '100%' }, onkeydown: e => { if (e.key === 'Enter') back.querySelector('.foot .default')?.click(); } });
  const err = h('div', { class: 'small', style: { color: '#c00', minHeight: '1.3em', marginTop: '4px' } });
  const back = dialog('Rename series', x.name, h('div', { style: { width: '440px', lineHeight: 1.5 } }, inp, err,
    h('div', { class: 'small muted' }, `Only the name changes: the files stay as they are, and new scans named “${x.batch || x.name} 1, 2…” still come into this series.`)),
    [['Rename', async () => {
      const r = await api.post('library/series/rename', { uuid: x.uuid, name: inp.value }).catch(e => ({ error: e.message }));
      if (r.error) { err.textContent = r.error; return false; }
      status(`Series “${x.name}” is now “${r.name}”`);
      await seriesListFresh(); renderNav(); renderTabs(); if (S.view === 'library') renderLibrary(); else updateNavbar();
    }, true], ['Cancel', () => true]]);
  setTimeout(() => { inp.focus(); inp.select(); }, 0);
}
async function trashSeries(x) {
  // come togliere una cartella: le sue fonti, con i loro tagli, nel cestino della libreria (si rimettono da li')
  const v = await choose('Move to Trash', `Move the series “${x.name}” to the Trash?`,
    `Its ${x.items} source(s) go to the library Trash with their cuts and texts. You can put them back from the Trash until it empties itself (Settings › Library).`,
    [['trash', 'Move to Trash', true], [null, 'Cancel']]);
  if (v !== 'trash') return;
  const r = await api.post('library/series/trash', { uuid: x.uuid }).catch(e => ({ error: e.message }));
  status(r.error || `${r.trashed} source(s) of “${x.name}” moved to the Trash`);
  if (LIB.series === x.uuid) LIB.series = null;
  await seriesListFresh(); renderNav(); if (S.view === 'library') renderLibrary();
}
async function openDir(rel) {
  const m = /^(originals|cut)(?:\/([^/]+))?\/?$/.exec(rel || '');
  if (m) return openFolderAsLib(m[1], m[2]);
  remember('dir:' + rel);
  if (/^originals\/[^/]+/.test(rel)) useRemembered(rel);
  S.dir = rel; S.sel.clear(); S.anchor = null;
  S.open.add(rel.split('/')[0]);
  S.items = await api.get('list', { dir: rel }).catch(e => (status(e.message), []));
  go('gallery');
}
const crumbs = (...parts) => h('div', { class: 'crumbs' }, ...parts);
const TOP_NAMES = { originals: 'Sources', cut: 'Cuts', failed: 'To check', inbox: 'Inbox' };
S.navBack = []; S.navFwd = []; S._here = null; S._navigating = false;
function remember(target) {
  if (!S._navigating && S._here && S._here !== target) { S.navBack.push(S._here); if (S.navBack.length > 100) S.navBack.shift(); S.navFwd = []; }
  S._here = target; updateNavbar();
  const t = TABS.list[TABS.i];
  if (t && t.loc !== target) { t.loc = target; tabsSave(); renderTabs(); }
}
async function goLoc(loc) {
  const [kind, ...rest] = loc.split(':'), arg = rest.join(':');
  S._navigating = true;
  try { if (kind === 'dir') await openDir(arg); else if (kind === 'scan') await openScan(arg); else if (kind === 'series' || kind === 'place') await openLib(kind, arg); else if (kind === 'object') await openObject(arg); else if (arg === 'gallery') await openDir(S.dir || 'originals'); else await go(arg); }
  finally { S._navigating = false; }
}
// ------------------------------------------------------------ schede (come IE7)
// Ogni scheda ricorda dove si trova (scansione, cartella o pagina), avanti/indietro, e per una
// scansione zoom, selezione e annulla. Lo stato dei ritocchi sta sul server: cambiare scheda salva.
// Clic nel posto = nella scheda; ⌘-clic o clic con la rotellina = scheda nuova.
const TABS = { list: [], i: 0 };
function tabLabel(loc) {
  const [kind, ...rest] = (loc || '').split(':'), arg = rest.join(':');
  if (kind === 'scan') return arg.split('/').pop();
  if (kind === 'dir') return TOP_NAMES[arg] || arg.split('/').pop();
  if (kind === 'object') return '⧉ ' + (OBJ.names[arg] || 'Object');
  if (kind === 'series') return (LIB.seriesList || []).find(x => (x.uuid || 'none') === arg)?.name || 'No series';
  if (kind === 'place') return (LIB.places || []).find(p => p.uuid === arg)?.name || 'Place';
  return { jobs: 'Jobs', scanners: 'Scanners', scripts: 'Scripts', addons: 'Add-ons', gallery: 'Scans', library: 'Library', help: 'Help' }[arg] || arg || 'New tab';
}
function tabsSave() { store('tabs', JSON.stringify({ list: TABS.list.map(t => t.loc), i: TABS.i })); }
function renderTabs() {
  const box = $('#tabs'); if (!box) return;
  box.innerHTML = '';
  TABS.list.forEach((t, i) => {
    const rel = t.loc?.startsWith('scan:') ? t.loc.slice(5) : null;
    const working = rel && BUSY[rel];
    box.append(h('div', { class: 'tab' + (i === TABS.i ? ' on' : ''), title: (working ? BUSY[rel] + ' · ' : '') + tabLabel(t.loc),
      onmousedown: e => { e.stopPropagation(); if (e.button === 1) { e.preventDefault(); closeTab(i); } else if (e.button === 0) switchTab(i); } },
      working ? h('span', { class: 'tspin' }) : null,
      h('span', { class: 'tl' }, tabLabel(t.loc)),
      TABS.list.length > 1 ? h('span', { class: 'tx', title: 'Close tab (⌘W)', onmousedown: e => { e.stopPropagation(); if (e.button === 0) closeTab(i); } }, '✕') : null));
  });
  box.append(h('div', { class: 'tab add', title: 'New tab (⌘T)', onmousedown: e => { e.stopPropagation(); if (e.button === 0) newTab(); } }, '+'));
  // nell'app del Dock la striscia per trascinare la finestra lascia passare i clic sulle schede
  const mac = window.webkit?.messageHandlers?.studio;
  if (mac) requestAnimationFrame(() => mac.postMessage({ cmd: 'tabs', w: Math.max(0, box.getBoundingClientRect().right - 30) }));
}
function snapTab() {
  const t = TABS.list[TABS.i]; if (!t) return;
  t.back = S.navBack; t.fwd = S.navFwd;
  t.snap = S.view === 'editor' && S.rel ? { rel: S.rel, hist: S.hist, fut: S.fut, sel: S.selSheet, selSet: [...S.selSet], s: V.s, ox: V.ox, oy: V.oy, tool: S.tool } : null;
}
// dopo openScan: la scheda torna com'era (zoom, selezione, annulla)
function restoreTab(rel) {
  const t = TABS.list[TABS.i], sn = t?.snap;
  if (!sn || sn.rel !== rel) return;
  t.snap = null;
  S.hist = sn.hist; S.fut = sn.fut; V.s = sn.s; V.ox = sn.ox; V.oy = sn.oy;
  const ids = sn.selSet.filter(id => S.st.sheets.some(x => x.id === id));
  if (ids.length) selectIds(ids); else if (S.st.sheets.some(x => x.id === sn.sel)) S.selSheet = sn.sel;
  if (sn.tool && sn.tool !== S.tool) setTool(sn.tool);
}
async function switchTab(i) {
  if (i === TABS.i || !TABS.list[i]) return;
  if (S.view === 'editor') await flushSave();
  snapTab();
  TABS.i = i; const t = TABS.list[i];
  S.navBack = t.back || []; S.navFwd = t.fwd || []; S._here = null;
  tabsSave(); renderTabs();
  await goLoc(t.loc);
  if (t.reveal) { const r = t.reveal; t.reveal = null; applyReveal(r); }
}
// una cosa aperta in una scheda nuova (⌃-clic › Open in new tab, ⌘-clic, rotellina) va dietro, come in un browser:
// si resta dove si e'. ⇧ ci porta subito; una scheda vuota (⌘T, +) e' sempre davanti
async function newTab(loc, e) {
  const front = !loc || !!e?.shiftKey;
  const cur = TABS.list[TABS.i] || null;
  loc = loc || (S.dir ? 'dir:' + S.dir : 'dir:originals');
  const name = tabLabel(loc);
  const have = loc.startsWith('scan:') ? TABS.list.findIndex(t => t.loc === loc) : -1;
  if (have >= 0) {
    // gia' aperta: ci si va solo con ⇧ (e "indietro" riporta qui)
    if (!front) { tabFlash(have); return status(`${name} is already open in a tab`); }
    if (have !== TABS.i) TABS.list[have].opener = cur;
    return switchTab(have);
  }
  if (!front) {
    // dietro la scheda di adesso, dopo quelle aperte da lei prima (in ordine, come un browser)
    let j = TABS.i + 1;
    while (TABS.list[j] && TABS.list[j].opener === cur) j++;
    TABS.list.splice(j, 0, { loc, back: [], fwd: [], opener: cur });
    tabsSave(); renderTabs(); tabFlash(j);
    return status(`Opened in a new tab: ${name} (⇧ to go there at once)`);
  }
  if (S.view === 'editor') await flushSave();
  snapTab();
  TABS.list.splice(TABS.i + 1, 0, { loc, back: [], fwd: [], opener: cur });
  TABS.i += 1; S.navBack = []; S.navFwd = []; S._here = null;
  tabsSave(); renderTabs();
  await goLoc(loc);
}
// la scheda appena aperta dietro (o gia' aperta) si accende un attimo, per vedere dov'e'
function tabFlash(i) {
  requestAnimationFrame(() => { const el = $$('#tabs .tab:not(.add)')[i]; if (!el) return; el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); });
}
async function closeTab(i) {
  if (TABS.list.length < 2) return;
  if (i !== TABS.i) { TABS.list.splice(i, 1); if (i < TABS.i) TABS.i -= 1; tabsSave(); return renderTabs(); }
  if (S.view === 'editor') await flushSave();
  TABS.list.splice(i, 1);
  TABS.i = Math.min(i, TABS.list.length - 1);
  const t = TABS.list[TABS.i];
  S.navBack = t.back || []; S.navFwd = t.fwd || []; S._here = null;
  tabsSave(); renderTabs();
  await goLoc(t.loc);
}
// ⌘-clic o rotellina: in una scheda nuova
const wantsTab = e => e && (e.button === 1 || e.metaKey);
// aprire qualcosa: clic = nella scheda di adesso (con indietro/avanti), ⌘-clic = in una scheda nuova
async function openLoc(loc, e) {
  if (wantsTab(e)) return newTab(loc, e);
  const [kind, ...rest] = loc.split(':'), arg = rest.join(':');
  if (kind === 'scan') return openScan(arg);
  if (kind === 'dir') return openDir(arg);
  if (kind === 'series' || kind === 'place') return openLib(kind, arg);
  if (kind === 'object') return openObject(arg);
  return go(arg);
}
function tabMenu(el, loc, here, more = []) { menu(el, [{ label: 'Open', do: here }, { label: 'Open in new tab', do: () => newTab(loc) }, ...more]); }
// la miniatura riletta adesso (il browser ne teneva una di prima per lo stesso nome: una scansione cestinata, la prossima con il suo numero)
function refreshThumb(el) { $$('img', el).forEach(im => { im.src = im.src.replace(/&r=\d+/, '') + '&r=' + Date.now(); }); status('Thumbnail reloaded'); }
const refreshItem = el => ({ label: 'Refresh thumbnail', do: () => refreshThumb(el) });
const tabOpener = () => { const o = TABS.list[TABS.i]?.opener; return o && TABS.list.includes(o) ? o : null; };
async function navBack() {
  if (!S.navBack.length) {
    const o = tabOpener(); if (!o) return;
    const cur = TABS.list[TABS.i];
    await switchTab(TABS.list.indexOf(o));             // la scheda che l'aveva aperta, com'era
    return closeTab(TABS.list.indexOf(cur));           // e questa si chiude
  }
  S.navFwd.push(S._here); await goLoc(S.navBack.pop());
}
async function navFwd() { if (!S.navFwd.length) return; S.navBack.push(S._here); await goLoc(S.navFwd.pop()); }
function addressBar(dir, file, right, extra) {
  // dir: 'originals/sketchbook' (o null per le pagine dello studio), file: nome della scansione aperta
  const box = h('div', { class: 'addr-field' });
  const chev = (prefix) => {
    const c = h('span', { class: 'addr-chev', title: 'Subfolders' }, '▸');
    c.addEventListener('click', async e => {
      e.stopPropagation();
      let items;
      if (prefix === '') items = S.tree.map(t => ({ label: TOP_NAMES[t.name] || t.name, rel: t.rel }));
      else items = (await api.get('list', { dir: prefix }).catch(() => [])).filter(i => i.dir).map(i => ({ label: `${i.name}  (${i.count})`, rel: i.rel }));
      menu(c, items.length ? items.map(i => ({ label: i.label, do: () => openDir(i.rel) })) : [{ label: 'No subfolders', disabled: true }]);
    });
    return c;
  };
  const seg = (label, onclick, cls) => h('span', { class: 'addr-seg' + (cls ? ' ' + cls : ''), onclick }, label);
  box.append(h('span', { class: 'addr-ico', html: I.pics }));
  if (dir == null) {
    box.append(seg('Studio', null, 'last'));
    if (right) box.append(h('span', { class: 'addr-chev dim' }, '▸'), seg(right, null, 'last'));
  } else if (/^(originals|cut)(\/|$)/.test(dir)) {
    const [topName, batch] = dir.split('/'), mode = topName === 'cut' ? 'cutouts' : 'objects', x = seriesOfBatch(batch);
    const sChev = h('span', { class: 'addr-chev', title: 'Series' }, '▸');
    sChev.addEventListener('click', e => {
      e.stopPropagation();
      const l = (LIB.seriesList || []).filter(s => s.uuid && s.items);
      menu(sChev, l.length ? l.map(s => ({ label: `${s.name}  (${s.items})`, do: () => openFolderAsLib(topName, s.batch || s.name) })) : [{ label: 'No series', disabled: true }]);
    });
    box.append(seg('Library', () => libMode(mode)), h('span', { class: 'addr-chev dim' }, '▸'), seg(LIB_MODE_NAMES[mode], () => libMode(mode)), sChev);
    if (batch) box.append(seg(x ? x.name : batch, () => openFolderAsLib(topName, batch), file ? '' : 'last'), h('span', { class: 'addr-chev dim' }, '▸'));
    if (file) box.append(seg(file, null, 'last'));
  } else {
    box.append(seg('Scans', () => openDir('originals')), chev(''));
    const parts = dir.split('/').filter(Boolean);
    parts.forEach((p, i) => {
      const prefix = parts.slice(0, i + 1).join('/'), last = i === parts.length - 1 && !file;
      box.append(seg(i === 0 ? (TOP_NAMES[p] || p) : p, last ? null : () => openDir(prefix), last ? 'last' : ''), chev(prefix));
    });
    if (file) box.append(seg(file, null, 'last'));
  }
  const nb = (dirn, en, fn, tip) => h('div', { class: 'addr-nav' + (en ? '' : ' off'), title: tip, onclick: fn }, svg(dirn < 0 ? I.prev : I.next));
  return h('div', { class: 'addr' },
    h('div', { class: 'addr-navs' }, nb(-1, S.navBack.length || tabOpener(), navBack, S.navBack.length || !tabOpener() ? 'Back (⌘[)' : `Back to “${tabLabel(tabOpener().loc)}” (closes this tab) (⌘[)`), nb(1, S.navFwd.length, navFwd, 'Forward (⌘])')),
    box, right && dir != null ? h('span', { class: 'sub' }, right) : null, extra || null);
}
// la misura delle miniature (galleria e libreria): livelli fissi, le lenti in alto o ⌘+ e ⌘−; oltre 200 px si chiede la miniatura grande
const TZ = [90, 120, 150, 200, 260, 340];
S.tz = TZ.includes(+store('thumbzoom')) ? +store('thumbzoom') : 150;
const thumbPx = () => S.tz > 200 ? 512 : 256;
function thumbZoom(d) {
  const i = Math.max(0, Math.min(TZ.length - 1, TZ.indexOf(S.tz) + d)); if (TZ[i] === S.tz) return;
  S.tz = TZ[i]; store('thumbzoom', S.tz);
  if (S.view === 'gallery') renderGallery(); else if (S.view === 'library') { $('#libgrid')?.style.setProperty('--th', S.tz + 'px'); libLoad(); }
}
const zoomBtns = () => h('span', { class: 'tzoom' },
  h('span', { class: 'tzb' + (S.tz === TZ[0] ? ' off' : ''), title: 'Smaller thumbnails (⌘−)', onclick: () => thumbZoom(-1), html: I.tzout }),
  h('span', { class: 'tzb' + (S.tz === TZ[TZ.length - 1] ? ' off' : ''), title: 'Larger thumbnails (⌘+)', onclick: () => thumbZoom(1), html: I.tzin }));
const visibleItems = () => S.items.filter(i => !i.dir && (!S.filter || i.name.toLowerCase().includes(S.filter.toLowerCase())));
function selectAll() { visibleItems().forEach(i => S.sel.add(i.rel)); }

// cartella grande con dentro le prime scansioni, infilate tra il dorso e l'aletta
function folderTile(peek = []) {
  const pages = peek.slice(0, 2).map((rel, k) => {
    const x = k ? 31.5 : 29.5, y = k ? 11 : 13.5, rot = k ? 4 : -1.5;
    const src = `/api/thumb?${qs({ rel, size: 256 })}&v=${PREV_V}`.replace(/&/g, '&amp;');
    return `<g transform="rotate(${rot} ${x + 8.5} ${y + 12.5})"><rect x="${x}" y="${y}" width="17" height="25" fill="#fff" stroke="#bdb6a6" stroke-width=".5"/>`
      + `<image href="${src}" x="${x + 1}" y="${y + 1}" width="15" height="23" preserveAspectRatio="xMidYMid slice"/></g>`;
  }).reverse().join('');
  return I.folderBig.replace('<!--pages-->', pages).replace('class="ico"', 'width="96" height="96"');
}

function renderGallery() {
  // ridisegnata (un lavoro finito, la cartella cambiata) resta dov'era: niente salto in cima
  const was = $('#main .gallery'), keep = was && was.dataset.dir === S.dir ? was.scrollTop : 0;
  const main = $('#main'); main.innerHTML = '';
  const items = visibleItems(), busy = busyRels();
  const grid = h('div', { class: 'gallery', tabindex: 0, 'data-dir': S.dir }); grid.style.setProperty('--th', S.tz + 'px');
  const sub = S.items.filter(i => i.dir && (!S.filter || i.name.toLowerCase().includes(S.filter.toLowerCase())));
  // le cartelle come i file: un clic seleziona, doppio clic (o Invio) apre
  sub.forEach(c => grid.append(h('div', { class: 'thumb' + (S.selDir === c.rel ? ' sel' : ''), 'data-folder': c.rel, title: c.name, ondblclick: e => { S.selDir = null; e.metaKey ? newTab('dir:' + c.rel) : openDir(c.rel); },
    onauxclick: e => { if (e.button === 1) { e.preventDefault(); newTab('dir:' + c.rel, e); } },
    oncontextmenu: e => { e.preventDefault(); tabMenu(e.currentTarget, 'dir:' + c.rel, () => openDir(c.rel)); },
    onclick: () => { S.selDir = c.rel; S.sel.clear(); gallerySel(); renderSide(); renderCmdbar(); } },
    h('div', { class: 'pic', html: folderTile(c.peek) }), h('div', { class: 'cap' }, `${c.name} (${c.count})`))));
  if (!items.length && !sub.length) grid.append(h('div', { class: 'empty' }, S.items.length ? 'No scans match the search.' : 'This folder is empty.'));
  items.forEach((it, idx) => {
    const badges = [];
    if (it.done === 'ok') badges.push(h('span', { class: 'badge ok', title: 'Cut by the agent' }, 'cut'));
    if (it.done === 'studio') badges.push(h('span', { class: 'badge studio', title: 'Cut in the studio' }, 'studio'));
    if (it.done === 'failed' || S.dir.startsWith('failed')) badges.push(h('span', { class: 'badge fail' }, 'check'));
    if (it.sheets != null && !it.exported) badges.push(h('span', { class: 'badge edit', title: 'Edited, not cut yet' }, `${it.sheets} ✎`));
    const el = h('div', { class: 'thumb' + (S.sel.has(it.rel) ? ' sel' : '') + (busy.has(it.rel) ? ' working' : ''), 'data-rel': it.rel, title: it.name,
      onclick: e => clickItem(e, it, idx, items), ondblclick: e => (e.metaKey ? newTab('scan:' + it.rel, e) : openScan(it.rel)),
      onauxclick: e => { if (e.button === 1) { e.preventDefault(); newTab('scan:' + it.rel, e); } },
      oncontextmenu: e => { e.preventDefault(); const el = e.currentTarget, rels = S.sel.has(it.rel) && S.sel.size > 1 ? [...S.sel] : [it.rel];
        const turn = async deg => { const cuts = rels.filter(r => r.startsWith('cut/')), srcs = rels.filter(r => !r.startsWith('cut/'));
          const items = srcs.length ? await libItemsFor(srcs) : []; const more = []; for (const x of items) more.push(...await cutsOfSource(x.uuid)); turnRels([...cuts, ...more], deg); };
        tabMenu(el, 'scan:' + it.rel, () => openScan(it.rel), ['-', ...turnItems(turn), '-', refreshItem(el)]); } },
      h('div', { class: 'badges' }, badges),
      h('div', { class: 'pic' }, h('img', { src: `/api/thumb?${qs({ rel: it.rel, size: thumbPx() })}&m=${it.mtime}&v=${PREV_V}`, loading: 'lazy', draggable: 'false', style: /\.png$/i.test(it.name) ? { background: bgCss() } : null })),
      h('div', { class: 'cap' }, it.name));
    grid.append(el);
  });
  const t = S.tree.flatMap(n => [n, ...n.children]).find(n => n.rel === S.dir);
  main.append(addressBar(S.dir, null, `${items.length} item${items.length !== 1 ? 's' : ''}${S.sel.size ? `, ${S.sel.size} selected` : ''}`, zoomBtns()), grid);
  if (keep) grid.scrollTop = keep;
}
function clickItem(e, it, idx, items) {
  if (e.shiftKey && S.anchor != null) {
    const a = items.findIndex(i => i.rel === S.anchor);
    const [lo, hi] = [Math.min(a, idx), Math.max(a, idx)];
    if (!e.metaKey) S.sel.clear();
    items.slice(lo, hi + 1).forEach(i => S.sel.add(i.rel));
  } else if (e.metaKey || e.ctrlKey) {
    S.sel.has(it.rel) ? S.sel.delete(it.rel) : S.sel.add(it.rel); S.anchor = it.rel;
  } else { S.sel = new Set([it.rel]); S.anchor = it.rel; }
  S.selDir = null;
  gallerySel(); renderSide(); renderCmdbar();
}
// la scelta nella galleria si vede senza ridisegnarla: classi, e il conto nella barra
function gallerySel() {
  $$('#main .gallery .thumb[data-rel]').forEach(el => el.classList.toggle('sel', S.sel.has(el.dataset.rel)));
  $$('#main .gallery .thumb[data-folder]').forEach(el => el.classList.toggle('sel', S.selDir === el.dataset.folder));
  const n = visibleItems().length, sub = $('#main .addr .sub');
  if (sub) sub.textContent = `${n} item${n !== 1 ? 's' : ''}${S.sel.size ? `, ${S.sel.size} selected` : ''}`;
}

// ------------------------------------------------------------ pannello a destra
// ------------------------------------------------------------ testo (OCR): tutto qui, accanto al disegno
S.textPane = store('textpane') === '1';
// riquadri letti fuori da ogni parte: aree "sciolte" della fonte, salvate nella libreria come tutto il resto
const looseNext = () => 'l' + (Math.max(0, ...(S.st?.loose || []).map(a => +String(a.id).slice(1) || 0)) + 1);
// le parole cercate segnate in un HTML (fuori dai tag)
function markWords(html, words) {
  return (words || []).reduce((t, w) => t.replace(new RegExp(`(?![^<]*>)(${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'), '<mark>$1</mark>'), html);
}
// dopo un risultato della ricerca: il pannello Testo si apre, il blocco con le parole cercate e' incorniciato e
// le parole sono selezionate nel suo testo; nella vista affiancata sono segnate. Vale finche' resta questa scansione
function findInText(words) {
  if (!words?.length) return;
  S.find = { words, shown: false };
  toggleTextPane(true); renderMirror();
}
function showFound() {
  const f = S.find; if (!f || f.shown) return;
  const pane = $('#textpane'); if (!pane) return;
  const w = f.words[0];
  const ta = [...pane.querySelectorAll('textarea')].find(t => t.value.toLowerCase().includes(w));
  if (!ta) return;                                            // il testo arriva ancora (quelli della libreria): si riprova al prossimo rendering
  f.shown = true;
  const blk = ta.closest('.tarea, .tblock'); blk?.classList.add('found');
  const i = ta.value.toLowerCase().indexOf(w);
  ta.focus({ preventScroll: true }); ta.setSelectionRange(i, i + w.length);
  blk?.scrollIntoView({ block: 'center' });
}
function toggleTextPane(on) {
  S.textPane = on ?? !S.textPane; store('textpane', S.textPane ? '1' : '');
  renderTextPane(); renderCmdbar();
}
let OCR_READERS = null;
async function ocrReaders() {
  // Apple Vision e i modelli di Ollama per il testo gia' scaricati (Add-ons › Text (OCR))
  if (!OCR_READERS) OCR_READERS = (await api.get('addons').catch(() => [])).filter(a => a.group === 'Text (OCR)' && a.ok && a.use)
    .map(a => ({ value: a.use.ocr_engine, label: a.name }));
  return OCR_READERS;
}
function renderTextPane() {
  const pane = $('#textpane'); if (!pane) return;
  pane.classList.toggle('on', S.textPane && S.view === 'editor');
  if (!S.textPane || S.view !== 'editor' || !S.st) return;
  if (pane.contains(document.activeElement) && document.activeElement.tagName === 'TEXTAREA') return;   // non mentre si scrive
  pane.innerHTML = '';
  const sheets = S.st.sheets.filter(inFocus), on = sheets.filter(x => x.on !== false), sel = selSheets();
  const letter = s => on.length > 1 ? 'abcdefghijklmnopqrstuvwxyz'[on.indexOf(s)] || '' : '';
  const reader = h('select', { class: 'f', onchange: async e => {
    if (e.target.value === '__more') { e.target.value = S.settings.ocr_engine || 'vision'; return go('addons'); }
    S.settings = await api.post('settings', { ocr_engine: e.target.value }); status(`Reading text with ${ocrName()}`); renderOptions();
  } }, h('option', { value: S.settings?.ocr_engine || 'vision' }, ocrName()));
  ocrReaders().then(list => { reader.innerHTML = ''; [...list, { value: '__more', label: 'More readers… (Add-ons)' }].forEach(r => reader.append(h('option', { value: r.value, selected: r.value === (S.settings?.ocr_engine || 'vision') }, r.label))); });
  const boxes = S.st.loose || [];
  // i testi della libreria (su un taglio: quelli della sua parte): si rileggono e si scelgono da qui come sulla scansione
  const lib = (S.libTexts || []).map(t => h('div', { class: 'tblock' + (revealsText(t) ? ' reveal' : ''), style: { borderLeft: `4px solid ${t.color}` } },
    h('div', { class: 'tbh' }, h('span', { class: 'sw', style: { background: t.color } }), h('b', {}, t.title), h('small', {}, '› ' + t.region),
      h('small', { style: { marginLeft: 'auto' } }, `${t.model}${t.version ? ` · corrected ×${t.version}` : ''}`),
      t.sid && t.rel ? h('span', { class: 'rr', style: { marginLeft: '6px' }, title: 'Read this text again on its scan, the same pixels (the reading you have now is kept: Versions)', onclick: e => { e.stopPropagation(); rereadLibText(t); } }, '↻') : null,
      t.sid && t.rel ? h('span', { class: 'rr', style: { marginLeft: '2px' }, title: 'Every reading of this text, by each reader: pick the one to use', onclick: e => { e.stopPropagation(); readingVersions({ id: t.sid }, e.currentTarget, t.rel); } }, 'Versions ▾') : null,
      isLibArea(t) ? h('span', { class: 'x', title: 'Remove this area (kept in the history)', onclick: () => removeLibArea(t) }, '✕') : null),
    h('textarea', { rows: Math.min(14, Math.max(3, (t.plain || '').split('\n').length + 1)), spellcheck: false, placeholder: isLibArea(t) ? '(no text found in this area)' : '(read whole: no text found)',
      onchange: async e => { await api.post('library/correct', { reading: t.reading, text: e.target.value }); t.plain = e.target.value; t.version++; status('Text corrected: saved in the library, on its scan and in its cuts'); renderTextPane(); renderMirror(); } }, t.plain || ''),
    t.item ? h('div', { class: 'small' }, h('a', { href: '#', onclick: e => { e.preventDefault(); libReveal(t.item); } }, 'Show in the library')) : null));
  pane.append(
    h('div', { class: 'tph' }, h('b', {}, 'Text'),
      h('label', { class: 'small', style: { marginLeft: '12px' }, title: 'A second view the size of the scan: each text where it is on the page, in its sheet’s colour' }, h('input', { type: 'checkbox', checked: S.textView, onchange: e => toggleTextView(e.target.checked) }), ' Side by side'),
      h('span', { class: 'x', title: 'Close (Text › Show text pane)', onclick: () => { toggleTextPane(false); if (S.textView) toggleTextView(false); } }, '✕')),
    h('div', { class: 'row' }, h('label', {}, 'Reader'), reader, info('Apple Vision is built in and instant. GLM-OCR and Qwen3-VL (Add-ons) also read handwriting and keep the layout as Markdown. Text in several languages is kept as written, never translated. Only reading: pixels never change.')),
    h('div', { class: 'btns' },
      h('button', { class: 'btn small default', disabled: !sel.length, title: 'Each selected part read whole: its own text (whole part)', onclick: () => ocrSheets(sel) }, `Read selected parts (${sel.length})`),
      h('button', { class: 'btn small', disabled: !sheets.length, title: 'Every part read whole: each its own text (whole part)', onclick: () => ocrSheets(sheets) }, `Read every part (${sheets.length})`),
      h('button', { class: 'btn small' + (S.tool === 'text' ? ' on' : ''), title: 'Drag a box over any writing (T): an area of the part it is on, with its own text', onclick: () => setTool('text') }, '▭ Read an area'),
      S.where?.role === 'cutout'
        ? h('button', { class: 'btn small', title: 'The whole cut: it is its part, so this is the part’s own text (whole part)', onclick: readWholeScan }, 'Read the whole cut')
        : h('button', { class: 'btn small', title: 'Every word on the scan as one text: the text of the whole page, not of a part', onclick: readWholeScan }, 'Read the whole page')),
    ...(lib.length ? [h('div', { class: 'small muted', style: { margin: '6px 0 2px' } }, S.where?.role === 'cutout' ? 'The text of this cut’s part (from the library; corrections go everywhere it appears):' : 'Text of the whole source (from the library):')] : []),
    ...lib,
    ...boxes.map((b, i) => h('div', { class: 'tblock box' + (revealsId('loose:' + b.id) ? ' reveal' : '') },
      h('div', { class: 'tbh' }, h('span', { class: 'sw', style: { background: '#888' } }), h('b', {}, 'Loose area'), h('small', {}, `outside any part · ${Math.round((b.box[2] - b.box[0]) / S.info.ppm)} × ${Math.round((b.box[3] - b.box[1]) / S.info.ppm)} mm${b.reader ? ' · ' + b.reader : ''}`),
        h('span', { class: 'rr', title: 'Every reading of this area: pick the one to use', onclick: e => { e.stopPropagation(); readingVersions({ id: `loose:${b.id}` }, e.currentTarget); } }, 'Versions ▾'),
        h('span', { class: 'x', title: 'Remove this area (kept in the history)', onclick: () => commit(() => { S.st.loose.splice(i, 1); }) }, '✕')),
      h('textarea', { rows: Math.min(10, Math.max(3, (b.text || '').split('\n').length + 1)), spellcheck: false, placeholder: '(no text found)', onchange: e => commit(() => { b.text = e.target.value; delete b.reread; }) }, b.text || ''),
      h('div', { class: 'btns' }, h('button', { class: 'btn small', onclick: () => { navigator.clipboard?.writeText(b.text || ''); status('Text copied'); } }, 'Copy'),
        sheets.length ? h('button', { class: 'btn small', title: 'Make this the text of a part (added after what it already has); the box goes', onclick: e =>
          menu(e.currentTarget, sheets.map(sh => ({ label: `Add to ${letter(sh) || sh.label || 'sheet'}’s text`, do: () => mergeAreaText(sh, b, () => S.st.loose.splice(S.st.loose.indexOf(b), 1), letter(sh)) }))) }, 'Add to a part ▾') : null))),
    ...sheets.map((sh, i) => h('div', { class: 'tblock' + (isSel(sh.id) ? ' sel' : '') + (sh.on === false ? ' off' : '') + (revealsId(sh.id) && (sh.ocr !== undefined || !revealOn().all) ? ' reveal' : '') },
      h('div', { class: 'tbh', onclick: () => { selectIds([sh.id]); renderSide(); draw(); renderTextPane(); } },
        h('span', { class: 'sw', style: { background: sheetColor(S.st?.sheets?.[i], i) } }), h('b', {}, `${letter(sh) || (sh.label || 'sheet')} · whole part`), h('small', {}, (S.names[sh.id] || '').split('/').pop() || 'not cut yet'),
        h('span', { class: 'rr', title: 'Read this sheet again (the reading you have now is kept: Versions)', onclick: e => { e.stopPropagation(); ocrSheets([sh]); } }, '↻'),
        sh.ocr !== undefined ? h('span', { class: 'rr', title: 'Every reading of this part, by each reader: pick the one to use', onclick: e => { e.stopPropagation(); readingVersions(sh, e.currentTarget); } }, 'Versions ▾') : null),
      sh.ocr === undefined ? h('div', { class: 'small muted' }, (sh.areas || []).length ? 'Whole part not read (only its areas).' : 'Whole part not read yet.')
        : h('textarea', { rows: Math.min(14, Math.max(2, (sh.ocr || '').split('\n').length + 1)), spellcheck: false, placeholder: '(read on the whole part: no text found)',
            onchange: e => commit(() => { sh.ocr = e.target.value; }) }, sh.ocr || ''),
      ...(sh.areas || []).map((a, k) => h('div', { class: 'tarea' + (revealsId(`${sh.id}/${a.id}`) ? ' reveal' : ''), style: { borderLeftColor: sheetColor(S.st?.sheets?.[i], i) } },
        h('div', { class: 'tbh' }, h('b', {}, `${letter(sh) || 'sheet'}·${k + 1}`), h('small', {}, `secondary area · ${Math.round((a.box[2] - a.box[0]) / S.info.ppm)} × ${Math.round((a.box[3] - a.box[1]) / S.info.ppm)} mm · ${a.reader || ''}`),
          h('span', { class: 'rr', title: 'Every reading of this area: pick the one to use', onclick: e => { e.stopPropagation(); readingVersions({ id: `${sh.id}/${a.id}` }, e.currentTarget); } }, 'Versions ▾'),
          h('span', { class: 'x', title: 'Remove this area', onclick: () => commit(() => { sh.areas.splice(k, 1); }) }, '✕')),
        h('textarea', { rows: Math.min(8, Math.max(2, (a.text || '').split('\n').length + 1)), spellcheck: false, placeholder: '(no text found)', onchange: e => commit(() => { a.text = e.target.value; delete a.reread; }) }, a.text || ''),
        (a.text || '').trim() ? h('div', { class: 'btns' }, h('button', { class: 'btn small', title: 'Add this text to the part’s own text (e.g. when reading the whole part failed); the area goes',
          onclick: () => mergeAreaText(sh, a, () => sh.areas.splice(sh.areas.indexOf(a), 1), letter(sh)) }, `Add to ${letter(sh) || 'sheet'}’s text`)) : null)))),
    h('div', { class: 'tpf' },
      h('div', { class: 'small muted' }, 'Each part’s text goes into its cut file (description: XMP, IPTC, EXIF) and follows every correction.'),
      h('div', { class: 'btns' },
        h('button', { class: 'btn small', onclick: () => { navigator.clipboard?.writeText(allText()); status('All text copied'); } }, 'Copy all'),
        h('button', { class: 'btn small', title: 'A Markdown file next to the cuts, never over an existing one', onclick: saveTextFile }, 'Save .md'),
        h('label', { class: 'small' }, h('input', { type: 'checkbox', checked: !!S.settings?.ocr_on_export, onchange: async e => { S.settings = await api.post('settings', { ocr_on_export: e.target.checked }); } }), ' read at every cut'))));
  if (S.find) requestAnimationFrame(showFound);
  const rv = revealOn(), el = rv && !rv.scrolled && $('#textpane .reveal');
  if (el) { rv.scrolled = true; requestAnimationFrame(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' })); }
}
// un'area della parte mostrata su un suo taglio: si toglie sulla sua scansione (resta nella storia)
const isLibArea = t => !!(t.sid && t.rel && (t.sid.includes('/') || t.sid.startsWith('loose:')));
async function removeLibArea(t) {
  const r = await api.post('library/remove_area', { rel: t.rel, id: t.sid }).catch(e => ({ error: e.message }));
  if (r.error) return status(r.error);
  await refreshLibTexts(); draw();
  status('Area removed: from its part, its cut and the transcriptions (kept in the history)');
}
// le letture di una parte: ognuna resta (un lettore, poi un altro); si sceglie quella da usare, le altre restano
// i testi della libreria mostrati su un taglio: si rileggono e si scelgono sulla loro scansione (la zona e' una sola)
async function refreshLibTexts() {
  const rel = S.rel, lt = await api.get('library/texts_for', { rel }).catch(() => null);
  if (lt && S.rel === rel) { S.libTexts = lt; renderTextPane(); renderMirror(); }
}
async function rereadLibText(t) {
  const rel = S.rel;
  busy(true, `Reading again (${ocrName()})…`);
  const r = await api.post('library/reread', { rel: t.rel, id: t.sid }).catch(e => ({ error: e.message }));
  busy(false, null, rel); if (S.rel !== rel) return;
  if (r.error) return alertDialog('Read again', r.error);
  await refreshLibTexts();
  status(r.text ? `Read again with ${ocrName()}: the reading before is kept (Versions)` : 'No text found: the reading you have stays');
}
async function readingVersions(sh, el, srcRel) {
  await flushSave();
  // srcRel: da un taglio, la scansione della sua parte
  const rel = S.rel, list = await api.get('library/readings', { rel: srcRel || rel, id: sh.id }).catch(() => []);
  if (!list.length) return status('No readings in the library yet for this part');
  const when = t => (t || '').replace('T', ' ').slice(0, 16);
  const name = t => (t.engine === 'vision' ? 'Apple Vision' : t.model || t.engine);
  menu(el, list.map(t => ({ label: `${t.current ? '✓ ' : ''}${name(t)} · ${when(t.at)}${t.corrections ? ` · corrected ×${t.corrections}` : ''}`,
    note: (t.plain || '(no text)').replace(/\s+/g, ' ').slice(0, 90),
    do: () => {
      const pre = h('pre', { style: { whiteSpace: 'pre-wrap', maxHeight: '55vh', overflow: 'auto', margin: 0, font: '12px/1.45 Menlo, monospace' } }, t.plain || '(no text)');
      dialog('Reading', `${name(t)} · ${when(t.at)}${t.current ? ' · in use' : ''}`, h('div', { style: { width: '620px' } }, pre,
        h('div', { class: 'small muted', style: { marginTop: '6px' } }, 'Using it makes it the text of this part everywhere (its cut, the transcriptions, the side-by-side view). The one in use now stays in the list.')),
        t.current ? [['Close', () => true, true]] : [['Use this one', async () => {
          const r = await api.post('library/use_reading', { uuid: t.uuid }).catch(e => ({ error: e.message }));
          if (r.error) return status(r.error);
          if (srcRel) await refreshLibTexts();
          else if (S.rel === rel) { setState(await api.get('state', { rel })); renderSide(); draw(); renderTextPane(); renderMirror(); }
          status(`Now using the ${name(t)} reading; the others stay in Versions`);
        }, true], ['Cancel', () => true]]);
    } })));
}
// il testo di un riquadro diventa testo della parte (in coda a quel che ha, o al posto di una lettura vuota);
// il riquadro va via (resta nella storia). Un solo passo, annullabile.
function mergeAreaText(sh, a, drop, name) {
  const t = (a.text || '').trim(); if (!t) return;
  commit(() => { sh.ocr = [(sh.ocr || '').trim(), t].filter(Boolean).join('\n\n'); drop(); });
  status(`Text added to ${name || sh.label || 'the part'}`); renderTextPane(); renderMirror(); draw();
}
// ------------------------------------------------------------ vista del testo, grande come la scansione
// Accanto al disegno, con lo stesso zoom e la stessa posizione: il testo di ogni foglio (o riquadro letto)
// sta in un rettangolo dove sta il foglio, del suo colore. Markdown (titoli, elenchi, tabelle) reso;
// le figure segnate da un modello ("![image](image_1.png)x1,y1,x2,y2", su 0-1000) sono pixel veri.
S.textView = store('textview') === '1';
S.shuffle = store('shuffle') === '1';
function toggleTextView(on) { S.textView = on ?? !S.textView; store('textview', S.textView ? '1' : ''); if (S.textView && !S.textPane) toggleTextPane(true); renderMirror(); renderTextPane(); renderCmdbar(); }
function mirrorEl() {
  const m = h('div', { class: 'mirror', id: 'mirror' }, h('div', { class: 'mpage', id: 'mpage' }));
  // la rotella e il trascinamento muovono entrambe le viste insieme
  m.addEventListener('wheel', e => {
    e.preventDefault(); const r = m.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
    if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0025)), sx, sy); else { V.ox -= e.deltaX; V.oy -= e.deltaY; viewChanged(); }
  }, { passive: false });
  let pan = null;
  m.addEventListener('pointerdown', e => { if (e.target.closest('.mtext')) return; pan = [e.clientX, e.clientY]; m.setPointerCapture(e.pointerId); });
  m.addEventListener('pointermove', e => { if (!pan) return; V.ox += e.clientX - pan[0]; V.oy += e.clientY - pan[1]; pan = [e.clientX, e.clientY]; viewChanged(); });
  m.addEventListener('pointerup', () => { pan = null; });
  return m;
}
function placeMirror() {
  const pg = $('#mpage'); if (!pg || !S.info || !S.textView) return;
  pg.style.width = S.info.w + 'px'; pg.style.height = S.info.h + 'px';
  pg.style.transform = `translate(${V.ox}px, ${V.oy}px) scale(${V.s})`;
}
const mdEsc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// l'HTML che i lettori scrivono (LightOnOCR: tabelle con celle unite, a capo, apici) si mostra com'e', ma solo
// con questi elementi e con colspan/rowspan: il resto resta testo, niente script ne' stili
const HTML_OK = new Set(['TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TH', 'TD', 'CAPTION', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'DEL', 'SUP', 'SUB',
  'BR', 'P', 'SPAN', 'UL', 'OL', 'LI', 'CODE']);
function safeHtml(src) {
  const walk = n => [...n.childNodes].map(c => {
    if (c.nodeType === 3) return mdEsc(c.textContent);
    if (c.nodeType !== 1) return '';
    const tag = c.tagName.toLowerCase();
    if (!HTML_OK.has(c.tagName)) return walk(c);
    if (tag === 'br') return '<br>';
    const at = ['colspan', 'rowspan'].filter(a => /^\d{1,3}$/.test(c.getAttribute(a) || '')).map(a => ` ${a}="${c.getAttribute(a)}"`).join('');
    return `<${tag}${at}>${walk(c)}</${tag}>`;
  }).join('');
  return walk(new DOMParser().parseFromString(src, 'text/html').body);
}
const INLINE_OK = /&lt;(\/?)(b|strong|i|em|u|s|del|sup|sub|code)&gt;|&lt;br\s*\/?&gt;/gi;
function mdInline(t) {
  return mdEsc(t).replace(INLINE_OK, (m, sl, tag) => tag ? `<${sl}${tag.toLowerCase()}>` : '<br>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*]+)\*/g, '$1<i>$2</i>').replace(/`([^`]+)`/g, '<code>$1</code>');
}
function mdToHtml(text, region, rot) {
  // region: [x0, y0, x1, y1] della zona letta, per le figure; rot: giro del taglio letto (gradi orari, quarti).
  // I riquadri delle figure stanno sul taglio come lo ha visto il lettore, girato: tornano sul foglio prima di
  // misurarsi sulla scansione (lo stesso giro di np.rot90(k=-q) in core.cutout, al contrario)
  const q = ((Math.round((rot || 0) / 90) % 4) + 4) % 4;
  const unturn = (u, v) => q === 1 ? [v, 1 - u] : q === 2 ? [1 - u, 1 - v] : q === 3 ? [1 - v, u] : [u, v];
  // le tabelle HTML: un segnaposto per riga, poi la tabella com'e' (vedi safeHtml)
  const tables = [];
  const lines = (text || '').replace(/<table\b[\s\S]*?(?:<\/table>|$(?![\s\S]))/gi, m => `\n\u0000T${tables.push(safeHtml(m)) - 1}\n`).split('\n'), out = [];
  let list = null, table = null;
  const close = () => { if (list) { out.push(`</${list}>`); list = null; } if (table) { out.push('</table>'); table = null; } };
  for (const [li0, raw] of lines.entries()) {
    const l = raw.trimEnd();
    const tb = l.match(/^\u0000T(\d+)$/);
    if (tb) { close(); out.push(tables[+tb[1]]); continue; }
    const fig = l.match(/!\[[^\]]*\]\([^)]*\)\s*(\d+),(\d+),(\d+),(\d+)/);
    if (fig && !(region && S.rel)) { close(); out.push('<p class="mnone">[picture]</p>'); continue; }   // senza la scansione: dove sta
    if (fig && region && S.rel) {
      close();
      const [p, r] = [fig.slice(1, 3), fig.slice(3, 5)].map(([u, v]) => unturn(u / 1000, v / 1000)), W = region[2] - region[0], H = region[3] - region[1];
      const x = region[0] + Math.min(p[0], r[0]) * W, y = region[1] + Math.min(p[1], r[1]) * H, w = Math.abs(r[0] - p[0]) * W, hh = Math.abs(r[1] - p[1]) * H;
      out.push(`<img class="mfig" src="/api/tile?${qs({ rel: S.rel, x, y, w, h: hh, out: Math.min(1200, Math.round(w)) })}">`);
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(l)) {
      if (/^\s*\|[\s:|-]+\|\s*$/.test(l)) continue;
      if (!table) { close(); table = 1; out.push('<table>'); }
      // la riga sopra |---| e' l'intestazione; \| e' una barra dentro la cella
      const th = /^\s*\|[\s:|-]+\|\s*$/.test(lines[li0 + 1] || '') ? 'th' : 'td';
      out.push('<tr>' + l.trim().slice(1, -1).split(/(?<!\\)\|/).map(c => `<${th}>${mdInline(c.trim().replace(/\\\|/g, '|'))}</${th}>`).join('') + '</tr>'); continue;
    }
    const hd = l.match(/^(#{1,4})\s+(.*)/);
    if (hd) { close(); out.push(`<h${hd[1].length}>${mdInline(hd[2])}</h${hd[1].length}>`); continue; }
    const li = l.match(/^\s*([-*•○]|\d+[.)])\s+(.*)/);
    if (li) { const k = /\d/.test(li[1]) ? 'ol' : 'ul'; if (list !== k) { close(); list = k; out.push(`<${k}>`); } out.push(`<li>${mdInline(li[2])}</li>`); continue; }
    close();
    if (l.trim()) out.push(`<p>${mdInline(l)}</p>`);
  }
  close();
  return out.join('');
}
// il testo sta nel suo rettangolo: se la stima lo fa uscire, il carattere scende (ricerca binaria) fino a starci
function fitText(body, fs, min) {
  const over = () => body.scrollHeight > body.clientHeight + 1 || body.scrollWidth > body.clientWidth + 1;
  if (!body.clientHeight || !over()) return;
  let lo = min, hi = fs;
  for (let k = 0; k < 20 && hi - lo > 0.05; k++) {
    const mid = (lo + hi) / 2; body.style.fontSize = mid + 'px';
    if (over()) hi = mid; else lo = mid;
  }
  body.style.fontSize = lo + 'px';
}
function renderMirror() {
  const m = $('#mirror'); if (!m) return;
  const on = S.textView && S.view === 'editor' && !!S.st && !!S.info;
  const was = m.classList.contains('on');
  m.classList.toggle('on', on);
  if (was !== on) requestAnimationFrame(() => { resize(); fit(); draw(); });
  if (!on) return;
  const pg = $('#mpage'); pg.innerHTML = '';
  const ppm = S.info.ppm, sheets = S.st.sheets;
  // un rettangolo per testo; secondary: area dentro un foglio (bordo tratteggiato, sopra il foglio).
  // Doppio clic: si scrive dentro, nello stesso posto; uscendo il testo si salva dove appartiene
  const block = (b, col, text, title, onEdit, secondary, rot, onRemove, lit) => {
    const w = b[2] - b[0], hh = b[3] - b[1], chars = Math.max(20, (text || '').length);
    // carattere che riempie il rettangolo (in pixel della scansione), fra 1.5 e 9 mm
    const fs = Math.max(1.5 * ppm, Math.min(9 * ppm, Math.sqrt(w * hh * 0.55 / (chars * 0.8))));
    const pad = Math.min(1.5 * ppm, 0.06 * Math.min(w, hh));             // un rettangolo piccolo non si mangia il testo
    const body = h('div', { class: 'mtext', style: { fontSize: fs + 'px', padding: pad + 'px' }, html: text ? markWords(mdToHtml(text, b, rot), S.find?.words) : `<p class="mnone">${text === '' ? (secondary ? 'no text found in this area' : 'read whole: no text found') : 'not read yet'}</p>` });
    const el = h('div', { class: 'mblock' + (secondary ? ' sec' : '') + (lit ? ' lit' : ''), title: onEdit ? 'Double-click to edit' : '',
      style: { left: b[0] + 'px', top: b[1] + 'px', width: w + 'px', height: hh + 'px', borderColor: col, background: col + (secondary ? '22' : '14'), borderWidth: Math.max(2, (secondary ? 0.3 : 0.4) * ppm) + 'px',
        boxShadow: lit ? `0 0 0 ${0.6 * ppm}px rgba(200,180,0,.95), inset 0 0 0 ${200 * ppm}px rgba(255,246,120,.22)` : '' } },
      h('div', { class: 'mtag', style: { background: col, fontSize: (secondary ? 2.2 : 2.6) * ppm + 'px' } }, title,
        onRemove ? h('span', { class: 'mx', title: 'Remove this area (kept in the history)', onclick: e => { e.stopPropagation(); onRemove(); } }, '✕') : null), body);
    if (onEdit) el.addEventListener('dblclick', e => {
      e.stopPropagation();
      if (el.querySelector('textarea')) return;
      const ta = h('textarea', { class: 'medit', spellcheck: false, style: { fontSize: body.style.fontSize, padding: 1.5 * ppm + 'px' } }, text || '');
      body.replaceWith(ta); ta.focus();
      ta.addEventListener('pointerdown', ev => ev.stopPropagation());
      ta.addEventListener('blur', () => { if (ta.value !== (text || '')) onEdit(ta.value); else renderMirror(); });
      ta.addEventListener('keydown', ev => { if (ev.key === 'Escape') { ta.value = text || ''; ta.blur(); } ev.stopPropagation(); });
    });
    pg.append(el);
    // il testo sta sempre nel suo rettangolo: rimpicciolisce quanto serve (si legge zoomando); di nuovo quando
    // arrivano le figure, che lo allungano
    const fit = () => { body.style.fontSize = fs + 'px'; fitText(body, fs, 0.02 * ppm); };
    fit();
    body.querySelectorAll('img').forEach(im => im.addEventListener('load', fit, { once: true }));
  };
  const on_ = sheets.filter(x => x.on !== false);
  sheets.forEach((sh, i) => {
    if (isInverted(sh) || (sh.ocr === undefined && !(sh.areas || []).length)) return;
    const col = sheetColor(S.st?.sheets?.[i], i), L = sheetLetter(sh);
    // l'area principale (il foglio), poi le sue aree secondarie sopra
    block(bbox(sh.poly), col, sh.ocr, `${(L + (sh.label && L !== sh.label ? ' ' + sh.label : '')) || 'sheet'} · whole part`, v => commit(() => { sh.ocr = v; }), false, sh.rot, null, revealsId(sh.id) && (sh.ocr !== undefined || !revealOn().all));
    (sh.areas || []).forEach((a, k) => block(a.box, col, a.text, `${L}·${k + 1}`, v => commit(() => { a.text = v; delete a.reread; }), true, 0,
      () => commit(() => { sh.areas.splice(sh.areas.indexOf(a), 1); }), revealsId(`${sh.id}/${a.id}`)));
  });
  (S.st.loose || []).forEach(t => block(t.box, '#888888', t.text, 'loose', v => commit(() => { t.text = v; delete t.reread; }), false, 0,
    () => commit(() => { S.st.loose.splice(S.st.loose.indexOf(t), 1); }), revealsId('loose:' + t.id)));
  if (!sheets.some(x => x.ocr !== undefined)) (S.libTexts || []).forEach(t => block(t.box || [0, 0, S.info.w, S.info.h], t.color || '#8a96a6', t.plain, `${t.title} › ${t.region}`,
    async v => { await api.post('library/correct', { reading: t.reading, text: v }); t.plain = v; t.version++; status('Text corrected: in the library, on its scan and in its cuts'); renderMirror(); renderTextPane(); },
    !!t.box, 0, isLibArea(t) ? () => removeLibArea(t) : null, revealsText(t)));
  if (!pg.children.length) pg.append(h('div', { class: 'mempty', style: { fontSize: 4 * ppm + 'px', padding: 10 * ppm + 'px' } }, 'Read some text (Text pane) and it appears here, where it is on the scan.'));
  placeMirror();
}
// leggere documenti interi: un lavoro (barra vera), poi il lettore con il testo formattato
async function readDocs(rels, embed) {
  const j = await api.post('jobs', { kind: 'read', rels, embed: !!embed }); pollJobs();
  status(`Reading ${rels.length} document(s) with ${ocrName()}… (see Jobs)`);
  let x = j;
  while (['queued', 'running'].includes(x.status)) { await new Promise(r => setTimeout(r, 800)); x = await api.get('job', { id: j.id }); }
  if (x.status === 'failed' || !(x.result || []).length) return alertDialog('Read text', (x.log.find(l => l.includes('ERROR')) || 'Nothing could be read.'));
  showReader(x.result);
}
function showReader(docs, sub) {
  const body = h('div', { class: 'reader' }, ...docs.map(d => h('div', { class: 'rdoc' },
    h('div', { class: 'rdh' }, h('b', {}, d.rel.split('/').pop()), h('span', { class: 'muted small' }, ' ' + d.rel.split('/').slice(0, -1).join(' › ')),
      h('a', { href: '#', style: { marginLeft: 'auto' }, title: 'Open it with its text (⌘-click: in a tab behind)', onclick: async e => { e.preventDefault(); if (!wantsTab(e)) $('.dlg-back')?.remove(); await openRevealed(d.rel, { all: true }, e); } }, 'Open')),
    h('div', { class: 'mtext', html: d.text ? mdToHtml(d.text, null) : '<p class="mnone">No text found.</p>' }))));
  const all = docs.map(d => `# ${d.rel.split('/').pop()}\n\n${(d.text || '').trim()}\n`).join('\n');
  dialog('Text', `${docs.length} document${docs.length > 1 ? 's' : ''} · ${sub || ocrName()}`, body, [
    ['Copy all', () => { navigator.clipboard?.writeText(all); status('Text copied'); return false; }],
    ['Save .md', async () => { const r = await api.post('save_text', { rel: docs[0].rel, text: all }).catch(e => ({ error: e.message })); status(r.error || `Saved ${r.path}`); if (r.path) api.post('open', { what: 'finder', rel: r.path }); return false; }],
    ['Close', () => true, true]], { style: { width: 'min(820px, 90vw)', height: '82vh' } });
}
// nell'editor: tutta la scansione, come un riquadro grande quanto la pagina (si vede nella vista accanto)
async function readWholeScan() {
  if (!S.info) return;
  const rel = S.rel;
  const what = S.where?.role === 'cutout' ? 'the whole cut' : 'the whole page';
  busy(true, `Reading ${what} (${ocrName()})…`);
  try {
    const j = await api.post('jobs', { kind: 'read', rels: [rel] }); let x = j;
    while (['queued', 'running'].includes(x.status)) { await new Promise(r => setTimeout(r, 700)); x = await api.get('job', { id: j.id }); busy(true, `Reading ${what}: ${Math.round(x.pct || 0)}%${x.current ? ' · ' + x.current : ''}`, rel, (x.pct || 0) / 100); }
    const t = x.result?.[0]?.text ?? '';
    // nella libreria: su un taglio e' il testo della sua parte, su una fonte il testo intero; si mostra quello
    const lt = await api.get('library/texts_for', { rel }).catch(() => []);
    if (lt.length) S.libTexts = lt;
    else if (S.rel === rel) commit(() => { (S.st.loose ||= []).push({ id: looseNext(), box: [0, 0, S.info.w, S.info.h], text: t, reader: ocrName() }); });
  } catch (e) { alertDialog('Read text', e.message); }
  busy(false, null, rel); if (S.rel !== rel) return;
  toggleTextPane(true); renderMirror(); draw();
}
// cartelle d'importazione (come l'Auto-Import di Eagle): le immagini nuove e ferme entrano nella libreria come una
// scansione dello studio; "move" le toglie dalla cartella quando sono al sicuro, "copy" le lascia
async function importFoldersDialog() {
  const cur = await api.get('library/import_folders').catch(() => ({ folders: [] }));
  let list = (cur.folders || []).map(f => ({ ...f }));
  const box = h('div', {});
  const draw = () => {
    box.innerHTML = '';
    if (!list.length) box.append(h('div', { class: 'muted', style: { margin: '6px 0' } }, 'No import folders yet.'));
    list.forEach((f, i) => box.append(h('div', { class: 'row', style: { alignItems: 'center', gap: '8px' } },
      h('span', { style: { flex: 1, overflowWrap: 'anywhere' } }, f.path),
      h('select', { class: 'f', style: { width: 'auto' }, onchange: e => { f.mode = e.target.value; } },
        h('option', { value: 'move', selected: f.mode !== 'copy' }, 'Move in (leaves the folder when safe)'),
        h('option', { value: 'copy', selected: f.mode === 'copy' }, 'Copy in (stays in the folder)')),
      h('span', { class: 'x', title: 'Stop watching this folder (its files are not touched)', onclick: () => { list.splice(i, 1); draw(); } }, '✕'))));
  };
  draw();
  dialog('Import folders', 'Watched while the studio is open', h('div', { style: { width: '640px', lineHeight: 1.5 } },
    h('div', { class: 'small muted', style: { marginBottom: '8px' } }, `Like Eagle’s Auto-Import. A new image in one of these folders, once it stops changing, comes into the library as a scan: copied and checked, filed with the same rules (never overwritten, a repeat recognised, lossless JPEG XL when the files are inside the library), in Jobs. The scans folder’s own inbox (${cur.inbox || 'inbox'}) is always watched, also with the studio closed.`),
    box,
    h('button', { class: 'btn small', style: { marginTop: '6px' }, onclick: async () => { const r = await api.post('choose_folder', { prompt: 'Watch this folder for new images' }); if (r.dir && !list.some(f => f.path === r.dir.replace(/\/$/, ''))) { list.push({ path: r.dir.replace(/\/$/, ''), mode: 'move' }); draw(); } } }, 'Add folder…')),
    [['Save', async () => { const r = await api.post('library/import_folders', { folders: list }).catch(e => ({ error: e.message })); if (r.error) { alertDialog('Import folders', r.error); return false; } status(r.folders.length ? `Watching ${r.folders.length} import folder(s)` : 'No import folders'); return true; }, true], ['Cancel', () => true]]);
}
async function journalDialog() {
  const cur = await api.get('library/journal').catch(() => ({}));
  const inp = h('input', { type: 'text', class: 'f', value: cur.dir || '~/Documents/Scan Studio transcriptions' });
  let fmt = cur.format || 'md';
  const radio = (v, label) => h('label', { class: 'radio', style: { display: 'block' } }, h('input', { type: 'radio', name: 'jf', checked: fmt === v, onchange: () => fmt = v }), ' ' + label);
  dialog('Transcriptions for nvim', 'Read-only, always current', h('div', { style: { width: '540px', lineHeight: 1.5 } },
    h('div', {}, 'Every transcription goes into a folder, one file per cut (named like the cut, with its date first), plus one for a whole page read at once. The files are read-only: take from them in nvim, correct the text here, and the folder is rewritten a few seconds after every change. Your own files in the folder are never touched.'),
    h('div', { class: 'gh', style: { marginTop: '8px' } }, 'As'),
    radio('md', 'Markdown, like wiki notes: front matter with title, date and id (the part’s, it never changes), areas as headings. Prints with pandoc like any note.'),
    radio('tex', 'LaTeX: a small plain document per cut that compiles on its own, or prints through your own pandoc templates (EasyPrint reads it); journal.tex gathers them all by date.'),
    h('div', { class: 'row', style: { marginTop: '10px' } }, h('label', {}, 'Folder'), inp,
      h('button', { class: 'btn small', onclick: async () => { const r = await api.post('choose_folder', { prompt: 'Write the transcriptions into' }); if (r.dir) inp.value = r.dir; } }, 'Choose…'))),
    [['Write and keep updated', async () => { const r = await api.post('library/journal', { dir: inp.value.trim(), format: fmt, reveal: true }).catch(e => ({ error: e.message })); status(r.error || `Transcriptions: ${r.files} source(s) in ${r.dir}`); }, true], ['Cancel', () => true]]);
}
// il sito-archivio, in sola lettura: indirizzo nelle impostazioni, chiave nel Portachiavi
async function archiveDialog() {
  const st = await api.get('archive/status').catch(e => ({ error: e.message }));
  const url = h('input', { type: 'text', class: 'f', placeholder: 'https://your-archive.example:8055', value: st.url || '' });
  const key = h('input', { type: 'password', class: 'f', placeholder: st.connected ? 'saved in the Keychain' : 'paste the token here', autocomplete: 'off' });
  const out = h('div', { class: 'small', style: { marginTop: '8px', minHeight: '3em' } });
  const show = r => {
    out.innerHTML = '';
    if (r.error) return out.append(h('div', { style: { color: '#b00' } }, r.error));
    if (!r.connected) return out.append(h('div', { class: 'muted' }, 'Not connected.'));
    out.append(h('div', {}, `Connected as ${r.user}. Reads: ${r.reads.join(', ') || 'nothing'}.` + (r.records != null ? ` ${r.records} records, ${r.from_studio || 0} from Scan Studio.` : '')));
    if (r.writes?.length) out.append(h('div', { style: { color: '#b00' } }, `This token can also change ${r.writes.join(', ')}. Scan Studio never writes, but a read-only token is safer: give its user a policy with Read only.`));
  };
  show(st);
  const steps = h('ol', { style: { margin: '6px 0 0 18px', padding: 0 } },
    h('li', {}, 'Settings › Access Policies › Create: “Scan Studio (read)”, App access off; in Permissions give Read (only) on records, events, makers, item_kinds and Files.'),
    h('li', {}, 'User Directory › Create user “Scan Studio”, add that policy, then at the bottom Token › Generate, copy it, and save the user.'),
    h('li', {}, 'Paste it here and Connect. It goes into the Mac’s Keychain, never into a file.'));
  dialog('Archive site', 'A read-only link to your Directus archive', h('div', { style: { width: '560px', lineHeight: 1.5 } },
    h('div', { class: 'row' }, h('label', {}, 'Address'), url),
    h('div', { class: 'row', style: { marginTop: '6px' } }, h('label', {}, 'Token'), key),
    h('div', { class: 'gh', style: { marginTop: '10px' } }, 'Making a read-only token'), steps,
    h('div', { style: { marginTop: '6px' } },
      h('button', { class: 'btn small', onclick: () => api.post('archive/open', { url: url.value.trim(), page: '/admin/settings/policies/+' }).then(r => r.error && show(r)) }, 'Open Access Policies'), ' ',
      h('button', { class: 'btn small', onclick: () => api.post('archive/open', { url: url.value.trim(), page: '/admin/users/+' }).then(r => r.error && show(r)) }, 'Open New user')),
    out),
    [['Connect', async () => { out.textContent = 'Checking…'; const r = await api.post('archive/connect', { url: url.value.trim(), token: key.value.trim() }).catch(e => ({ error: e.message })); show(r); if (r.connected) status(`Archive connected: ${r.url}`); return false; }, true],
     ['Forget', async () => { show(await api.post('archive/forget', {})); return false; }],
     ['Close', () => true]]);
}
// una copia dei tagli in cartelle, come l'esportazione di Eagle: per posto, per serie, o tutti insieme
async function exportCutsDialog(only) {
  const inp = h('input', { type: 'text', class: 'f', value: store('exportdir') || '~/Desktop/Scan Studio cuts' });
  let structure = 'place', scope = 'all';
  if (Array.isArray(only) && only.length) scope = 'picks';
  const radio = (name, v, label, on, set) => h('label', { class: 'radio' }, h('input', { type: 'radio', name, checked: on, onchange: () => set(v) }), ' ' + label);
  const shown = LIB.place ? (LIB.places || []).find(p => p.uuid === LIB.place)?.name : LIB.series ? (LIB.seriesList || []).find(x => (x.uuid || 'none') === LIB.series)?.name : null;
  const picks = Array.isArray(only) ? only : LIB.mode === 'cutouts' ? libPickedCuts(false).map(c => c.uuid) : [];
  // cosa viaggia: per destinazione, i campi scelti si ricordano
  let kind = store('exportkind') || 'folder';
  const tv = await api.get('travel', { kind }).catch(() => ({ fields: [], chosen: [] }));
  let chosen = new Set(tv.chosen);
  const boxes = h('div', {});
  const drawBoxes = () => { boxes.innerHTML = ''; tv.fields.forEach(([k, l]) => boxes.append(h('label', { class: 'radio', style: { display: 'block' } },
    h('input', { type: 'checkbox', checked: chosen.has(k), onchange: e => e.target.checked ? chosen.add(k) : chosen.delete(k) }), ' ' + l))); };
  drawBoxes();
  const pickKind = async v => { kind = v; chosen = new Set((await api.get('travel', { kind: v })).chosen); drawBoxes(); };
  dialog('Export cuts in folders', 'A copy of your cuts, in folders', h('div', { style: { width: '600px', lineHeight: 1.6 } },
    h('div', { class: 'row' }, h('label', {}, 'Into'), inp, h('button', { class: 'btn small', onclick: async () => { const r = await api.post('choose_folder', { prompt: 'Export the cuts into' }); if (r.dir) inp.value = r.dir; } }, 'Choose…')),
    h('div', { class: 'gh', style: { marginTop: '8px' } }, 'Folders'),
    radio('st', 'place', 'By place: Chest › Box 24 › Folder 5 (each file starts with its number there)', true, v => structure = v),
    radio('st', 'series', 'By series', false, v => structure = v),
    radio('st', 'flat', 'All in one folder', false, v => structure = v),
    h('div', { class: 'gh', style: { marginTop: '8px' } }, 'Which cuts'),
    radio('sc', 'all', 'All cuts', !picks.length, v => scope = v),
    shown ? radio('sc', 'shown', `Those in “${shown}”`, false, v => scope = v) : null,
    picks.length ? radio('sc', 'picks', `The ${picks.length} selected`, true, v => scope = v) : null,
    h('div', { class: 'gh', style: { marginTop: '8px' } }, 'For'),
    ...[['eagle', 'Eagle'], ['archive', 'The archive site (its importer reads the .json)'], ['folder', 'Just a folder']].map(([v, l]) => radio('kd', v, l, kind === v, pickKind)),
    h('div', { class: 'gh', style: { marginTop: '8px' } }, 'What travels with each file'), boxes,
    h('div', { class: 'small muted', style: { whiteSpace: 'normal' } }, 'Only metadata: the pixels are the cut’s, byte for byte. The cut in the library keeps everything; this only chooses what the copy carries.')),
    [['Export', async () => {
      store('exportdir', inp.value.trim()); store('exportkind', kind);
      const travel = { ...(S.settings?.travel || {}), [kind]: [...chosen] };
      S.settings = await api.post('settings', { travel });
      const body = { dir: inp.value.trim(), structure, reveal: true, kind, fields: [...chosen] };
      if (scope === 'shown') { if (LIB.place) body.place = LIB.place; else body.series = LIB.series; }
      if (scope === 'picks') body.cuts = picks;
      status('Exporting…', true);
      const r = await api.post('library/export', body).catch(e => ({ error: e.message }));
      status(r.error || `${r.copied} cut(s) copied${r.same ? `, ${r.same} already there` : ''} into ${r.dir}`);
    }, true], ['Cancel', () => true]]);
}
function allText() {
  const on = S.st.sheets.filter(x => x.on !== false);
  return S.st.sheets.filter(x => x.ocr).map(x => `## ${(S.names[x.id] || '').split('/').pop() || (on.length > 1 ? 'abcdefghijklmnopqrstuvwxyz'[on.indexOf(x)] : x.id)}\n\n${x.ocr.trim()}\n`).join('\n');
}
async function saveTextFile() {
  const t = allText(); if (!t.trim()) return status('No text to save yet');
  try { const r = await api.post('save_text', { rel: S.rel, text: t }); status(`Saved ${r.path}`); api.post('open', { what: 'finder', rel: r.path }); }
  catch (e) { alertDialog('Save .md', e.message); }
}
function renderSide() {
  updateNavbar();
  const side = $('#side'); side.innerHTML = '';
  side.style.display = $('#split2').style.display = ['gallery', 'editor', 'library', 'object'].includes(S.view) ? '' : 'none';
  if (S.view === 'library') return sideLibrary(side);
  if (S.view === 'object') return OBJ.o ? side.append(objectGroup(OBJ.o)) : null;
  if (S.view === 'gallery') return sideGallery(side);
  if (S.view === 'editor') return sideEditor(side);
}
// sezioni che si chiudono (pannello destro e menu a sinistra): un clic sul titolo; si ricordano
const SHUT = new Set(JSON.parse(store('shut') || '[]'));
function shutToggle(key, el) { SHUT.has(key) ? SHUT.delete(key) : SHUT.add(key); store('shut', JSON.stringify([...SHUT])); el.classList.toggle('shut', SHUT.has(key)); }
function group(title, ...kids) {
  const key = 'g:' + (typeof title === 'string' ? title : title?.textContent || '').replace(/\s*\(\d+\)$/, '');
  const g = h('div', { class: 'group' + (SHUT.has(key) ? ' shut' : '') });
  g.append(h('div', { class: 'gh', title: 'Click to fold or unfold', onclick: e => { if (!e.target.closest('button, input, select, a, .info')) shutToggle(key, g); } }, title), ...kids.flat().filter(k => k != null && k !== false));
  return g;
}
function engineChooser() {
  const box = h('div');
  for (const e of S.engines) {
    box.append(h('label', { class: 'radio' + (e.available ? '' : ' dis'), title: e.note },
      h('input', { type: 'radio', name: 'eng', checked: S.engine === e.id, disabled: !e.available, onchange: () => { S.engine = e.id; renderSide(); } }),
      h('div', {}, h('div', { class: 'rn' }, e.name), h('div', { class: 'rd' }, e.available ? e.note : (e.id === 'sam3' || e.id === 'vision' ? 'Not installed: see Add-ons.' : 'Not available.')))));
  }
  const e = S.engines.find(x => x.id === S.engine);
  for (const p of e?.params || []) {
    const v = S.params[p.id] ?? p.default;
    let inp;
    if (p.type === 'bool') inp = h('input', { type: 'checkbox', checked: !!v, onchange: ev => S.params[p.id] = ev.target.checked });
    else if (p.choices) {
      const free = p.id === 'prompt';      // la frase di SAM si puo' anche scrivere a mano
      inp = h('select', { class: 'f', onchange: ev => { if (ev.target.value === '__other') { samPromptDialog(); ev.target.value = v; } else { S.params[p.id] = ev.target.value; renderSide(); } } },
        p.choices.map(c => h('option', { value: c.text, selected: c.text === v, title: c.note }, c.label || c.text)),
        p.choices.some(c => c.text === v) ? null : h('option', { value: v, selected: true }, v),
        free ? h('option', { value: '__other' }, 'Other…') : null);
    } else inp = h('input', { type: p.type === 'number' ? 'number' : 'text', step: p.step, value: v, class: 'f', oninput: ev => {
      S.params[p.id] = p.type === 'number' ? +ev.target.value : ev.target.value;
      if (p.id === 'tol') { const t = BGTOL[S.rel], l = ev.target.closest('.row')?.nextSibling; if (t != null && l) l.textContent = `Auto for this scan: ${t} · now ${(t * (+ev.target.value || 1)).toFixed(1)} (Lab distance from the background)`; }
    } });
    box.append(h('div', { class: 'row' }, h('label', {}, p.label), inp, p.unit ? h('span', { class: 'pu' }, p.unit) : null, p.hint ? info(p.hint) : null));
    if (p.id === 'tol') box.append(tolLine(+v || 1));
    const ch = p.choices?.find(c => c.text === v);
    if (ch) box.append(h('div', { class: 'small muted', style: { margin: '-2px 0 4px 76px' } }, ch.note));
  }
  return box;
}
// Tolerance x: quanto vale davvero sulla scansione aperta (la distanza dal fondo in Lab)
const BGTOL = {};
function tolLine(x) {
  const el = h('div', { class: 'small muted', style: { margin: '-2px 0 4px 76px' } });
  const show = t => { el.textContent = `Auto for this scan: ${t} · now ${(t * x).toFixed(1)} (Lab distance from the background)`; };
  if (!S.rel) return el;
  if (BGTOL[S.rel] != null) show(BGTOL[S.rel]);
  else { const rel = S.rel; api.get('bgtol', { rel }).then(r => { BGTOL[rel] = r.tol; if (S.rel === rel) show(r.tol); }).catch(() => {}); }
  return el;
}
function samParams() {
  const e = S.engines.find(x => x.id === 'sam3'); const o = {};
  for (const p of e?.params || []) o[p.id] = S.params[p.id] ?? p.default;
  return o;
}
const samChoices = () => (S.engines.find(e => e.id === 'sam3')?.params || []).find(p => p.id === 'prompt')?.choices || [];
const samHint = id => (S.engines.find(e => e.id === 'sam3')?.params || []).find(p => p.id === id)?.hint;
function samPromptDialog() {
  const p = samParams();
  const f = {
    prompt: h('input', { type: 'text', value: p.prompt, list: 'samlist' }),
    threshold: h('input', { type: 'number', step: 0.05, min: 0.05, max: 0.95, value: p.threshold }),
    hires: h('input', { type: 'checkbox', checked: p.hires }),
    refine: h('input', { type: 'checkbox', checked: p.refine }),
  };
  const row = (l, el, hint, tip) => h('div', { class: 'row', style: { alignItems: 'flex-start' } }, h('label', { style: { width: '130px', paddingTop: '3px' } }, l), h('div', { class: 'f' }, el, hint ? h('div', { class: 'small muted' }, hint) : null), tip ? info(tip) : null);
  dialog('SAM 3', 'What should SAM 3 look for?', h('div', { style: { width: '520px' } },
    h('datalist', { id: 'samlist' }, samChoices().map(c => h('option', { value: c.text }, c.note))),
    h('div', { class: 'small muted', style: { margin: '0 0 8px' } }, 'Tested on your kind of scans:'),
    h('div', { class: 'chips' }, samChoices().map(c => h('span', { class: 'chip', title: c.note, onclick: () => { f.prompt.value = c.text; } }, c.text))),
    row('Prompt', f.prompt, null, samHint('prompt')),
    row('Score', f.threshold, '0 to 1: how sure SAM 3 must be', samHint('threshold')),
    row('Second pass', f.hires, null, samHint('hires')),
    row('Edge from real pixels', f.refine, null, samHint('refine'))),
    [['OK', () => { S.params.prompt = f.prompt.value.trim() || 'sheet of paper'; S.params.threshold = +f.threshold.value || 0.4; S.params.hires = f.hires.checked; S.params.refine = f.refine.checked; renderSide(); renderCmdbar(); }, true], ['Cancel', () => true]]);
}
const engParams = () => { const e = S.engines.find(x => x.id === S.engine); const o = {}; for (const p of e?.params || []) o[p.id] = S.params[p.id] ?? p.default; return o; };

function sideGallery(side) {
  const sel = S.items.filter(i => S.sel.has(i.rel));
  if (sel.length === 1) {
    const it = sel[0];
    side.append(group('Info',
      h('div', { style: { textAlign: 'center', margin: '4px 0 8px' } }, h('img', { src: `/api/thumb?${qs({ rel: it.rel, size: 256 })}&m=${it.mtime}&v=${PREV_V}`, style: { maxWidth: '100%', maxHeight: '220px', boxShadow: '0 1px 4px rgba(0,0,0,.35)' } })),
      h('div', { class: 'row' }, h('label', {}, 'Name'), h('div', { class: 'f' }, it.name)),
      h('div', { class: 'row' }, h('label', {}, 'Size'), h('div', { class: 'f' }, fmtSize(it.size))),
      h('div', { class: 'row' }, h('label', {}, 'Date'), h('div', { class: 'f' }, new Date(it.mtime * 1000).toLocaleString())),
      h('div', { class: 'row' }, h('label', {}, 'Status'), h('div', { class: 'f' }, it.done ? (it.done === 'ok' ? 'Cut by the agent' : it.done === 'studio' ? 'Cut in the studio' : 'Failed, needs a look') : 'Not cut yet')),
      h('div', { class: 'btns' }, h('button', { class: 'btn default', onclick: () => openScan(it.rel) }, 'Open'), h('button', { class: 'btn', onclick: () => api.post('open', { what: 'finder', rel: it.rel }) }, 'Show in Finder'))));
  } else {
    side.append(group('Folder', h('div', { class: 'muted' }, sel.length ? `${sel.length} scans selected.` : 'Select scans (⌘-click, ⇧-click) to run a batch, or double-click one to open it.')));
  }
  const inCut = S.dir.startsWith('cut'), inFail = S.dir.startsWith('failed');
  // leggere tutto il documento: per qualunque scansione o ritaglio scelto
  if (sel.length) side.append(group('Text',
    h('div', { class: 'btns' },
      h('button', { class: 'btn small default', onclick: () => readDocs(sel.map(i => i.rel)) }, `Read ${sel.length > 1 ? sel.length + ' documents' : 'the whole document'}`),
      inCut ? h('button', { class: 'btn small', title: 'Also writes the text into each cut’s description (XMP, IPTC, EXIF); pixels never change', onclick: () => readDocs(sel.map(i => i.rel), true) }, 'Read into the files') : null,
      info(`Reads every word on the page with ${ocrName()} (change it in Add-ons › Text (OCR)). Sources are never changed; the text is kept by the studio and shown in a reader.`))));
  if (inCut) side.append(group('Cuts',
    h('div', { class: 'btns' },
      h('button', { class: 'btn small', disabled: !sel.length, title: 'Rotate left, lossless', onclick: () => cutoutAction('rotate', sel, -90) }, '⟲ 90°'),
      h('button', { class: 'btn small', disabled: !sel.length, title: 'Rotate right, lossless', onclick: () => cutoutAction('rotate', sel, 90) }, '⟳ 90°'),
      h('button', { class: 'btn small', disabled: sel.length < 2, title: 'One TIFF with a page per selected cut, in name order', onclick: () => cutoutAction('merge', sel) }, 'Merge into multipage TIFF'),
      h('button', { class: 'btn small', disabled: !sel.length, onclick: () => cutoutAction('trash', sel) }, 'Move to Trash'),
      info('Rotation moves pixels, never resamples; the previous file is kept in studio-data/replaced and the metadata (true size) is carried over. Text (OCR): Apple Vision reads any writing on the cut and stores it in the file description (XMP, IPTC, EXIF), pixels untouched. Trash: the library’s Trash (Library › Trash): put it back from there; it empties by itself after the days set in Settings (every three months to start).')),
    h('div', { class: 'small muted', style: { marginTop: '4px' } }, sel.length ? `${sel.length} selected` : 'Select cuts (⌘-click, ⇧-click, ⌘A).')));
  if (inFail) side.append(group('To check',
    h('div', { class: 'small muted' }, 'Scans land here when the agent could not cut them, or Apple Vision cut them with an odd shape. Open one, fix it, cut it; then mark it checked.'),
    h('div', { class: 'btns' }, h('button', { class: 'btn default', disabled: !sel.length, onclick: () => markChecked(sel.map(i => i.rel)) }, '✓ Mark as checked'),
      info('Removes it from To check. The scan itself stays in originals/; nothing is deleted.'))));
  side.append(group('Engine', engineChooser()),
    group('Batch',
      batchButtons({ rels: sel.map(i => i.rel), edited: sel.filter(i => i.sheets).map(i => i.rel) }),
      h('div', { class: 'small muted', style: { marginTop: '6px' } }, 'The same actions as the Batch menu, on the selected scans. Batches run in the background; see Jobs. Existing cuts are never overwritten: changed ones are moved to studio-data/replaced.')));
}

let histData = null, histKey = '';
async function loadHist(hc, sel) {
  const key = `${S.rel}|${sel?.id || ''}|${S.st?.version || 0}`;
  if (key !== histKey) {
    histKey = key; histData = null;
    histData = await api.get('histogram', { rel: S.rel, ...(sel ? { id: sel.id } : {}) }).catch(() => null);
  }
  drawHist(hc);
}
function drawHist(hc) {
  const c = hc.getContext('2d'), W = hc.width, H = hc.height;
  c.clearRect(0, 0, W, H); c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
  if (!histData) return;
  const f = v => S.histLog ? Math.log1p(v) : v;
  const mx = Math.max(...['l', 'r', 'g', 'b'].map(k => Math.max(...histData[k].slice(1, 255).map(f))));
  const path = (arr, close) => { c.beginPath(); c.moveTo(0, H); arr.forEach((v, i) => c.lineTo(i / 255 * W, H - 6 - f(v) / mx * (H - 12))); if (close) { c.lineTo(W, H); c.closePath(); } };
  path(histData.l, true); c.fillStyle = 'rgba(80,90,105,.35)'; c.fill();
  [['r', 'rgba(220,40,40,.8)'], ['g', 'rgba(30,160,60,.8)'], ['b', 'rgba(40,90,220,.8)']].forEach(([k, col]) => { path(histData[k]); c.strokeStyle = col; c.lineWidth = 1.5; c.stroke(); });
  const x = histData.bg_l / 255 * W; c.setLineDash([5, 4]); c.strokeStyle = '#b07d16'; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); c.setLineDash([]);
  c.fillStyle = '#555'; c.font = '20px "Segoe UI", Tahoma'; c.fillText(S.histLog ? 'log' : 'linear', W - 70, 24);
}
async function cutoutAction(action, items, deg) {
  const rels = items.map(i => i.rel).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  if (action === 'trash') {
    const ok = await choose('Move to Trash', `Move ${rels.length} cut(s) to the Trash?`, rels.map(r => r.split('/').pop()).join(', ') + '. They wait in Library › Trash, where you can put them back, until it empties (Settings).', [['yes', 'Move to Trash', true], [null, 'Cancel']]);
    if (!ok) return;
  }
  status({ rotate: 'Rotating…', trash: 'Moving to Trash…', merge: 'Merging…' }[action], true);
  try {
    const r = await api.post('cutouts', { action, rels, deg });
    status(action === 'merge' ? `Merged into ${r.done[0]}` : `${r.done.length} cut(s) ${{ rotate: 'rotated', trash: 'moved to the Trash' }[action]}`);
  } catch (e) { alertDialog('Cuts', e.message); }
  S.sel.clear(); await refreshItems(); renderSide();
}
// girare un taglio aperto: un lavoro dietro le quinte (un JPEG XL grande ci mette minuti). La miniatura e la scheda
// girano, si puo' andare altrove; i giri dati intanto si sommano e partono dopo (mai due insieme sullo stesso file);
// alla fine, se lo si guarda, si riapre girato
const ROT = {};                                    // rel -> { deg: giri in attesa }
async function waitJob(id) {
  for (;;) {
    await new Promise(r => setTimeout(r, 700));
    const j = (await api.get('jobs').catch(() => [])).find(x => x.id === id);
    if (!j || !['running', 'queued'].includes(j.status)) return j;
  }
}
async function rotateOpenFile(deg) {
  const rel0 = S.rel;
  if (ROT[rel0]) { ROT[rel0].deg += deg; return status(`Rotating in the background · then ${((ROT[rel0].deg % 360) + 360) % 360}° more`); }
  ROT[rel0] = { deg };
  await flushSave();
  let rel = rel0, err = null;
  busy(true, 'Rotating… (you can go on with other things)', rel0);
  try {
    while (ROT[rel0].deg % 360) {
      const d = ((ROT[rel0].deg % 360) + 360) % 360; ROT[rel0].deg = 0;
      status('Rotating in the background (Jobs)…');
      const j = await api.post('jobs', { kind: 'rotate', rels: [rel], deg: d === 270 ? -90 : d });
      pollJobs();
      const r = await waitJob(j.id);
      if (r?.status === 'failed' || r?.status === 'error') { err = (r.log || []).slice(-1)[0] || 'rotation failed'; break; }
      rel = r?.result?.[0]?.to || rel;            // un JPEG girato diventa PNG: il file nuovo
    }
  } catch (e) { err = e.message; }
  delete ROT[rel0]; busy(false, null, rel0);
  if (err) alertDialog('Rotate', err); else status(`Rotated: ${rel.split('/').pop()}`);
  if (S.view === 'editor' && S.rel === rel0) openScan(rel);
  else if (S.view === 'library') libLoad(); else if (S.view === 'gallery') refreshItems();
}
async function markChecked(rels) {
  const r = await api.post('checked', { rels });
  status(`${r.done.length} scan(s) marked as checked`);
  S.sel.clear(); await refreshItems(); const t = await api.get('tree'); S.tree = t.tree; renderNav(); renderSide();
}
function sheetEdited(s) { return s.ops.length || JSON.stringify(s.poly) !== JSON.stringify(s.poly0); }
// in cima al pannello: dove sta questo file (un taglio: la sua zona e l'originale; un originale: i suoi tagli)
function whereGroup() {
  const w = S.where; if (!w?.known) return null;
  const link = (label, fn, title) => h('a', { href: '#', title: title || 'Click: here · ⌘-click: new tab', onclick: e => { e.preventDefault(); fn(e); } }, label);
  if (w.role === 'cutout') return group('Cut',
    h('div', { class: 'small' }, 'Cut of ', link(w.title, () => libReveal(w.item), 'Its source in the library'),
      w.part ? h('span', {}, ' › ', h('span', { class: 'sw', style: { display: 'inline-block', width: '9px', height: '9px', background: w.color, margin: '0 4px' } }), w.part) : null),
    h('div', { class: 'btns' },
      w.original ? h('button', { class: 'btn small default', title: 'Click: here · ⌘-click: new tab', onclick: e => w.part_id ? openRevealed(w.original, { id: w.part_id }, e) : openLoc('scan:' + w.original, e) }, 'Open source (its part selected)')
        : h('span', { class: 'small muted' }, w.original_missing ? 'The source is not on this Mac (offline or released).' : 'No source recorded.')),
    w.original && w.part_id && cutOfPart() ? h('div', { class: 'btns' }, h('button', { class: 'btn default', title: 'Opens the scan on this part only (the real pixels are there): add back or cut away, then Done', onclick: () => editPart() }, 'Edit its part')) : null,
    w.object ? objectLine(w.object) : null);
  return group('In the library',
    h('div', { class: 'small' }, link(w.title || 'Its source', () => libReveal(w.item), 'Its source in the library'),
      ` · ${w.cuts?.length || 0} cut${(w.cuts || []).length === 1 ? '' : 's'}`),
    (w.cuts || []).length ? h('div', { class: 'wcuts' }, ...w.cuts.filter(c => c.rel).map(c => h('img', { title: c.name + ' · click: open', src: `/api/thumb?${qs({ rel: c.rel, size: 256 })}&v=${PREV_V}`, style: { background: bgCss() },
      onclick: e => openLoc('scan:' + c.rel, e) }))) : null);
}
function sideEditor(side) {
  if (!S.info) return;
  const st = S.st;
  if (S.focus && S.focus.src === S.rel) side.append(group('Editing for its cut',
    h('div', { class: 'small' }, `Only ${S.focus.name || 'this part'} changes; the other parts are hidden. Brush, lasso, rectangle, wand: add back or cut away, with the real pixels of the scan.`),
    h('div', { class: 'btns' }, h('button', { class: 'btn default', onclick: focusDone }, 'Done: back to the cut'),
      h('button', { class: 'btn', onclick: () => { S.focus = null; renderSide(); draw(); } }, 'Show all parts'))));
  const wg = whereGroup(); if (wg) side.append(wg);
  side.append(group('Engine', engineChooser(), h('div', { class: 'btns' },
    h('button', { class: 'btn default', onclick: detect }, 'Detect'),
    h('button', { class: 'btn', onclick: toggleCompare }, S.compare ? 'Hide compare' : 'Compare'),
    h('button', { class: 'btn', onclick: wholeSheet, title: 'The whole scan as one part: nothing is cut away (for paper already scanned at its own size, A4 on A4). Cut with no parts does the same' }, 'Whole scan'))));
  if (S.compare) {
    side.append(group('Compare', ...Object.entries(S.compare).map(([e, r]) => h('div', { class: 'row' },
      h('span', { class: 'dot', style: { width: '12px', height: '3px', background: CMP_COLORS[e] || '#888' } }),
      h('div', { class: 'f' }, engName(e), h('span', { class: 'muted small' }, r.error ? ' — ' + r.error : ` — ${r.polys.length} sheet(s), ${r.seconds}s`)),
      r.error ? null : h('button', { class: 'btn small', onclick: () => { S.engine = e; detect(); } }, 'Use')))));
  }
  const list = h('div');
  (st?.sheets || []).forEach((s, i) => {
    const name = S.names[s.id];
    list.append(h('div', { class: 'sheet' + (isSel(s.id) ? ' sel' : ''), title: 'Double-click: open its cut', ondblclick: e => { if (!e.target.closest('button, input')) openCutOf(s, e); }, oncontextmenu: e => { e.preventDefault(); soloSheet(s.id); }, onclick: e => {
      if (e.altKey) { soloSheet(s.id); renderSide(); draw(); return; }
      if (e.metaKey) toggleSel(s.id);
      else if (e.shiftKey && S._primary) { const ids = st.sheets.map(x => x.id), a = ids.indexOf(S._primary), b = ids.indexOf(s.id); selectIds(ids.slice(Math.min(a, b), Math.max(a, b) + 1), true); S._primary = s.id; }
      else S.selSheet = s.id;
      renderSide(); draw();
    } },
      h('input', { type: 'checkbox', checked: s.on !== false, title: 'In the cut · ⌃-click or ⌥-click: only this one',
        onclick: e => { e.stopPropagation(); if (e.ctrlKey) e.preventDefault(); else if (e.altKey) { e.preventDefault(); soloSheet(s.id); } },
        oncontextmenu: e => { e.preventDefault(); e.stopPropagation(); soloSheet(s.id); },
        onchange: e => commit(() => { s.on = e.target.checked; }) }),
      h('span', { class: 'dot', style: { background: sheetColor(S.st?.sheets?.[i], i) } }),
      h('div', { class: 'nm', title: name || '' }, (name ? name.split('/').pop() : 'not cut yet') , h('small', {}, `${S.where?.objects?.[s.id] ? `⧉ ${S.where.objects[s.id].side || 'object'} · ` : ''}${s.engine || 'manual'}${sheetEdited(s) ? ' · edited' : ''}${s.holes?.length ? ` · ${s.holes.length} hole(s)` : ''}${s.rot ? ` · ⟳ ${s.rot}°` : ''}${s.ocr ? ' · text' : ''}${isInverted(s) ? ' · inverted' : ''}${S.info && s.poly?.length && !isInverted(s) ? (() => { const b = bbox(s.poly); return ` · ≈ ${((b[2] - b[0]) / S.info.ppm).toFixed(0)} × ${((b[3] - b[1]) / S.info.ppm).toFixed(0)} mm`; })() : ''}`)),
      h('div', {}, h('button', { class: 'btn small', title: 'Preview the cut', onclick: e => { e.stopPropagation(); cutoutDialog(s); } }, '👁'))));
  });
  if (!st?.sheets.length) list.append(h('div', { class: 'muted' }, 'No sheets yet. Press Detect, or draw one with the polygon or box tool.'));
  const many = selSheets();
  const sel = many.length > 1 ? null : st?.sheets.find(s => s.id === S.selSheet);
  if (many.length > 1) list.append(h('div', { class: 'multi' },
    h('div', { class: 'mh' }, `${many.length} sheets selected`),
    h('div', { class: 'btns' },
      h('button', { class: 'btn small', title: 'Rotate 90° left, lossless', onclick: () => rotateSheets(many, -90) }, '⟲ 90°'),
      h('button', { class: 'btn small', title: 'Rotate 90° right, lossless', onclick: () => rotateSheets(many, 90) }, '⟳ 90°'),
      h('button', { class: 'btn small', onclick: () => commit(() => many.forEach(x => x.on = true)) }, 'Into the cut'),
      h('button', { class: 'btn small', onclick: () => commit(() => many.forEach(x => x.on = false)) }, 'Out of the cut'),
      h('button', { class: 'btn small', title: 'Make one sheet out of these (each keeps its exact edge)', onclick: mergeSelected }, 'Merge into one'),
      h('button', { class: 'btn small', title: 'These parts are the same piece of paper (the two pages of a double page, front and back scanned together): joined in the library, every view shows them together. Each keeps its own cut', onclick: () => joinDialog(many.map(x => ({ ref: { rel: S.rel, id: x.id }, label: x.label || (S.names[x.id] || '').split('/').pop() || 'part', title: S.rel.split('/').pop(), rel: cutOfSheet(x), side: S.where?.objects?.[x.id]?.side }))) }, 'Join as one object…'),
      h('button', { class: 'btn small', title: 'Everything except these (⇧⌘I)', onclick: invertSelected }, 'Invert'),
      h('button', { class: 'btn small', disabled: !many.some(x => sheetEdited(x) && x.poly0), onclick: () => commit(() => many.forEach(x => { if (x.poly0) { x.poly = JSON.parse(JSON.stringify(x.poly0)); x.ops = []; } })) }, 'Undo their edits'),
      h('button', { class: 'btn small', onclick: deleteSelected }, 'Delete')),
    h('div', { class: 'row' }, h('label', {}, 'Label all'), h('input', { type: 'text', class: 'f', placeholder: 'same label on each', onchange: e => commit(() => many.forEach(x => x.label = e.target.value)) })),
    h('div', { class: 'small muted' }, 'Lasso, rectangle, wand and brush in Cut mode act on all of them. ⌘-click toggles, ⇧-click adds a range, drag on empty space to box-select, ⌘A selects all. ⌃-click (or ⌥-click) one part: only that one is in the cut.')));
  side.append(group('Sheets', list, sel ? h('div', { style: { marginTop: '6px' } },
    h('div', { class: 'row' }, h('label', {}, 'Label'), h('input', { type: 'text', class: 'f', value: sel.label || '', placeholder: 'used by {label} in names',
      onchange: e => commit(() => { sel.label = e.target.value; }) })),
    h('div', { class: 'btns' },
      h('button', { class: 'btn small', title: 'Rotate 90° left, lossless', onclick: () => rotateSheets([sel], -90) }, '⟲ 90°'),
      h('button', { class: 'btn small', title: 'Rotate 90° right, lossless', onclick: () => rotateSheets([sel], 90) }, '⟳ 90°'),
      info('Turns the part by 90°; its cut turns with it (pixels moved, never resampled: nothing is lost).'),
      h('button', { class: 'btn small', disabled: !sheetEdited(sel) || !sel.poly0, onclick: () => commit(() => { sel.poly = JSON.parse(JSON.stringify(sel.poly0)); sel.ops = []; }) }, 'Undo all edits'),
      h('button', { class: 'btn small', title: 'Everything except this sheet (⇧⌘I)', onclick: invertSelected }, 'Invert'),
      h('button', { class: 'btn small', onclick: deleteSelected }, 'Delete')),
    sel.ocr !== undefined ? h('div', { class: 'small', style: { marginTop: '6px' } }, h('a', { href: '#', onclick: e => { e.preventDefault(); toggleTextPane(true); } }, sel.ocr ? `Text: ${sel.ocr.split('\n').length} line(s) · show` : 'No text found · show')) : null,
    S.where?.objects?.[sel.id] ? objectLine(S.where.objects[sel.id], { rel: S.rel, id: sel.id }) : null) : null,
    (st?.history || []).length ? h('div', { class: 'row', style: { marginTop: '6px' } }, h('label', {}, 'Earlier'),
      h('select', { class: 'f', onchange: e => { if (e.target.value !== '') restoreVersion(+e.target.value); } },
        h('option', { value: '' }, `${st.history.length} earlier version(s)…`),
        st.history.map((v, i) => h('option', { value: i }, `${new Date(v.time * 1000).toLocaleString()} · ${v.engine || 'manual'} · ${v.sheets.length} sheet(s)`))),
      info('Every time Detect replaces the sheets, the previous ones are kept here (the last 15). Sheets you made by hand are never replaced by Detect.')) : null));
  side.append(group('Cut',
    h('div', { class: 'small muted' }, 'Names follow the template in Settings: ', h('code', {}, S.settings.template), ' ', info(TIPS.template)),
    h('div', { class: 'small muted' }, `Format: ${S.settings.export_format === 'jxl' ? 'JPEG XL lossless' : 'PNG'} · a different cut with a name already taken ${S.settings.export_existing === 'replace' ? 'replaces it (old one kept in studio-data/replaced)' : 'gets a new number, the old one stays'}. Change in Settings.`),
    h('div', { class: 'btns' },
      h('button', { class: 'btn default', disabled: !st?.sheets.some(s => s.on !== false), onclick: () => doExport() }, 'Cut'),
      h('button', { class: 'btn', disabled: !st?.sheets.some(s => s.on !== false), title: 'A copy of the cuts as they are now, in a subfolder: it stays like this and does not follow its parts (e.g. an odd but interesting version)', onclick: () => doExport(S.settings.export_subfolder || 'extra') }, `Freeze a copy in ${S.settings.export_subfolder || 'extra'}/`),
      h('button', { class: 'btn', onclick: () => api.post('open', { what: 'finder', rel: S.rel }) }, 'Source in Finder'),
      S.rel.startsWith('failed/') ? h('button', { class: 'btn', onclick: () => markChecked([S.rel]) }, '✓ Checked') : null),
    // un ritaglio gia' salvato aperto qui: girare il file stesso (senza perdita)
    S.rel.startsWith('cut/') && /\.(png|jxl)$/i.test(S.rel) ? h('div', { class: 'row', style: { marginTop: '6px' } }, h('label', {}, 'This cut'),
      h('button', { class: 'btn small', title: 'Rotate this cut and its part left, lossless', onclick: () => rotateOpenFile(-90) }, '⟲ 90°'),
      h('button', { class: 'btn small', title: 'Rotate this cut and its part right, lossless', onclick: () => rotateOpenFile(90) }, '⟳ 90°'),
      info('Rotates this cut and its part together, and the part’s other cuts (pixels moved, never resampled). Previous versions stay in studio-data/replaced; metadata and true size carry over.')) : null,
    st?.exported ? h('div', { class: 'small', style: { marginTop: '6px', color: '#2d7a2d' } }, '✓ Cut ' + new Date(st.exported * 1000).toLocaleString()) : null));
  const hc = h('canvas', { class: 'hist', width: 540, height: 180, title: 'Click: linear / log scale', onclick: () => { S.histLog = !S.histLog; drawHist(hc); } });
  side.append(group(h('span', {}, 'Histogram' + (sel ? ' — selected sheet' : ' — whole scan'), ' ', info(TIPS.hist)), hc, h('div', { class: 'small muted' }, 'Read-only. Grey: lightness; lines: R G B; dashed: the background colour the cut found.')));
  loadHist(hc, sel);
  side.append(group('Scan', h('div', { class: 'small muted' }, `${S.info.w} × ${S.info.h} px · ${S.info.dpi} dpi · ${S.info.mm[0]} × ${S.info.mm[1]} mm`)));
}

// ------------------------------------------------------------ barra in basso
// quali bottoni della barra in basso possono fare qualcosa adesso; updateNavbar li accende e spegne senza
// ridisegnare la barra (la riga di stato resta)
// la lista che le frecce in basso scorrono, e dove si e': la galleria o la scansione aperta, oppure le fonti o i tagli della libreria
function stepList() {
  if (S.view === 'library') {
    if (LIB.mode === 'objects') return [LIB.items || [], (LIB.items || []).findIndex(x => x.uuid === LIB.sel)];
    if (LIB.mode === 'cutouts') return [LIB.cuts || [], (LIB.cuts || []).findIndex(x => x.uuid === LIB.cut)];
    return [[], -1];
  }
  const ed = S.view === 'editor', items = (S.view === 'gallery' || ed) ? visibleItems() : [], cur = ed ? S.rel : S.anchor;
  return [items, cur ? items.findIndex(x => x.rel === cur) : -1];
}
function navOff() {
  const [items, i] = stepList(), rnd = S.shuffle && items.length > 1;
  return { prev: !items.length || (i === 0 && !rnd), next: !items.length || (i >= items.length - 1 && !rnd), undo: !S.hist.length, redo: !S.fut.length,
           back: !S.navBack.length && !tabOpener(), fwd: !S.navFwd.length };
}
function updateNavbar() {
  const off = navOff(); for (const k in off) $('#nb-' + k)?.classList.toggle('off', off[k]);
  const o = $('#navbar .orb'); if (o && S.view === 'editor') o.title = S.st?.sheets.length ? 'Cut (⌘S): the cuts of the parts; afterwards they follow every change of their part' : 'Pass whole (⌘S): no parts yet, so the whole scan becomes one cut';
}
function renderNavbar() {
  const nb = $('#navbar'); nb.innerHTML = '';
  const ed = S.view === 'editor';
  // i bottoni che non possono fare niente si vedono spenti: nell'editor annulla e ripeti, altrove indietro e avanti
  // (come ⌘[ e ⌘]); le frecce scorrono le scansioni della galleria, o quella aperta
  const btn = (icon, title, fn, id) => h('div', { class: 'nb' + (navOff()[id] ? ' off' : ''), id: 'nb-' + id, title, onclick: e => { if (!e.currentTarget.classList.contains('off')) fn(e); } }, svg(icon));
  nb.append(
    h('div', { class: 'left' }, h('span', { class: 'status', id: 'status' }, ''), h('div', { class: 'progress', id: 'jobbar', style: { width: '90px', display: 'none' } }, h('i', { style: { width: '0%' } }))),
    h('div', { class: 'pair' }, btn(I.pprev, 'Previous (←) · ⌥: the first', e => step(-1, e.altKey), 'prev'), btn(I.pnext, 'Next (→) · ⌥: the last', e => step(1, e.altKey), 'next')),
    h('div', { class: 'nb' + (S.shuffle ? ' on' : ''), title: 'Shuffle: the arrows (and ← →) go to a random scan instead of the next one', onclick: e => { S.shuffle = !S.shuffle; store('shuffle', S.shuffle ? '1' : ''); e.currentTarget.classList.toggle('on', S.shuffle); updateNavbar(); } }, svg(I.shuffle)),
    h('div', { class: 'orb', title: ed ? (S.st?.sheets.length ? 'Cut (⌘S): the cuts of the parts; afterwards they follow every change of their part' : 'Pass whole (⌘S): no parts yet, so the whole scan becomes one cut') : 'Scan the next page with the scanner, areas and settings of the Scanners page (Space, when “Space bar scans” is on)', onclick: () => ed ? doExport() : scanNextPage() }, svg(ed ? I.orb_cut : I.orb_scan)),
    ed ? h('div', { class: 'pair' }, btn(I.undo, 'Undo (⌘Z)', undo, 'undo'), btn(I.redo, 'Redo (⇧⌘Z)', redo, 'redo'))
       : h('div', { class: 'pair' }, btn(I.back, 'Back (⌘[)', navBack, 'back'), btn(I.fwd, 'Forward (⌘])', navFwd, 'fwd')),
    ed ? h('div', { class: 'right' }, btn(I.zout, 'Zoom out (−)', () => zoomBy(1 / 1.4)),
      h('span', { class: 'zpct', id: 'zpct' }),
      h('input', { type: 'range', class: 'zoom', id: 'zoom', min: -60, max: 60, value: 0, oninput: e => zoomTo(e.target.value) }),
      btn(I.zin, 'Zoom in (+)', () => zoomBy(1.4)), btn(I.fit, 'Fit (⌘0) · actual pixels (⌘1)', fit)) : '',
  );
  updateJobBar();
}
let statusTimer;
function status(msg, sticky) { const el = $('#status'); if (!el) return; el.textContent = msg; clearTimeout(statusTimer); if (!sticky) statusTimer = setTimeout(() => el.textContent = '', 6000); }
// d: -1 o 1; edge: fino in fondo (⌥); con "a caso" acceso, uno qualunque che non sia questo
function step(d, edge) {
  const [items, cur] = stepList(), n = items.length; if (!n) return;
  let i;
  if (S.shuffle && n > 1) { do i = Math.floor(Math.random() * n); while (i === cur); }
  else if (edge) i = d < 0 ? 0 : n - 1;
  else i = Math.max(0, Math.min(n - 1, cur < 0 ? 0 : cur + d));
  if (S.view === 'library') {
    const it = items[i];
    if (LIB.mode === 'objects') { LIB.anchor = i; libSelect(it.uuid); }
    else { LIB.picks = new Set([it.uuid]); LIB.anchor = i; libReadLabel(); libSelectCut(it); }
    $$('#libgrid .thumb')[i]?.scrollIntoView({ block: 'nearest' }); updateNavbar(); return;
  }
  if (S.view === 'editor') openScan(items[i].rel); else { S.sel = new Set([items[i].rel]); S.anchor = items[i].rel; gallerySel(); renderSide(); $(`#main .gallery .thumb[data-rel="${CSS.escape(items[i].rel)}"]`)?.scrollIntoView({ block: 'nearest' }); }
}

// ------------------------------------------------------------ editor
const V = { s: 1, ox: 0, oy: 0, img: null, pScale: 1, tile: null, mtile: null, dpr: 1, cw: 0, ch: 0 };
let cv, ctx, hud, busyEl;

async function openScan(rel) {
  // la stessa scansione in due schede si contraddirebbe: si va alla scheda che ce l'ha gia'
  const other = TABS.list.findIndex((t, i) => i !== TABS.i && t.loc === 'scan:' + rel);
  if (other >= 0) return switchTab(other);
  if (S.view === 'editor' && S.rel !== rel) await flushSave();
  remember('scan:' + rel);
  useRemembered(rel);
  S.rel = rel; S.selSheet = null; S.compare = null; S.hist = []; S.fut = []; if (S.focus && S.focus.src !== rel) S.focus = null; S.libTexts = []; S.where = null; S.find = null; V.tile = V.mtile = null;
  // niente dell'immagine di prima resta a schermo mentre arriva questa (si vedeva l'originale, o un altro disegno)
  S.info = null; S.st = null; V.img = null; clearTimeout(tileTimer); tileSeq++;
  const parts = rel.split('/'); if (parts.length >= 2) S.dir = parts.slice(0, -1).join('/');
  if (!(S.items || []).some(x => x.rel === rel)) api.get('list', { dir: S.dir }).then(l => { if (S.rel === rel) { S.items = l; updateNavbar(); } }).catch(() => {});
  S.view = 'editor';
  renderCmdbar(); renderNav(); renderNavbar();
  const main = $('#main'); main.innerHTML = '';
  const tools = [['select', I.t_select, 'Select (V)'], ['hand', I.t_hand, 'Pan (H, or hold Space)'], ['points', I.t_points, 'Edit points (A): drag; double-click an edge adds, ⌥-click removes'],
    ['poly', I.t_poly, 'New sheet by polygon (P): click points, Enter to close'], ['rect', I.t_rect, 'Rectangle (M): add or cut a rectangle'], ['lasso', I.t_lasso_add, 'Lasso (L; K = lasso in Cut mode)'],
    ['wand', I.t_wand, 'Magic Wand (W): click a colour to select it, like Photoshop. Options appear in the bar above the scan'], ['brush', I.t_brush_add, 'Brush (B; E = eraser)'], ['text', I.t_text, 'Read text (T): drag a box over any writing; the text appears in a window next to the scan'], ['box', I.t_box, 'Detect inside a box (R) with the chosen engine'],
    // il clic di SAM 3 solo con SAM 3 scelto come motore: un motore fra gli altri, non uno strumento fisso
    ...(S.engine === 'sam3' ? [['sam', I.t_sam, 'SAM 3 (S): click the object the prompt names (⌥-click excludes), or drag a box. Enter starts a new object.']] : [])];
  const tb = h('div', { class: 'toolbox' }, tools.map(([id, ic, tip]) => h('div', { class: 'tool' + (S.tool === id ? ' on' : ''), 'data-tool': id, title: tip, onclick: () => setTool(id) }, svg(ic))),
    h('hr'),
    h('label', { class: 'opt', title: 'Only the image: no parts, shading or boxes (Y)' }, h('input', { type: 'checkbox', id: 'plainview', checked: !!S.plain, onchange: e => togglePlain(e.target.checked) }), h('br'), 'Image only'),
    h('label', { class: 'opt', title: 'Darken what will be cut away (O)' }, h('input', { type: 'checkbox', id: 'cutview', checked: S.showCut, onchange: e => { S.showCut = e.target.checked; requestTile(); draw(); } }), h('br'), 'Cut view ', info(TIPS.cutview)));
  const optbar = h('div', { class: 'optbar', id: 'optbar' });
  const stage = h('div', { class: 'stage bg-' + S.bg });
  cv = h('canvas'); hud = h('div', { class: 'hud' }); busyEl = h('div', { class: 'busy' }, h('div', { style: { width: '220px', background: '#fff', padding: '12px', border: '1px solid #9bb', borderRadius: '4px', boxShadow: '0 3px 12px rgba(0,0,0,.25)' } }, h('div', { id: 'busymsg', style: { marginBottom: '6px' } }, 'Working…'), h('div', { class: 'progress marquee' }, h('i'))));
  const loupe = h('canvas', { class: 'loupe', id: 'loupe', width: 360, height: 360 });
  const dens = h('div', { class: 'dens', id: 'dens' });
  // come le finestrelle di Vista: un clic sulla barra del titolo la chiude e la riapre
  dens.addEventListener('click', e => { if (!e.target.closest('.dh')) return; S.densShut = !S.densShut; store('densshut', S.densShut ? '1' : ''); dens.classList.toggle('collapsed', S.densShut); const t = dens.querySelector('.dtog'); if (t) t.textContent = S.densShut ? '▾' : '▴'; if (measAt) measure(measAt.pt, measAt.sx, measAt.sy); });
  stage.append(cv, hud, dens, loupe, busyEl);
  main.append(addressBar(parts.slice(0, -1).join('/'), parts.at(-1)), optbar, h('div', { class: 'editor' }, tb, stage, mirrorEl(), h('div', { class: 'textpane', id: 'textpane' })));
  renderOptions();
  ctx = cv.getContext('2d');
  bindCanvas(stage);
  new ResizeObserver(() => { resize(); draw(); }).observe(stage);
  $('#title').textContent = `${parts.at(-1)} - Scan Studio`;
  try {
    // tutto insieme: misure, parti, la libreria e i testi non aspettano l'immagine. Mentre l'anteprima arriva si vede
    // la miniatura della galleria (gia' fatta: si chiede solo se la galleria l'ha mostrata), poi l'anteprima
    const where = api.get('library/where', { rel }).catch(() => null), texts = api.get('library/texts_for', { rel }).catch(() => null);
    const low = (S.items || []).some(x => x.rel === rel) ? new Image() : null;
    if (low) low.src = `/api/thumb?${qs({ rel, size: thumbPx() })}&v=${PREV_V}`;
    const [info, st] = await Promise.all([api.get('info', { rel }), api.get('state', { rel })]);
    if (S.rel !== rel) return;
    S.info = info; setState(st);                         // misure e parti di questo file: si disegnano subito
    resize(); fit(); restoreTab(rel); renderSide(); renderTextPane(); renderMirror(); renderCmdbar(); renderOptions(); draw();
    where.then(w => { if (w && S.rel === rel) { S.where = w; renderSide(); } });
    texts.then(t => { if (!t || S.rel !== rel) return; S.libTexts = t; if (S.libTexts.length) toggleTextPane(true); renderTextPane(); renderMirror(); draw(); });
    if (BUSY[rel]) busy(true, BUSY[rel], rel);
    let full = false;
    if (low) low.decode().then(() => { if (S.rel === rel && !full && S.info === info) { V.img = low; V.pScale = low.naturalWidth / info.w; draw(); } }).catch(() => {});
    const im = new Image(); im.src = `/api/preview?${qs({ rel })}&v=${PREV_V}&k=${info.key || ''}`; await im.decode();
    if (S.rel !== rel || S.info !== info) return;
    full = true; V.img = im; V.pScale = im.naturalWidth / info.w; draw();
    // alla prima apertura solo il taglio automatico (veloce); SAM e gli altri motori solo con Detect
    if (!st.sheets.length && !/^cut\//.test(rel)) status('No sheets yet: choose an engine and press Detect (or draw one).');
  } catch (e) {
    // il file non c'e' piu' (spostato dall'agente o cancellato): si torna alla cartella
    if (S.rel !== rel) return;
    const gone = /No such file|not found|FileNotFound/i.test(e.message);
    // passato in JPEG XL dentro la libreria: stesso nome, .jxl (una scheda o un collegamento di prima lo ritrova)
    const jxl = gone && /\.(png|tiff?)$/i.test(rel) ? rel.replace(/\.(png|tiff?)$/i, '.jxl') : null;
    if (jxl && await api.get('info', { rel: jxl }).then(() => true, () => false)) {
      const t = TABS.list[TABS.i]; if (t && t.loc === 'scan:' + rel) t.loc = 'scan:' + jxl;
      return openScan(jxl);
    }
    S.rel = null; S.info = null; S.st = null; $('#title').textContent = 'Scan Studio';
    await openDir(S.dir || 'originals');
    alertDialog(gone ? 'This scan is no longer there' : 'Could not open this scan',
      gone ? `${parts.at(-1)} was moved or deleted (the agent moves new scans from the inbox to originals/). The folder has been refreshed.` : e.message);
  }
}
function leaveEditor() { flushSave(); $('#title').textContent = 'Scan Studio'; }
function setState(st) { S.names = st.names || {}; delete st.names; (st.sheets || []).forEach((x, i) => { if (!x.color) x.color = COLORS[i % COLORS.length]; }); S.st = st; }
const MODE_NAMES = { new: 'New selection', add: 'Add', sub: 'Subtract', int: 'Intersect' };
// le icone dei modi come in Photoshop: un quadrato, due uniti, uno meno l'altro, la parte comune
const MODE_ICONS = {
  new: '<svg viewBox="0 0 22 16"><rect x="5" y="2.5" width="12" height="11" fill="#cfe6fb" stroke="#24548a"/></svg>',
  add: '<svg viewBox="0 0 22 16"><path d="M2.5 2.5h9v4h8v8h-9v-4h-8z" fill="#b9e6b4" stroke="#1d6b2a"/></svg>',
  sub: '<svg viewBox="0 0 22 16"><path d="M2.5 2.5h9v4h-1v4h-8z" fill="#cfe6fb" stroke="#24548a"/><rect x="10.5" y="6.5" width="9" height="8" fill="#fff" stroke="#b03030" stroke-dasharray="2 1.2"/></svg>',
  int: '<svg viewBox="0 0 22 16"><rect x="2.5" y="2.5" width="9" height="8" fill="#fff" stroke="#6b52c9" stroke-dasharray="2 1.2"/><rect x="10.5" y="6.5" width="9" height="8" fill="#fff" stroke="#6b52c9" stroke-dasharray="2 1.2"/><rect x="10.5" y="6.5" width="1" height="4" fill="#c9bdf5" stroke="#3b2a99"/></svg>',
};
const MODE_HINTS = {
  new: 'makes a new, separate sheet from what you select (e.g. only the ink: turn Contiguous off and click a black line)',
  add: 'adds what you select to the sheet',
  sub: 'cuts what you select away from the sheet',
  int: 'keeps only the part of the sheet that is also in your selection (e.g. only the ink inside this page)',
};
function setMode(m) { S.mode = m; renderOptions(); }
function modeGroup() {
  return h('div', { class: 'og' }, h('span', { class: 'ol' }, 'Mode'),
    h('div', { class: 'segs' }, ['new', 'add', 'sub', 'int'].map(m => h('div', { class: 'seg' + (S.mode === m ? ' on' : ''), title: MODE_NAMES[m] + ': ' + MODE_HINTS[m] + ({ add: ' (hold ⇧)', sub: ' (hold ⌥)', int: ' (hold ⇧⌥)' }[m] || ''), onclick: () => setMode(m) },
      svg(MODE_ICONS[m]), h('span', {}, MODE_NAMES[m])))));
}
function numSlider(label, val, min, max, step, unit, onv, tip) {
  const num = h('input', { type: 'number', class: 'onum', min, max, step, value: val });
  const rng = h('input', { type: 'range', class: 'orng', min, max, step, value: val });
  rng.oninput = () => { num.value = rng.value; onv(+rng.value); };
  num.onchange = () => { const v = Math.max(min, Math.min(max, +num.value || min)); num.value = v; rng.value = v; onv(v); };
  return h('div', { class: 'og' }, h('span', { class: 'ol' }, label), rng, num, unit ? h('span', { class: 'ou' }, unit) : null, tip ? info(tip) : null);
}
const TOOL_TITLES = { text: 'Read text', select: 'Select', hand: 'Pan', points: 'Edit points', poly: 'Polygon', rect: 'Rectangle selection', lasso: 'Lasso selection', wand: 'Magic Wand', brush: 'Brush', box: 'Detect in a box', sam: 'SAM 3' };
function renderOptions() {
  const bar = $('#optbar'); if (!bar) return;
  bar.innerHTML = '';
  const t = S.tool;
  const hint = txt => h('div', { class: 'ohint' }, txt);
  const icon = (S.tool && I['t_' + (t === 'lasso' ? 'lasso_add' : t === 'brush' ? 'brush_add' : t)]) || '';
  bar.append(h('div', { class: 'otool' }, svg(icon), h('b', {}, TOOL_TITLES[t] || t)));
  // su un taglio gli strumenti fanno le parti del taglio (un taglio del taglio); il bordo del taglio stesso si ritocca sulla scansione
  if (S.view === 'editor' && cutOfPart() && ['brush', 'lasso', 'rect', 'wand', 'points', 'poly', 'box', 'sam'].includes(t))
    bar.append(h('button', { class: 'btn small', title: 'Opens the scan on this cut’s part only (the real pixels are there): add back or cut away its edge, then Done', onclick: () => editPart(t === 'box' || t === 'sam' ? null : t) }, 'Refine this cut on its scan…'));
  if (t === 'wand') {
    bar.append(modeGroup(),
      numSlider('Tolerance', S.wandTol, 1, 120, 1, 'of 255 / channel', v => { S.wandTol = v; }, TIPS.wand),
      h('label', { class: 'og' }, h('input', { type: 'checkbox', checked: S.wandContig, onchange: e => { S.wandContig = e.target.checked; renderOptions(); } }), ' Contiguous', info(TIPS.contig)),
      hint(`Click a colour on the scan. ${MODE_NAMES[S.mode]} ${MODE_HINTS[S.mode]}.${S.wandContig ? '' : ' Contiguous is off: every pixel of that colour on the whole scan.'}`));
  } else if (t === 'lasso' || t === 'rect') {
    bar.append(modeGroup(), hint(`${t === 'rect' ? 'Drag a rectangle' : 'Drag around an area'}. ${MODE_NAMES[S.mode]} ${MODE_HINTS[S.mode]}.`));
  } else if (t === 'brush') {
    bar.append(h('div', { class: 'og' }, h('span', { class: 'ol' }, 'Paint'),
        h('div', { class: 'segs' }, [['add', 'Add'], ['sub', 'Erase']].map(([m, l]) => h('div', { class: 'seg' + ((S.mode === m || (m === 'add' && S.mode !== 'sub')) ? ' on' : ''), onclick: () => setMode(m) }, svg(MODE_ICONS[m]), h('span', {}, l))))),
      numSlider('Size', S.brushMM, 0.2, 20, 0.1, 'mm' + (S.info ? ` · ${Math.round(S.brushMM * S.info.ppm)} px` : ''), v => { S.brushMM = v; const u = $('#optbar .ou'); if (u && S.info) u.textContent = `mm · ${Math.round(v * S.info.ppm)} px`; draw(); }, TIPS.brush),
      hint(S.mode === 'sub' ? 'Paint over what should become transparent.' : 'Paint over paper the cut missed. [ and ] change the size.'));
  } else if (t === 'select') bar.append(hint('Click a sheet to select it. ⇧ or ⌘ click adds more; drag on empty space to select with a box; ⌃-click: cut only that one; Delete removes.'));
  else if (t === 'hand') bar.append(hint('Drag to move around. Also: hold Space with any tool, or scroll with two fingers.'));
  else if (t === 'points') bar.append(hint('Drag the points of the selected sheet. Double-click an edge to add a point, ⌥-click a point to remove it.'));
  else if (t === 'poly') bar.append(hint('Click the corners of a new sheet; Enter (or double-click) closes it, Esc cancels.'));
  else if (t === 'text') bar.append(h('div', { class: 'og' }, h('span', { class: 'ol' }, 'Reader'), h('b', {}, ocrName()), ' ', h('a', { href: '#', onclick: e => { e.preventDefault(); go('addons'); } }, 'change…')),
    hint('Drag a box over any writing. Whole sheets: select them and use Text › Read text.'));
  else if (t === 'box') bar.append(h('div', { class: 'og' }, h('span', { class: 'ol' }, 'Engine'), h('b', {}, engName(S.engine))), hint('Drag a box: the chosen engine looks for sheets only inside it, and adds them.'));
  else if (t === 'sam') bar.append(h('div', { class: 'og' }, h('span', { class: 'ol' }, 'Prompt'), h('b', {}, '“' + samParams().prompt + '”'), h('button', { class: 'btn small', onclick: samPromptDialog }, 'Change…')),
      hint('Click the object SAM 3 should pick (⌥-click excludes one), or drag a box to search inside it. Enter starts a new object.'));
}
function setBg(b) { S.bg = b; store('bg', b); const st = $('.stage'); if (st) st.className = 'stage bg-' + b; renderCmdbar(); if (S.view === 'gallery') renderGallery(); draw(); }
function setTool(t) {
  if (t === 'text' && !S.textPane) setTimeout(() => toggleTextPane(true), 0);     // lo strumento Testo apre il suo pannello
  S.tool = t; S.poly = null; S.sam = null; renderOptions(); $$('.toolbox .tool').forEach(el => el.classList.toggle('on', el.dataset.tool === t)); cv && (cv.style.cursor = cursorFor(t)); draw();
}
const cursorFor = t => ({ hand: 'grab', select: 'default', points: 'default', box: 'crosshair', text: 'text', poly: 'crosshair', rect: 'crosshair', lasso: 'crosshair', wand: 'crosshair', brush: 'none', sam: 'crosshair' })[t];

function resize() {
  const r = cv.parentElement.getBoundingClientRect();
  V.dpr = window.devicePixelRatio || 1; V.cw = r.width; V.ch = r.height;
  cv.width = Math.round(r.width * V.dpr); cv.height = Math.round(r.height * V.dpr);
}
function fit() {
  if (!S.info) return;
  const m = 24, s = Math.min((V.cw - 2 * m) / S.info.w, (V.ch - 2 * m) / S.info.h);
  V.s = s; V.ox = (V.cw - S.info.w * s) / 2; V.oy = (V.ch - S.info.h * s) / 2; viewChanged();
}
function zoomAt(f, sx, sy) {
  const ns = Math.max(0.01, Math.min(16, V.s * f)); f = ns / V.s;
  V.ox = sx - (sx - V.ox) * f; V.oy = sy - (sy - V.oy) * f; V.s = ns; viewChanged();
}
const zoomBy = f => zoomAt(f, V.cw / 2, V.ch / 2);
function zoomTo(v) { const fitS = Math.min((V.cw - 48) / S.info.w, (V.ch - 48) / S.info.h); zoomAt(fitS * Math.pow(2, v / 10) / V.s, V.cw / 2, V.ch / 2); }
function actual() { zoomAt(1 / V.dpr / V.s, V.cw / 2, V.ch / 2); }
function viewChanged() {
  const zp = $('#zpct'); if (zp) zp.textContent = S.view === 'editor' && S.info ? Math.round(V.s * V.dpr * 100) + '%' : '';
  const z = $('#zoom'); if (z && S.info) { const fitS = Math.min((V.cw - 48) / S.info.w, (V.ch - 48) / S.info.h); z.value = Math.round(10 * Math.log2(V.s / fitS)); }
  requestTile(); draw();
}
const toImg = (sx, sy) => [(sx - V.ox) / V.s, (sy - V.oy) / V.s];
const toScr = (x, y) => [x * V.s + V.ox, y * V.s + V.oy];

// pezzi a piena risoluzione quando l'anteprima non basta (zoom sui bordi)
let tileTimer, tileSeq = 0;
function requestTile() {
  clearTimeout(tileTimer);
  tileTimer = setTimeout(async () => {
    if (!S.info) return;
    const zoomed = V.s * V.dpr > V.pScale * 1.05;
    const [x0, y0] = toImg(0, 0), [x1, y1] = toImg(V.cw, V.ch);
    const box = { x: Math.max(0, Math.floor(x0)), y: Math.max(0, Math.floor(y0)) };
    box.w = Math.min(S.info.w, Math.ceil(x1)) - box.x; box.h = Math.min(S.info.h, Math.ceil(y1)) - box.y;
    if (box.w <= 0 || box.h <= 0) return;
    const out = Math.round(box.w * V.s * V.dpr), seq = ++tileSeq, rel = S.rel;
    const get = async (path, extra) => {
      const r = await fetch(`/api/${path}?${qs({ rel, ...box, out, ...extra })}`);
      if (!r.ok) return null;
      const b = (r.headers.get('X-Box') || '').split(',').map(Number);
      return { bmp: await createImageBitmap(await r.blob()), box: b, rel };
    };
    const [t, m] = await Promise.all([zoomed ? get('tile') : null, S.showCut && S.st?.sheets.length ? get('masktile', { v: S.st.version }) : null]);
    if (seq !== tileSeq || rel !== S.rel) return;
    V.tile = t; V.mtile = m; draw();
  }, 140);
}

// ------------------------------------------------------------ disegno
function polyPath(c, pts) { if (!pts?.length) return; const [x, y] = toScr(...pts[0]); c.moveTo(x, y); for (let i = 1; i < pts.length; i++) c.lineTo(...toScr(...pts[i])); c.closePath(); }
function glowBox(c, b) {
  const [x0, y0] = toScr(b[0], b[1]), [x1, y1] = toScr(b[2], b[3]), p = 8;
  const x = x0 - p, y = y0 - p, w = x1 - x0 + 2 * p, hh = y1 - y0 + 2 * p, r = Math.max(4, Math.min(14, w / 4, hh / 4));
  c.save(); c.beginPath(); c.roundRect(x, y, w, hh, r);
  const g = c.createLinearGradient(0, y, 0, y + hh);
  g.addColorStop(0, 'rgba(255,255,230,.30)'); g.addColorStop(.48, 'rgba(255,250,150,.20)'); g.addColorStop(.52, 'rgba(255,244,110,.14)'); g.addColorStop(1, 'rgba(255,250,170,.20)');
  c.fillStyle = g; c.fill();
  c.lineWidth = 2.5; c.strokeStyle = 'rgba(200,180,0,.95)'; c.stroke();
  c.shadowBlur = 0; c.lineWidth = 1; c.strokeStyle = 'rgba(255,255,255,.85)'; c.beginPath(); c.roundRect(x + 2, y + 2, w - 4, hh - 4, Math.max(0, r - 2)); c.stroke();
  c.restore();
}
function draw() {
  placeMirror();
  if (!ctx || !S.info) return;
  const c = ctx; c.setTransform(V.dpr, 0, 0, V.dpr, 0, 0); c.clearRect(0, 0, V.cw, V.ch);
  // lo sfondo scelto si dipinge nel canvas: nella finestra trasparente dell'app i pixel
  // trasparenti del canvas mostrerebbero il vetro scuro dietro la finestra, non lo sfondo
  c.fillStyle = bgPaint(c); c.fillRect(0, 0, V.cw, V.ch);
  // la scansione con un'ombra, come una foto in Photo Gallery
  const [ix, iy] = toScr(0, 0), iw = S.info.w * V.s, ih = S.info.h * V.s;
  // una scansione su un foglio bianco con l'ombra; un ritaglio trasparente direttamente sullo sfondo scelto
  if (!S.info.alpha) { c.save(); c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 8; c.shadowOffsetY = 2; c.fillStyle = '#fff'; c.fillRect(ix, iy, iw, ih); c.restore(); }
  else { c.save(); c.setLineDash([4, 4]); c.strokeStyle = 'rgba(60,90,130,.45)'; c.strokeRect(ix - .5, iy - .5, iw + 1, ih + 1); c.restore(); }
  c.imageSmoothingEnabled = V.s * V.dpr < V.pScale * 2;
  if (V.img) c.drawImage(V.img, ix, iy, iw, ih);
  const tileOk = t => t && t.rel === S.rel && t.box.length === 4;
  if (tileOk(V.tile)) { c.imageSmoothingEnabled = false; const [a, b] = toScr(V.tile.box[0], V.tile.box[1]); c.drawImage(V.tile.bmp, a, b, (V.tile.box[2] - V.tile.box[0]) * V.s, (V.tile.box[3] - V.tile.box[1]) * V.s); }
  if (S.plain) return;                       // solo l'immagine: niente parti, ombreggiature, riquadri
  const sheets = (S.st?.sheets || []).filter(inFocus);       // ritocco dal taglio: le altre parti non si vedono
  // cio' che verra' tolto: scurito. Da vicino la maschera vera, da lontano i contorni
  const covers = t => { const [a, b] = toImg(0, 0), [e, f] = toImg(V.cw, V.ch); return t.box[0] <= Math.max(0, a) + 1 && t.box[1] <= Math.max(0, b) + 1 && t.box[2] >= Math.min(S.info.w, e) - 1 && t.box[3] >= Math.min(S.info.h, f) - 1; };
  if (S.showCut && sheets.length) {
    if (tileOk(V.mtile) && covers(V.mtile)) {
      c.imageSmoothingEnabled = false; const [a, b] = toScr(V.mtile.box[0], V.mtile.box[1]);
      c.drawImage(V.mtile.bmp, a, b, (V.mtile.box[2] - V.mtile.box[0]) * V.s, (V.mtile.box[3] - V.mtile.box[1]) * V.s);
    } else {
      c.save(); c.beginPath(); c.rect(ix, iy, iw, ih);
      sheets.filter(s => s.on !== false).forEach(s => { polyPath(c, s.poly); if (isInverted(s)) c.rect(ix, iy, iw, ih); });
      c.fillStyle = 'rgba(20,30,45,.42)'; c.fill('evenodd'); c.restore();
    }
  }
  sheets.forEach((sh, i) => (sh.areas || []).forEach((a, k) => {
    const col = sheetColor(S.st?.sheets?.[i], i), [x0, y0] = toScr(a.box[0], a.box[1]), [x1, y1] = toScr(a.box[2], a.box[3]);
    c.save(); c.setLineDash([5, 3]); c.lineWidth = 1.25; c.strokeStyle = col; c.strokeRect(x0, y0, x1 - x0, y1 - y0);
    c.setLineDash([]); c.font = '600 10px "Segoe UI", Tahoma, sans-serif'; const tag = `${sheetLetter(sh)}·${k + 1}`, w = c.measureText(tag).width + 8;
    c.fillStyle = col; c.globalAlpha = .85; c.fillRect(x0, y0, w, 13); c.globalAlpha = 1; c.fillStyle = '#fff'; c.fillText(tag, x0 + 4, y0 + 10); c.restore();
  }));
  if (!sheets.length) (S.libTexts || []).filter(t => t.box).forEach(t => {
    const [x0, y0] = toScr(t.box[0], t.box[1]), [x1, y1] = toScr(t.box[2], t.box[3]), col = t.color || '#8a96a6';
    c.save(); c.setLineDash([5, 3]); c.lineWidth = 1.25; c.strokeStyle = col; c.strokeRect(x0, y0, x1 - x0, y1 - y0);
    c.setLineDash([]); c.font = '600 10px "Segoe UI", Tahoma, sans-serif'; const w = c.measureText(t.region).width + 8;
    c.fillStyle = col; c.globalAlpha = .85; c.fillRect(x0, y0, w, 13); c.globalAlpha = 1; c.fillStyle = '#fff'; c.fillText(t.region, x0 + 4, y0 + 10); c.restore();
  });
  if (revealOn()) {
    const rv = revealOn(), boxes = [];
    sheets.forEach(sh => {
      if (revealsId(sh.id) && sh.poly?.length && !isInverted(sh) && (sh.ocr !== undefined || !rv.all)) boxes.push(bbox(sh.poly));
      (sh.areas || []).forEach(a => { if (revealsId(`${sh.id}/${a.id}`)) boxes.push(a.box); });
    });
    (S.st?.loose || []).forEach(b => { if (revealsId('loose:' + b.id)) boxes.push(b.box); });
    if (!sheets.length) (S.libTexts || []).forEach(t => { if (t.box && revealsText(t)) boxes.push(t.box); });
    boxes.forEach(b => glowBox(c, b));
  }
  for (const t of S.st?.loose || []) {
    const [a, b] = toScr(t.box[0], t.box[1]), [e, f] = toScr(t.box[2], t.box[3]);
    c.save(); c.setLineDash([6, 4]); c.lineWidth = 1.5; c.strokeStyle = '#888'; c.strokeRect(a, b, e - a, f - b); c.restore();
  }
  if (S.compare) for (const [e, r] of Object.entries(S.compare)) {
    if (!r.polys) continue;
    c.save(); c.setLineDash([6, 4]); c.lineWidth = 1.5; c.strokeStyle = CMP_COLORS[e] || '#888';
    r.polys.forEach(p => { c.beginPath(); polyPath(c, p); c.stroke(); }); c.restore();
  }
  sheets.forEach((s, i) => {
    const col = sheetColor(S.st?.sheets?.[i], i), sel = isSel(s.id), off = s.on === false;
    c.save();
    c.beginPath(); polyPath(c, s.poly);
    if (off) c.setLineDash([4, 4]);
    c.lineWidth = sel ? 3.5 : 2.5; c.strokeStyle = 'rgba(255,255,255,.85)'; c.stroke();
    c.lineWidth = sel ? 2 : 1.25; c.strokeStyle = off ? '#888' : col; c.stroke();
    if (sel) { c.fillStyle = col + '14'; c.fill(); }
    if (isInverted(s)) {
      // invertita: il bordo della scansione nel colore del foglio, il foglio tratteggiato dentro
      c.save(); c.setLineDash([8, 5]); c.lineWidth = sel ? 2.5 : 1.5; c.strokeStyle = col; c.strokeRect(ix + 1, iy + 1, iw - 2, ih - 2); c.restore();
    }
    for (const o of s.ops) {
      if (o.op === 'inv') continue;
      c.beginPath(); c.strokeStyle = c.fillStyle = o.op === 'add' ? 'rgba(40,170,60,.35)' : o.op === 'int' ? 'rgba(40,110,230,.30)' : 'rgba(220,40,40,.35)';
      if (o.kind === 'wand') { (o.outline || []).forEach(p => polyPath(c, p)); c.fill('evenodd'); const [x, y] = toScr(...o.seed); c.fillStyle = o.op === 'add' ? '#1e8a1e' : '#c22'; c.fillRect(x - 3, y - 3, 6, 6); }
      else if (o.kind === 'stroke') { c.lineWidth = Math.max(1, 2 * o.r * V.s); c.lineCap = c.lineJoin = 'round'; const [x, y] = toScr(...o.pts[0]); c.moveTo(x, y); o.pts.forEach(p => c.lineTo(...toScr(...p))); c.stroke(); }
      else { polyPath(c, o.pts); c.fill(); }
    }
    c.setLineDash([3, 2]); c.lineWidth = 1; c.strokeStyle = col;
    (s.holes || []).forEach(hp => { c.beginPath(); polyPath(c, hp); c.stroke(); });
    c.setLineDash([]);
    // etichetta: la lettera del foglio
    const p = s.poly.reduce((a, q) => (q[1] < a[1] || (q[1] === a[1] && q[0] < a[0])) ? q : a, s.poly[0]);
    if (p) {
      const [lx, ly] = toScr(...p), L = sheets.filter(x => x.on !== false).length > 1 ? 'abcdefghijklmnopqrstuvwxyz'[sheets.filter(x => x.on !== false).indexOf(s)] || '' : '';
      const txt = (off ? '(off) ' : '') + (L || '') + (s.label ? ' ' + s.label : '') + (isInverted(s) ? ' ⇄' : '') + (s.rot ? ` ⟳${s.rot}°` : '') + (sheetEdited(s) ? ' ✎' : '');
      if (txt.trim()) { c.font = '600 11px "Segoe UI", Tahoma, sans-serif'; const w = c.measureText(txt).width + 10;
        c.fillStyle = off ? '#888' : col; c.beginPath(); c.roundRect(lx, ly - 20, w, 16, 3); c.fill(); c.fillStyle = '#fff'; c.fillText(txt, lx + 5, ly - 8); }
    }
    if (s.id === S.selSheet && S.selSet.size === 1 && (S.tool === 'points')) {
      c.fillStyle = '#fff'; c.strokeStyle = '#000'; c.lineWidth = 1;
      s.poly.forEach((q, k) => { const [x, y] = toScr(...q); const hot = drag?.vertex === k || hoverV === k; c.fillStyle = hot ? col : '#fff'; c.fillRect(x - 3.5, y - 3.5, 7, 7); c.strokeRect(x - 3.5, y - 3.5, 7, 7); });
    }
    c.restore();
  });
  // disegno in corso
  if (S.poly?.length) { c.save(); c.beginPath(); const [x, y] = toScr(...S.poly[0]); c.moveTo(x, y); S.poly.forEach(p => c.lineTo(...toScr(...p))); if (mouse) c.lineTo(...toScr(...mouse)); c.strokeStyle = '#000'; c.setLineDash([4, 3]); c.lineWidth = 1.2; c.stroke(); S.poly.forEach(p => { const [a, b] = toScr(...p); c.fillStyle = '#fff'; c.fillRect(a - 3, b - 3, 6, 6); c.strokeRect(a - 3, b - 3, 6, 6); }); c.restore(); }
  if (drag?.lasso) { c.save(); c.beginPath(); polyPath(c, drag.lasso); c.fillStyle = drag.add ? 'rgba(40,170,60,.2)' : 'rgba(220,40,40,.2)'; c.fill(); c.setLineDash([4, 3]); c.strokeStyle = '#000'; c.stroke(); c.restore(); }
  if (drag?.stroke) { c.save(); c.beginPath(); c.lineCap = c.lineJoin = 'round'; c.lineWidth = 2 * drag.r * V.s; c.strokeStyle = drag.add ? 'rgba(40,170,60,.45)' : 'rgba(220,40,40,.45)'; const [x, y] = toScr(...drag.stroke[0]); c.moveTo(x, y); drag.stroke.forEach(p => c.lineTo(...toScr(...p))); c.stroke(); c.restore(); }
  if (drag?.sambox && Math.abs(drag.sambox[2] - drag.sambox[0]) * V.s > 8) { c.save(); const [a, b] = toScr(drag.sambox[0], drag.sambox[1]), [e, f] = toScr(drag.sambox[2], drag.sambox[3]); c.setLineDash([5, 3]); c.strokeStyle = '#5b3fd9'; c.lineWidth = 1.5; c.strokeRect(a, b, e - a, f - b); c.fillStyle = 'rgba(123,92,255,.12)'; c.fillRect(a, b, e - a, f - b); c.restore(); }
  if (S.sam?.points.length) { c.save(); S.sam.points.forEach((q, i) => { const [x, y] = toScr(...q); c.beginPath(); c.arc(x, y, 6, 0, 7); c.fillStyle = S.sam.labels[i] ? '#2fb84f' : '#e03a3a'; c.fill(); c.lineWidth = 2; c.strokeStyle = '#fff'; c.stroke(); c.fillStyle = '#fff'; c.font = 'bold 10px sans-serif'; c.fillText(S.sam.labels[i] ? '+' : '–', x - 3, y + 3.5); }); c.restore(); }
  if (drag?.marq) { c.save(); const [a, b] = toScr(drag.marq[0], drag.marq[1]), [e, f] = toScr(drag.marq[2], drag.marq[3]); c.setLineDash([3, 3]); c.strokeStyle = '#3399ff'; c.strokeRect(a, b, e - a, f - b); c.fillStyle = 'rgba(51,153,255,.12)'; c.fillRect(a, b, e - a, f - b); c.restore(); }
  if (drag?.rect) { c.save(); const [a, b] = toScr(drag.rect[0], drag.rect[1]), [e, f] = toScr(drag.rect[2], drag.rect[3]); c.setLineDash([4, 3]); c.strokeStyle = '#000'; c.strokeRect(a, b, e - a, f - b); c.fillStyle = drag.add ? 'rgba(40,170,60,.2)' : 'rgba(220,40,40,.2)'; c.fillRect(a, b, e - a, f - b); c.restore(); }
  if (drag?.box) { c.save(); const [a, b] = toScr(drag.box[0], drag.box[1]), [e, f] = toScr(drag.box[2], drag.box[3]); c.setLineDash([5, 3]); c.strokeStyle = '#000'; c.strokeRect(a, b, e - a, f - b); c.fillStyle = 'rgba(51,153,255,.12)'; c.fillRect(a, b, e - a, f - b); c.restore(); }
  if (mouse && S.tool === 'brush') { const [x, y] = toScr(...mouse); c.beginPath(); c.arc(x, y, Math.max(2, brushR() * V.s), 0, 7); c.strokeStyle = '#000'; c.lineWidth = 1; c.stroke(); c.strokeStyle = '#fff'; c.setLineDash([3, 3]); c.stroke(); }
  const ss = S.selSet.size === 1 ? sheets.find(s => s.id === S.selSheet) : null;
  let info = S.selSet.size > 1 ? ` · ${S.selSet.size} sheets selected` : '';
  if (ss) { const b = bbox(ss.poly), w = b[2] - b[0], hh = b[3] - b[1]; info = ` · sheet ≈ ${(w / S.info.ppm).toFixed(0)} × ${(hh / S.info.ppm).toFixed(0)} mm · ${Math.round(w)} × ${Math.round(hh)} px · ${(w * hh * 4 / 1048576).toFixed(1)} MB RGBA`; }
  hud.textContent = `${Math.round(V.s * V.dpr * 100)}%` + (mouse ? ` · ${Math.round(mouse[0])}, ${Math.round(mouse[1])} px · ${(mouse[0] / S.info.ppm).toFixed(1)}, ${(mouse[1] / S.info.ppm).toFixed(1)} mm` : '') + info;
}
let checkerPat = null;
function bgPaint(c) {
  if (S.bg === 'white') return '#fff';
  if (S.bg === 'grey') return '#8a8d91';
  if (S.bg === 'dark') return '#262a30';
  if (S.bg === 'checker') {
    if (!checkerPat) { const t = document.createElement('canvas'); t.width = t.height = 16; const k = t.getContext('2d');
      k.fillStyle = '#fbfbfb'; k.fillRect(0, 0, 16, 16); k.fillStyle = '#e6e6e6'; k.fillRect(0, 0, 8, 8); k.fillRect(8, 8, 8, 8); checkerPat = c.createPattern(t, 'repeat'); }
    return checkerPat;
  }
  const g = c.createLinearGradient(0, 0, 0, V.ch); g.addColorStop(0, '#eef4fb'); g.addColorStop(1, '#d6e4f3'); return g;
}
const brushR = () => S.brushMM * S.info.ppm / 2;

// ------------------------------------------------------------ geometria
// solo l'immagine, com'e': si torna con lo stesso tasto (Y)
function togglePlain(on) { S.plain = on ?? !S.plain; const cb = $('#plainview'); if (cb) cb.checked = S.plain; status(S.plain ? 'Image only (Y to show the parts again)' : ''); draw(); }
function inside(pt, poly) {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}
const area = p => Math.abs(p.reduce((a, q, i) => { const r = p[(i + 1) % p.length]; return a + q[0] * r[1] - r[0] * q[1]; }, 0) / 2);
function sheetAt(pt) {
  const hit = (S.st?.sheets || []).filter(s => inFocus(s) && inside(pt, s.poly));
  return hit.sort((a, b) => area(a.poly) - area(b.poly))[0];
}
function nearestVertex(s, sx, sy, r = 7) {
  let best = -1, bd = r * r;
  s.poly.forEach((q, k) => { const [x, y] = toScr(...q); const d = (x - sx) ** 2 + (y - sy) ** 2; if (d < bd) { bd = d; best = k; } });
  return best;
}
function nearestEdge(s, pt) {
  let best = -1, bd = Infinity, proj = null;
  for (let i = 0; i < s.poly.length; i++) {
    const a = s.poly[i], b = s.poly[(i + 1) % s.poly.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / L));
    const p = [a[0] + t * dx, a[1] + t * dy], d = (p[0] - pt[0]) ** 2 + (p[1] - pt[1]) ** 2;
    if (d < bd) { bd = d; best = i; proj = p; }
  }
  return { i: best, d: Math.sqrt(bd) * V.s, p: proj };
}
const bbox = p => p.reduce((b, q) => [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[0]), Math.max(b[3], q[1])], [Infinity, Infinity, -Infinity, -Infinity]);
const overlaps = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
const rnd = p => [Math.round(p[0]), Math.round(p[1])];
function newId() { return 's' + (Math.max(0, ...(S.st.sheets.map(s => +s.id.slice(1) || 0))) + 1); }

// ------------------------------------------------------------ mouse e tastiera
let drag = null, mouse = null, hoverV = -1, spaceDown = false;
function bindCanvas(stage) {
  cv.style.cursor = cursorFor(S.tool);
  cv.addEventListener('pointerdown', e => {
    cv.setPointerCapture(e.pointerId);
    const r = cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top, pt = toImg(sx, sy);
    const tool = spaceDown || e.button === 1 ? 'hand' : S.tool;
    if (tool === 'hand') { drag = { pan: [sx - V.ox, sy - V.oy] }; cv.style.cursor = 'grabbing'; return; }
    if (e.ctrlKey && e.button === 0) return;           // ⌃-clic: ci pensa il menu contestuale (solo)
    if (tool === 'select') {
      const s = sheetAt(pt), mod = e.shiftKey || e.metaKey;
      if (s) { if (mod) toggleSel(s.id); else if (!isSel(s.id)) S.selSheet = s.id; else S._primary = s.id; renderSide(); draw(); return; }
      // sul vuoto: riquadro di selezione (lo spostamento resta con Spazio, H o due dita)
      drag = { marq: [...pt, ...pt], add: mod };
      return;
    }
    if (tool === 'points') {
      let s = S.st.sheets.find(x => x.id === S.selSheet);
      let k = s ? nearestVertex(s, sx, sy) : -1;
      if (k < 0) { const t = sheetAt(pt); if (t && t !== s) { S.selSheet = t.id; renderSide(); draw(); return; } }
      if (s && k >= 0) {
        if (e.altKey) { if (s.poly.length > 3) commit(() => s.poly.splice(k, 1)); return; }
        pushHist(); drag = { vertex: k, sheet: s };
        return;
      }
      if (!s) drag = { pan: [sx - V.ox, sy - V.oy] };
      return;
    }
    if (tool === 'poly') { S.poly = S.poly || []; S.poly.push(rnd(pt)); draw(); return; }
    const mode = e.shiftKey && e.altKey ? 'int' : e.shiftKey ? 'add' : e.altKey ? (S.mode === 'sub' ? 'add' : 'sub') : S.mode;
    const add = mode === 'add' || mode === 'new';
    if (tool === 'lasso') { drag = { lasso: [rnd(pt)], add, mode }; return; }
    if (tool === 'rect') { drag = { rect: [...pt, ...pt], add, mode }; return; }
    if (tool === 'brush') { drag = { stroke: [rnd(pt)], r: brushR(), add, mode: mode === 'new' || mode === 'int' ? 'add' : mode }; draw(); return; }
    if (tool === 'wand') { wandAt(pt, mode); return; }
    if (tool === 'sam') { drag = { sambox: [...pt, ...pt], add, start: [sx, sy] }; return; }
    if (tool === 'box' || tool === 'text') { drag = { box: [...pt, ...pt], text: tool === 'text' }; return; }
  });
  cv.addEventListener('pointermove', e => {
    const r = cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top, pt = toImg(sx, sy);
    mouse = pt;
    if (drag?.pan) { V.ox = sx - drag.pan[0]; V.oy = sy - drag.pan[1]; viewChanged(); return; }
    if (drag?.vertex != null) { drag.sheet.poly[drag.vertex] = rnd(pt); draw(); return; }
    if (drag?.lasso) { const l = drag.lasso.at(-1); if (Math.hypot(pt[0] - l[0], pt[1] - l[1]) * V.s > 2) drag.lasso.push(rnd(pt)); draw(); return; }
    if (drag?.stroke) { const l = drag.stroke.at(-1); if (Math.hypot(pt[0] - l[0], pt[1] - l[1]) * V.s > 1.5) drag.stroke.push(rnd(pt)); draw(); return; }
    if (drag?.box) { drag.box[2] = pt[0]; drag.box[3] = pt[1]; draw(); return; }
    if (drag?.rect) { drag.rect[2] = pt[0]; drag.rect[3] = pt[1]; draw(); return; }
    if (drag?.marq) { drag.marq[2] = pt[0]; drag.marq[3] = pt[1]; draw(); return; }
    if (drag?.sambox) { drag.sambox[2] = pt[0]; drag.sambox[3] = pt[1]; draw(); return; }
    measure(pt, sx, sy);
    if (S.tool === 'points') { const s = S.st?.sheets.find(x => x.id === S.selSheet); const k = s ? nearestVertex(s, sx, sy) : -1; if (k !== hoverV) { hoverV = k; } cv.style.cursor = k >= 0 ? (e.altKey ? 'not-allowed' : 'move') : 'default'; }
    draw();
  });
  const up = e => {
    const d = drag; drag = null; cv.style.cursor = cursorFor(spaceDown ? 'hand' : S.tool);
    if (!d) return;
    if (d.vertex != null) { afterEdit(); return; }
    if (d.lasso && d.lasso.length > 2) applyRegion({ kind: 'poly', pts: d.lasso }, d.mode);
    if (d.stroke) applyRegion({ kind: 'stroke', pts: d.stroke, r: d.r }, d.mode);
    if (d.marq) {
      const b = [Math.min(d.marq[0], d.marq[2]), Math.min(d.marq[1], d.marq[3]), Math.max(d.marq[0], d.marq[2]), Math.max(d.marq[1], d.marq[3])];
      if ((b[2] - b[0]) * V.s < 4 && (b[3] - b[1]) * V.s < 4) { if (!d.add) S.selSheet = null; }
      else selectIds(S.st.sheets.filter(s => overlaps(bbox(s.poly), b)).map(s => s.id), d.add);
      renderSide();
    }
    if (d.sambox) {
      const b = [Math.min(d.sambox[0], d.sambox[2]), Math.min(d.sambox[1], d.sambox[3]), Math.max(d.sambox[0], d.sambox[2]), Math.max(d.sambox[1], d.sambox[3])].map(Math.round);
      if ((b[2] - b[0]) * V.s > 8 && (b[3] - b[1]) * V.s > 8) detect(b, 'sam3');
      else samClick([Math.round(d.sambox[0]), Math.round(d.sambox[1])], d.add);
    }
    if (d.rect) {
      const [a, b, c2, d2] = [Math.min(d.rect[0], d.rect[2]), Math.min(d.rect[1], d.rect[3]), Math.max(d.rect[0], d.rect[2]), Math.max(d.rect[1], d.rect[3])].map(Math.round);
      if ((c2 - a) * V.s > 3 && (d2 - b) * V.s > 3) applyRegion({ kind: 'poly', pts: [[a, b], [c2, b], [c2, d2], [a, d2]] }, d.mode);
    }
    if (d.box) {
      const b = [Math.min(d.box[0], d.box[2]), Math.min(d.box[1], d.box[3]), Math.max(d.box[0], d.box[2]), Math.max(d.box[1], d.box[3])].map(Math.round);
      if ((b[2] - b[0]) * V.s > 8 && (b[3] - b[1]) * V.s > 8) d.text ? ocrBox(b) : detect(b);
    }
    draw();
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('contextmenu', e => {
    e.preventDefault();
    const r = cv.getBoundingClientRect(), s = sheetAt(toImg(e.clientX - r.left, e.clientY - r.top));
    if (s) { soloSheet(s.id); renderSide(); draw(); }
  });
  cv.addEventListener('pointerleave', () => { mouse = null; draw(); $('#loupe').style.display = 'none'; });
  cv.addEventListener('dblclick', e => {
    const r = cv.getBoundingClientRect(), pt = toImg(e.clientX - r.left, e.clientY - r.top);
    if (S.tool === 'poly') { S.poly?.pop(); closePoly(); return; }
    if (S.tool === 'points') {
      const s = S.st.sheets.find(x => x.id === S.selSheet); if (!s) return;
      const ne = nearestEdge(s, pt); if (ne.d < 8) commit(() => s.poly.splice(ne.i + 1, 0, rnd(ne.p)));
      return;
    }
    if (S.tool === 'select') { const s = sheetAt(pt); if (s) openCutOf(s, e); }
  });
  cv.addEventListener('wheel', e => {
    e.preventDefault();
    const r = cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
    // pizzico (arriva come ctrl+rotella) o ⌘+rotella: zoom. Tutto il resto (due dita, anche veloci) sposta
    if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0025)), sx, sy);
    else { V.ox -= e.deltaX; V.oy -= e.deltaY; viewChanged(); }
  }, { passive: false });
}
// densitometro: i valori veri del pixel (scansione a piena risoluzione), come li vede il taglio
let measTimer = null, measAt = null, loupeImg = null;
function measure(pt, sx, sy) {
  measAt = { pt, sx, sy };
  loupePlace();
  if (measTimer) return;
  measTimer = setTimeout(async () => {
    measTimer = null;
    const m = measAt; if (!m || !S.rel) return;
    const [x, y] = m.pt.map(Math.floor), rel = S.rel;
    const reqs = [api.get('pixel', { rel, x, y, r: S.densR }).catch(() => null)];
    if (S.loupe) { const half = Math.round(180 / S.loupeZoom / 2); reqs.push(fetch(`/api/tile?${qs({ rel, x: x - half, y: y - half, w: 2 * half + 1, h: 2 * half + 1, out: (2 * half + 1) * S.loupeZoom })}`).then(async r => r.ok ? { bmp: await createImageBitmap(await r.blob()), box: r.headers.get('X-Box').split(',').map(Number), x, y } : null)); }
    const [px, lo] = await Promise.all(reqs);
    if (rel !== S.rel) return;
    if (lo) { loupeImg = lo; loupeDraw(); }
    const el = $('#dens'); if (!el || !px || px.x == null) return;
    const lid = px.is_bg ? '<b style="color:#8a5a00">background</b>' : '<b style="color:#1e6b2c">foreground</b>';
    el.classList.toggle('collapsed', S.densShut);
    el.innerHTML = `<div class="dh" title="${S.densShut ? 'Expand' : 'Collapse'}"><b>Densitometer</b><span>${S.densShut ? `${px.rgb.map(v => v.toFixed(0)).join(' · ')} · ${px.is_bg ? 'background' : 'foreground'}` : (S.densR ? (2 * S.densR + 1) + '×' + (2 * S.densR + 1) + ' px avg' : '1 px')}</span><i class="dtog">${S.densShut ? '▾' : '▴'}</i></div>`
      + `<div class="dc">`
      + `<div><span>RGB</span>${px.rgb.map(v => v.toFixed(0)).join(' · ')} <small class="u">of 255</small></div>`
      + `<div><span>L*a*b*</span>${px.lab.join(' · ')} <small class="u">L* 0–100, a* b* ±</small></div>`
      + `<div><span>vs bg</span>${px.bg_dist} <small class="u">Lab</small> <small>(background if &lt; ${px.bg_tol})</small> ${lid}</div>`
      + (px.alpha != null ? `<div><span>alpha</span>${px.alpha} <small class="u">of 255</small></div>` : '')
      + `<div class="sw"><i style="background:rgb(${px.rgb.join(',')})"></i><i style="background:${labCss(px.bg_lab)}"></i><small>pixel · background</small></div>`
      + `</div>`;
    el.style.display = 'block';
  }, 70);
}
function labCss(l) { return `lab(${l[0]}% ${l[1]} ${l[2]})`; }
function loupePlace() {
  const lo = $('#loupe'); if (!lo) return;
  if (!S.loupe || !measAt) { lo.style.display = 'none'; return; }
  lo.style.display = 'block';
  const W = cv.clientWidth, x = measAt.sx + 24 + 180 > W ? measAt.sx - 24 - 180 : measAt.sx + 24, y = Math.max(4, measAt.sy - 90);
  lo.style.left = x + 'px'; lo.style.top = y + 'px';
}
function loupeDraw() {
  const lo = $('#loupe'); if (!lo) return;
  loupePlace(); if (!S.loupe || !loupeImg) return;
  const c = lo.getContext('2d'), z = S.loupeZoom * 2, half = Math.round(180 / S.loupeZoom / 2);
  c.imageSmoothingEnabled = false; c.fillStyle = '#888'; c.fillRect(0, 0, 360, 360);
  const { bmp, box, x, y } = loupeImg;
  c.drawImage(bmp, (box[0] - (x - half)) * z, (box[1] - (y - half)) * z, (box[2] - box[0]) * z, (box[3] - box[1]) * z);
  // il pixel misurato al centro
  c.strokeStyle = '#000'; c.lineWidth = 2; c.strokeRect(half * z - 1, half * z - 1, z + 2, z + 2);
  c.strokeStyle = '#fff'; c.lineWidth = 1; c.strokeRect(half * z - 3, half * z - 3, z + 6, z + 6);
  c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(0, 336, 360, 24); c.fillStyle = '#fff'; c.font = '12px "Segoe UI", Tahoma'; c.fillText(`${S.loupeZoom}:1 · real pixels · x ${x} px, y ${y} px · ${(x / S.info.ppm).toFixed(1)}, ${(y / S.info.ppm).toFixed(1)} mm`, 8, 352);
}
function newOpsSheet(op, outline, engine) {
  // un foglio nuovo fatto solo di questa selezione (es. il solo inchiostro: la carta resta trasparente)
  return { id: newId(), src: null, base: 'ops', engine, poly0: null, poly: outline, ops: [Object.assign({}, op, { op: 'add' })], on: true, label: '', holes: [] };
}
// un taglio e' una parte della sua scansione: per ritoccarlo si apre la scansione inquadrata su quella parte,
// sola (le altre nascoste e intoccabili); "Done" rifa' solo il suo taglio e torna al taglio
const cutOfPart = () => S.where?.role === 'cutout' && S.where.original && S.where.part_id && !(S.st?.sheets || []).length;
async function editPart(tool) {
  const w = S.where, back = S.rel;
  S.focus = { src: w.original, part: w.part_id, back, name: w.part };
  await openScan(w.original);
  const sh = S.st?.sheets.find(x => x.id === w.part_id);
  if (!sh) { S.focus = null; return status('Its part is no longer on the scan'); }
  selectIds([sh.id]); if (tool) setTool(tool);
  requestAnimationFrame(() => { resize(); fitPart(sh); draw(); });
  status(`Editing ${w.part} for its cut: only this part changes. Done when finished.`);
}
async function focusDone() {
  const f = S.focus; if (!f) return;
  await flushSave();
  status('Cutting this part…', true);
  const r = await api.post('recut_part', { rel: f.src, id: f.part }).catch(e => ({ error: e.message }));
  S.focus = null;
  if (r.error) return status(r.error);
  // il giro nella scansione non resta nella cronologia: Indietro torna dove si era prima del taglio
  const to = r.rel || f.back, t = TABS.list[TABS.i]; if (t) t.loc = 'scan:' + to;
  if (S.navBack.at(-1) === 'scan:' + f.back) S.navBack.pop();
  S._navigating = true; S._here = null;
  try { await openScan(to); } finally { S._navigating = false; }
  status('Cut redone from its part');
}
const inFocus = s => !S.focus || S.focus.src !== S.rel || s.id === S.focus.part;
function applyRegion(op, mode) {
  const fs = S.focus?.src === S.rel && S.st.sheets.find(x => x.id === S.focus.part);
  if (fs) return commit(() => fs.ops.push({ op: mode === 'new' ? 'add' : mode, ...op }));
  const ob = bbox(op.pts).map((v, i) => v + (i < 2 ? -1 : 1) * (op.r || 0));
  const sheets = S.st.sheets;
  if (mode === 'new') {
    const outline = op.kind === 'poly' ? op.pts : [[ob[0], ob[1]], [ob[2], ob[1]], [ob[2], ob[3]], [ob[0], ob[3]]];
    return commit(() => { const s = op.kind === 'poly' ? { id: newId(), src: null, engine: 'manual', poly0: null, poly: op.pts, ops: [], on: true, label: '', holes: [] } : newOpsSheet(op, outline, 'brush'); sheets.push(s); S.selSheet = s.id; });
  }
  let targets = S.selSet.size ? sheets.filter(s => isSel(s.id) && (S.selSet.size === 1 || overlaps(bbox(s.poly), ob))) : sheets.filter(s => overlaps(bbox(s.poly), ob));
  if (mode === 'add' && !targets.length) {
    if (op.kind === 'poly') { commit(() => { const s = { id: newId(), src: null, engine: 'manual', poly0: null, poly: op.pts, ops: [], on: true, label: '', holes: [] }; sheets.push(s); S.selSheet = s.id; }); }
    else status('Brush: select a sheet first (or draw a new one with the lasso or polygon)');
    return;
  }
  if (!targets.length) return status(mode === 'int' ? 'Select the sheet to intersect with first' : 'Nothing there to cut away');
  if (mode === 'add' && targets.length > 1) targets = targets.slice(0, 1);
  commit(() => targets.forEach(s => s.ops.push({ op: mode, ...op })));
}
async function wandAt(pt, mode) {
  if (pt[0] < 0 || pt[1] < 0 || pt[0] >= S.info.w || pt[1] >= S.info.h) return;
  status('Magic wand…', true);
  let op;
  try { op = await api.post('wand', { rel: S.rel, x: Math.round(pt[0]), y: Math.round(pt[1]), tol: S.wandTol, contig: S.wandContig }); }
  catch (e) { return status('Wand: ' + e.message); }
  status(`Wand: ${(op.area / S.info.ppm / S.info.ppm / 100).toFixed(1)} cm² selected, tolerance ${op.tol}${op.contig ? '' : ', not contiguous'}`);
  const fs = S.focus?.src === S.rel && S.st.sheets.find(x => x.id === S.focus.part);
  if (fs) { op.op = mode === 'new' ? 'add' : mode; return commit(() => fs.ops.push(op)); }
  const sheets = S.st.sheets;
  const outline = op.outline.reduce((a, p) => area(p) > area(a) ? p : a, op.outline[0]);
  if (mode === 'new') return commit(() => { const s = newOpsSheet(op, op.contig ? outline : [[op.pts[0][0], op.pts[0][1]], [op.pts[1][0], op.pts[0][1]], [op.pts[1][0], op.pts[1][1]], [op.pts[0][0], op.pts[1][1]]], 'wand'); sheets.push(s); S.selSheet = s.id; });
  op.op = mode;
  const wb = [op.pts[0][0], op.pts[0][1], op.pts[1][0], op.pts[1][1]];
  let targets = S.selSet.size ? sheets.filter(s => isSel(s.id) && (S.selSet.size === 1 || overlaps(bbox(s.poly), wb))) : sheets.filter(s => inside(op.seed, s.poly));
  if (!targets.length && mode !== 'add') targets = sheets.filter(s => overlaps(bbox(s.poly), wb));
  if (!targets.length) {
    if (mode !== 'add') return status(mode === 'int' ? 'Select the sheet to intersect with first' : 'Nothing there to cut away');
    // un foglio nuovo fatto solo dalla bacchetta (es. un disegno cliccato sul coperchio)
    return commit(() => { const s = newOpsSheet(op, outline, 'wand'); sheets.push(s); S.selSheet = s.id; });
  }
  commit(() => targets.slice(0, mode === 'add' ? 1 : targets.length).forEach(s => s.ops.push(op)));
}
async function samClick(pt, add) {
  const eng = S.engines.find(e => e.id === 'sam3');
  if (!eng?.available) return status('SAM 3 is not installed: see Add-ons');
  // i clic si sommano finche' non si preme Invio (o si cambia strumento): stesso oggetto
  if (!S.sam) S.sam = { points: [], labels: [], sheet: null };
  S.sam.points.push(pt); S.sam.labels.push(add ? 1 : 0); draw();
  const prm = Object.assign(samParams(), { points: S.sam.points, labels: S.sam.labels });
  if (!prm.prompt) prm.prompt = (S.engines.find(e => e.id === 'sam3').params.find(p => p.id === 'prompt') || {}).default;
  const rel = S.rel;
  busy(true, 'SAM 3: “' + prm.prompt + '”' + (S.samLoaded ? '' : ' (loading the model, ~10 s)'));
  try {
    await flushSave();
    const before = new Set(S.st.sheets.map(s => s.id));
    const prev = S.sam.sheet;
    const r = await api.post('detect', { rel, engine: 'sam3', params: prm, replace: false });
    S.samLoaded = true;
    if (S.rel !== rel) {
      // un clic in piu' sullo stesso oggetto: quello di prima se ne va anche se si guarda altrove
      if (prev) await saveElsewhere(rel, st => { st.sheets = st.sheets.filter(x => x.id !== prev); });
      busy(false, null, rel); return status(`${baseName(rel)}: SAM 3 done`);
    }
    pushHist();
    const fresh = r.state.sheets.filter(s => !before.has(s.id));
    r.state.sheets = r.state.sheets.filter(s => s.id !== prev);
    setState(r.state);
    S.sam.sheet = fresh[0]?.id || null;
    if (S.sam.sheet) S.selSheet = S.sam.sheet;
    status(fresh.length ? `SAM 3: object selected (${S.sam.points.length} click${S.sam.points.length > 1 ? 's' : ''}). Enter = done.` : `SAM 3 found no “${prm.prompt}” under the click. Try another prompt in the Engine panel.`);
    scheduleSave();
  } catch (e) { busy(false, null, rel); if (S.rel !== rel) return status(`${baseName(rel)}: SAM 3 failed`); alertDialog('SAM 3 failed', e.message); }
  busy(false, null, rel); if (S.rel !== rel) return; renderSide(); draw();
}
const ocrName = () => { const e = S.settings?.ocr_engine || 'vision'; return e === 'vision' ? 'Apple Vision' : e === 'mlx:unlimited-ocr' ? 'Unlimited-OCR' : e.replace(/^(ollama|mlx):/, ''); };
async function ocrBox(box) {
  const rel = S.rel;
  busy(true, `Reading text (${ocrName()})…`);
  let r = null;
  try { r = await api.post('ocr_box', { rel, box }); } catch (e) { busy(false, null, rel); return alertDialog('Read text', e.message); }
  busy(false, null, rel); if (S.rel !== rel) return;
  if (cutOfPart()) {
    // un taglio e' la sua parte: il riquadro e' un'area della parte, sulla scansione (lo stesso riquadro: una lettura in piu')
    const iou0 = (a, b) => { const w = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])), hh = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1])), i = w * hh;
      return i / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i); };
    const same = (S.libTexts || []).find(t => t.box && isLibArea(t) && iou0(t.box, box) >= .8);
    if (same) { await rereadLibText(same); toggleTextPane(true); renderMirror(); draw(); return; }
    const a = await api.post('library/cut_area', { rel, box: box.map(Math.round), text: r.text || '', reader: ocrName() }).catch(e => ({ error: e.message }));
    if (a.error) return alertDialog('Read text', a.error);
    await refreshLibTexts();
    status(r.text ? `Area added to ${S.where?.part || 'the part'}: on its scan, its cut and the transcriptions` : `Area added to ${S.where?.part || 'the part'} (no text found)`);
    toggleTextPane(true); renderMirror(); draw(); return;
  }
  const under = (S.st?.sheets || []).filter(s => s.poly && !isInverted(s)).map(s => [s, boxCover(box, s.poly)]).filter(x => x[1] >= .5).sort((a, b) => b[1] - a[1])[0]?.[0];
  // lo stesso riquadro di un'area che c'e' gia': una lettura in piu' di quell'area (Versions), non un'area doppia
  const iou = (a, b) => { const w = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])), hh = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1])), i = w * hh;
    return i / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i); };
  const same = [...(S.st?.sheets || []).flatMap(s => s.areas || []), ...(S.st?.loose || [])].find(a => iou(a.box, box) >= .8);
  if (same) {
    commit(() => { same.text = r.text || ''; same.reader = ocrName(); same.reread = true; });
    status(`Read again with ${ocrName()}: the reading before is kept (Versions)`);
    toggleTextPane(true); renderMirror(); draw(); return;
  }
  if (under) {
    // area secondaria: dentro il foglio (area principale), con il suo testo
    commit(() => { (under.areas ||= []).push({ id: 'a' + (Math.max(0, ...under.areas.map(a => +a.id.slice(1) || 0)) + 1), box: box.map(Math.round), text: r.text || '', reader: ocrName() }); });
    status(r.text ? `Secondary area added to sheet ${sheetLetter(under)}` : `Secondary area added to sheet ${sheetLetter(under)} (no text found)`);
  } else {
    commit(() => { (S.st.loose ||= []).push({ id: looseNext(), box: box.map(Math.round), text: r.text || '', reader: ocrName() }); });
    if (!r.text) status('No text found in the box');
  }
  toggleTextPane(true); renderMirror(); draw();
}
const sheetLetter = sh => { const on = (S.st?.sheets || []).filter(x => x.on !== false); return on.length > 1 ? 'abcdefghijklmnopqrstuvwxyz'[on.indexOf(sh)] || '' : (sh.label || 'sheet'); };
// dalla parte al suo taglio: il file gia' tagliato, in una scheda nuova (⌥: solo l'anteprima)
function cutRelOf(sh) {
  const name = (S.names?.[sh.id] || '').split('/').pop();
  return name && (S.where?.cuts || []).find(c => c.name === name && c.rel)?.rel || null;
}
function openCutOf(sh, e) {
  if (e?.altKey) return cutoutDialog(sh);
  const rel = cutRelOf(sh);
  if (rel) return newTab('scan:' + rel, { shiftKey: true });
  status(sh.on === false ? 'This part is not in the cut.' : 'Not cut yet: press Cut (⌘S). Showing the preview.');
  cutoutDialog(sh);
}
function soloSheet(id) {
  const sh = S.st.sheets, me = sh.find(x => x.id === id); if (!me) return;
  const alreadySolo = me.on !== false && sh.every(x => x === me || x.on === false);
  commit(() => sh.forEach(x => { x.on = alreadySolo ? true : x === me; }));
  S.selSheet = id;
  status(alreadySolo ? 'All sheets on again' : 'Only this part is in the cut (⌃-click it again to put all back)');
}
async function ocrSheets(list) {
  await flushSave();
  const rel = S.rel;
  busy(true, `Reading text: 0 of ${list.length} sheet(s)`, rel, 0);
  try {
    const j = await api.post('jobs', { kind: 'ocr_sheets', rel, ids: list.map(x => x.id) });
    let x = j;
    while (['queued', 'running'].includes(x.status)) {
      await new Promise(res => setTimeout(res, 500)); x = await api.get('job', { id: j.id });
      busy(true, `Reading text (${ocrName()}): ${x.done} of ${list.length} sheet(s)${x.current ? ' · ' + x.current : ''}`, rel, x.done / list.length);
    }
    if (x.status !== 'done') throw new Error((x.log.find(l => l.startsWith('ERROR')) || 'failed').replace(/^ERROR \w+: /, ''));
    const r = x.result || {};
    if (S.rel !== rel) {
      await saveElsewhere(rel, st => st.sheets.forEach(x => { if (r[x.id] !== undefined) x.ocr = r[x.id]; }));
      busy(false, null, rel); return status(`${baseName(rel)}: text read`);
    }
    commit(() => list.forEach(x => { if (r[x.id] !== undefined) x.ocr = r[x.id]; }));
    const n = Object.values(r).filter(Boolean).length;
    status(n ? `Text found on ${n} sheet(s): it goes into its cut` : 'No text found');
  toggleTextPane(true); renderMirror();
  } catch (e) { busy(false, null, rel); if (S.rel !== rel) return; alertDialog('Text (OCR)', e.message); }
  busy(false, null, rel); if (S.rel !== rel) return; renderSide();
}
function deleteSelected() {
  const ids = new Set(S.selSet); if (!ids.size) return;
  commit(() => { S.st.sheets = S.st.sheets.filter(x => !ids.has(x.id)); S.selSheet = null; });
  status(`${ids.size} sheet${ids.size > 1 ? 's' : ''} deleted (⌘Z brings ${ids.size > 1 ? 'them' : 'it'} back)`);
}
function hull(pts) {
  // inviluppo convesso (solo per disegnare e cliccare il foglio unito; i pixel restano quelli dei pezzi)
  const p = pts.map(q => [q[0], q[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo.at(-2), lo.at(-1), q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.slice().reverse()) { while (up.length >= 2 && cross(up.at(-2), up.at(-1), q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
function mergeSelected() {
  const many = selSheets(); if (many.length < 2) return;
  const parts = JSON.parse(JSON.stringify(many));
  const all = parts.flatMap(x => x.poly.concat(...x.ops.map(o => o.pts || [])));
  const b = bbox(all);
  commit(() => {
    const first = S.st.sheets.indexOf(many[0]);
    const m = { id: newId(), src: null, base: 'ops', engine: 'merged', poly0: null, poly: hull(all), on: true, label: many[0].label || '',
      holes: parts.flatMap(x => x.holes || []), ops: [{ op: 'add', kind: 'sheets', sheets: parts, pts: [[b[0], b[1]], [b[2], b[3]]] }] };
    S.st.sheets = S.st.sheets.filter(x => !many.includes(x));
    S.st.sheets.splice(Math.min(first, S.st.sheets.length), 0, m);
    S.selSheet = m.id;
  });
  status(`${many.length} sheets merged into one`);
}
// Inverti, come Seleziona > Inverti di Affinity o GIMP: la selezione diventa tutto il resto della
// scansione. Di nuovo: se dopo non si e' toccato niente torna esattamente com'era, altrimenti
// inverte la selezione ritoccata. Piu' fogli scelti: prima si uniscono.
const isInverted = s => (s.ops || []).filter(o => o.op === 'inv').length % 2 === 1;
function invertSelected() {
  let many = selSheets().length ? selSheets() : (S.st?.sheets || []).filter(s => s.id === S.selSheet);
  if (!many.length || !S.info) return status('Select a sheet to invert');
  if (many.length > 1) { mergeSelected(); many = (S.st.sheets || []).filter(s => s.id === S.selSheet); }
  const sh = many[0];
  commit(() => {
    if (sh.ops.at(-1)?.op === 'inv') sh.ops.pop();
    else sh.ops.push({ op: 'inv', kind: 'inv', pts: [[0, 0], [S.info.w, S.info.h]] });
  });
  V.mtile = null; requestTile();
  status(isInverted(sh) ? 'Selection inverted: everything except that sheet (⇧⌘I again goes back)' : 'Selection back to the sheet');
}
// tutta la scansione come una parte (carta gia' del formato giusto, o si vuole il foglio intero): un contorno
// a mano sui quattro angoli; il taglio e' l'immagine intera, nessun pixel tolto
function wholeSheet() {
  if (!S.st || !S.info) return;
  const w = S.info.w, hh = S.info.h, poly = [[0, 0], [w, 0], [w, hh], [0, hh]];
  const have = S.st.sheets.find(s => !s.src && !s.ops?.length && JSON.stringify(s.poly) === JSON.stringify(poly));
  if (have) { S.selSheet = have.id; draw(); renderSide(); return status('The whole scan is already a part'); }
  commit(() => { const s = { id: newId(), src: null, engine: 'manual', poly0: null, poly, ops: [], on: true, label: '', holes: [] }; S.st.sheets.push(s); S.selSheet = s.id; });
  status('The whole scan is now a part: Cut (⌘S) writes it as one cut, no pixel removed');
}
function closePoly() {
  const p = S.poly; S.poly = null;
  if (p && p.length >= 3) commit(() => { const s = { id: newId(), src: null, engine: 'manual', poly0: null, poly: p, ops: [], on: true, label: '', holes: [] }; S.st.sheets.push(s); S.selSheet = s.id; });
  draw();
}
document.addEventListener('keydown', e => {
  if (e.metaKey && !e.shiftKey && e.key.toLowerCase() === 't') { e.preventDefault(); return newTab(); }
  if (e.metaKey && !e.shiftKey && e.key.toLowerCase() === 'w') { e.preventDefault(); return closeTab(TABS.i); }
  if (e.ctrlKey && e.key === 'Tab') { e.preventDefault(); const n = TABS.list.length; return switchTab((TABS.i + (e.shiftKey ? n - 1 : 1)) % n); }
  // Spazio scandisce da qualunque pagina quando la modalita' e' accesa (nell'editor non trascina piu': c'e' la mano)
  if (e.key === ' ' && (SC.spaceMode || SC.timed) && !e.target.closest?.('input[type=text], input[type=number], textarea, select, [contenteditable]')) {
    e.preventDefault(); if (!e.repeat) scanNextPage(); return;
  }
  if (e.key === 'Escape' && SC.timed) return stopTimed();
  if (e.target.closest?.('input, textarea, select')) return;
  const k = e.key, mod = e.metaKey || e.ctrlKey;
  if (mod && k === ',') { e.preventDefault(); return settingsDialog(); }
  if (mod && !e.shiftKey && k.toLowerCase() === 'j') { e.preventDefault(); return nextToCut(); }
  if (mod && ['gallery', 'library'].includes(S.view) && (k === '+' || k === '=' || k === '-')) { e.preventDefault(); return thumbZoom(k === '-' ? -1 : 1); }
  if ((mod && k === '[') || (e.altKey && k === 'ArrowLeft')) { e.preventDefault(); return navBack(); }
  if ((mod && k === ']') || (e.altKey && k === 'ArrowRight')) { e.preventDefault(); return navFwd(); }
  if (S.view === 'library' && LIB.mode === 'cutouts' && mod && k === 'a') { e.preventDefault(); (LIB.cuts || []).forEach(c => LIB.picks.add(c.uuid)); $$('#libgrid .thumb').forEach(el => el.classList.add('sel')); return libReadLabel(); }
  if (S.view === 'library' && LIB.mode === 'objects' && mod && k === 'a') { e.preventDefault(); (LIB.items || []).forEach(c => LIB.picks.add(c.uuid)); $$('#libgrid .thumb').forEach(el => el.classList.add('sel')); LIB.sel = null; LIB.detail = null; return renderSide(); }
  if (S.view === 'library' && !mod) { if (k === 'ArrowRight') return step(1, e.altKey); if (k === 'ArrowLeft') return step(-1, e.altKey); }
  if (S.view === 'gallery') {
    if (mod && k === 'a') { e.preventDefault(); selectAll(); gallerySel(); renderSide(); renderCmdbar(); }
    if (k === 'Enter' && S.selDir) { const d = S.selDir; S.selDir = null; return openDir(d); }
    if (k === 'Enter' && S.sel.size) openScan([...S.sel][0]);
    if (k === 'ArrowRight') step(1); if (k === 'ArrowLeft') step(-1);
    return;
  }
  if (S.view === 'scanners' && (k === 'Delete' || k === 'Backspace') && SC.sel >= 0) { SC.areas.splice(SC.sel, 1); SC.sel = -1; drawBed(); renderScanSide(); return; }
  if (S.view !== 'editor') return;
  if (k === ' ') { if (!spaceDown) { spaceDown = true; cv.style.cursor = 'grab'; } e.preventDefault(); return; }
  if (mod && k.toLowerCase() === 'z') { e.preventDefault(); return e.shiftKey ? redo() : undo(); }
  if (mod && e.altKey && (e.code === 'Digit1' || e.code === 'Digit2')) { e.preventDefault(); return togglePane(e.code === 'Digit1' ? 'navhide' : 'sidehide'); }
  if (mod && k === 's') { e.preventDefault(); return doExport(); }
  if (mod && k === '0') { e.preventDefault(); return fit(); }
  if (mod && k === '1') { e.preventDefault(); return actual(); }
  if (mod && k === 'a') { e.preventDefault(); selectIds(S.st.sheets.map(s => s.id)); renderSide(); return draw(); }
  if (mod && e.shiftKey && k.toLowerCase() === 'i') { e.preventDefault(); return invertSelected(); }
  if (mod) return;
  const tools = { v: 'select', h: 'hand', a: 'points', p: 'poly', m: 'rect', l: 'lasso', k: 'lasso', w: 'wand', b: 'brush', e: 'brush', r: 'box', s: 'sam', t: 'text' };
  if (k === 'g') { S.loupe = !S.loupe; store('loupe', S.loupe ? '1' : '0'); return loupeDraw(); }
  const kl = k.toLowerCase();
  if (kl === 'x') return setMode(S.mode === 'add' ? 'sub' : 'add');
  if (tools[kl]) { if ('lb'.includes(kl)) setMode('add'); if ('ke'.includes(kl)) setMode('sub'); return setTool(tools[kl]); }
  if (k === 'Escape') { if (S.sam) { S.sam = null; draw(); } else if (S.poly) { S.poly = null; draw(); } else if (openMenu) closeMenu(); else if ($('.dlg-back')) $('.dlg-back').remove(); else if (S.selSheet) { S.selSheet = null; renderSide(); draw(); } else go('gallery'); return; }
  if (k === 'Enter' && S.poly) return closePoly();
  if (k === 'Enter' && S.sam) { S.sam = null; status('SAM 3: next click starts a new object'); return draw(); }
  if (k === '+' || k === '=') return zoomBy(1.4);
  if (k === '-') return zoomBy(1 / 1.4);
  if (k === '[' || k === ']') { S.brushMM = Math.max(0.2, Math.min(10, S.brushMM * (k === ']' ? 1.25 : 0.8))); renderOptions(); return draw(); }
  if (k === 'c') return toggleCompare();
  if (k === 'y') return togglePlain();
  if (k === 'o') { S.showCut = !S.showCut; const cb = $('#cutview'); if (cb) cb.checked = S.showCut; requestTile(); return draw(); }
  if (k === 'Tab') { e.preventDefault(); const sh = S.st.sheets; if (!sh.length) return; const i = sh.findIndex(s => s.id === S.selSheet); S.selSheet = sh[(i + (e.shiftKey ? -1 : 1) + sh.length) % sh.length].id; renderSide(); return draw(); }
  if ((k === 'Delete' || k === 'Backspace') && S.selSet.size) return deleteSelected();
  if (k === 'ArrowRight') return step(1);
  if (k === 'ArrowLeft') return step(-1);
});
document.addEventListener('mouseup', e => { if (e.button === 3) navBack(); if (e.button === 4) navFwd(); });
document.addEventListener('keyup', e => { if (e.key === ' ') { spaceDown = false; cv && (cv.style.cursor = cursorFor(S.tool)); } });

// ------------------------------------------------------------ storia e salvataggio
function pushHist() { S.hist.push(JSON.stringify(S.st.sheets)); if (S.hist.length > 80) S.hist.shift(); S.fut = []; }
// un'area di testo appartiene alla parte che ne copre la maggior parte (almeno meta' del riquadro): e' un altro testo
// trovato su quel taglio. Fuori da ogni parte e' sciolta. Quando le parti cambiano (disegnate, trovate, tolte, spostate)
// le aree seguono; "from" dice alla libreria da dove viene, cosi' l'area resta la stessa (letture e versioni comprese).
function boxCover(box, poly) {
  let n = 0;
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++)
    if (inside([box[0] + (i + .5) / 8 * (box[2] - box[0]), box[1] + (j + .5) / 8 * (box[3] - box[1])], poly)) n++;
  return n / 64;
}
function rehomeAreas(st) {
  const parts = (st.sheets || []).filter(s => s.poly && !isInverted(s));
  const owner = box => { let best = null, bc = .5; for (const s of parts) { const c = boxCover(box, s.poly); if (c >= bc) { best = s; bc = c; } } return best; };
  const nextArea = s => 'a' + (Math.max(0, ...(s.areas || []).map(a => +String(a.id).slice(1) || 0)) + 1);
  const keep = [];
  for (const a of st.loose || []) {
    const s = owner(a.box);
    if (s) (s.areas ||= []).push({ ...a, id: nextArea(s), from: a.from || 'loose:' + a.id });
    else keep.push(a);
  }
  for (const s of st.sheets || []) {
    if (!s.areas?.length) continue;
    const stay = [];
    for (const a of s.areas) {
      if (!s.poly || isInverted(s) || boxCover(a.box, s.poly) >= .5) { stay.push(a); continue; }
      const o = owner(a.box), from = a.from || `area:${s.id}/${a.id}`;
      if (o && o !== s) (o.areas ||= []).push({ ...a, id: nextArea(o), from });
      else keep.push({ ...a, id: 'l' + (Math.max(0, ...[...(st.loose || []), ...keep].map(x => +String(x.id).slice(1) || 0)) + 1), from });
    }
    s.areas = stay;
  }
  st.loose = keep;
}
function commit(fn) { pushHist(); fn(); afterEdit(); }
function afterEdit() { updateNavbar(); S.st.sheets.forEach((x, i) => { if (!x.color) x.color = COLORS[i % COLORS.length]; }); rehomeAreas(S.st); S.st.exported = false; scheduleSave(); renderSide(); renderTextPane(); renderMirror(); draw(); }
function undo() { if (!S.hist.length || S.view !== 'editor') return; S.fut.push(JSON.stringify(S.st.sheets)); S.st.sheets = JSON.parse(S.hist.pop()); afterEdit(); }
function redo() { if (!S.fut.length || S.view !== 'editor') return; S.hist.push(JSON.stringify(S.st.sheets)); S.st.sheets = JSON.parse(S.fut.pop()); afterEdit(); }
let saveTimer = null, saving = Promise.resolve();
function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(save, 500); }
function save() {
  saveTimer = null;
  const st = S.st, rel = S.rel;
  saving = saving.then(async () => {
    try {
      // "from" e "reread" servono una volta sola, al salvataggio che li porta: dopo, la libreria conosce l'area col nome nuovo
      const marks = [...(st.sheets || []).flatMap(x => x.areas || []), ...(st.loose || [])].filter(a => a.from || a.reread).map(a => [a, a.from, a.reread]);
      const r = await api.post('state', { state: st });
      marks.forEach(([a, f, rr]) => { if (a.from === f) delete a.from; if (a.reread === rr) delete a.reread; });
      if (S.st === st) { st.version = r.version; }
      const fresh = await api.get('state', { rel }); if (S.rel === rel) { S.names = fresh.names || {}; renderSide(); }
      requestTile();
    } catch (e) {
      if (e.status === 409 && S.rel === rel) { status('Changed elsewhere (Claude or a job): reloaded'); setState(await api.get('state', { rel })); renderSide(); draw(); }
      else status('Could not save: ' + e.message);
    }
  });
  return saving;
}
async function flushSave() { if (saveTimer) { clearTimeout(saveTimer); save(); } await saving; }

// ------------------------------------------------------------ azioni
// lavori lunghi (Detect, SAM, testo, export) per scansione: con le schede si puo' cambiare scheda
// mentre girano; il cerchietto resta sulla scheda della loro scansione
const BUSY = {};
function busy(on, msg, rel = S.rel, frac = null) {
  if (rel) { if (on) BUSY[rel] = msg || BUSY[rel] || 'Working…'; else delete BUSY[rel]; renderTabs(); }
  if (rel !== S.rel) return;
  busyEl?.classList.toggle('on', on); const m = $('#busymsg'); if (m && msg) m.textContent = msg;
  if (on) setTimeout(pollJobs, 150);
  // con una frazione la barra dice quanto manca davvero; senza, scorre (durata sconosciuta)
  const bar = busyEl?.querySelector('.progress');
  if (bar) { bar.classList.toggle('marquee', frac == null); bar.firstChild.style.width = frac == null ? '' : Math.round(frac * 100) + '%'; }
}
// il risultato e' arrivato ma si guarda un'altra scansione: si cambia il suo stato sul server
async function saveElsewhere(rel, fn) {
  const st = await api.get('state', { rel }); delete st.names; fn(st);
  await api.post('state', { state: st });
}
const baseName = rel => rel.split('/').pop();
async function detect(box, engine, add) {
  if (!S.rel) return;
  await flushSave();
  engine = engine || S.engine;
  const eng = S.engines.find(e => e.id === engine);
  if (!eng?.available) return status(`${eng?.name || engine} is not available`);
  const many = Array.isArray(box) || !!add;
  let addOnly = !!add;
  if (!many && S.st.sheets.some(s => s.src)) {
    const edited = S.st.sheets.filter(s => s.src && sheetEdited(s)).length;
    const choice = await choose('Detect', 'Keep the sheets you have?',
      `This scan already has ${S.st.sheets.length} sheet(s)${edited ? `, ${edited} with your edits` : ''}. Sheets you made by hand are always kept; detected ones can be kept too, or replaced (they stay in “Earlier” either way).`,
      [['keep', 'Keep them, add the new ones', true], ['replace', 'Replace them'], [null, 'Cancel']]);
    if (!choice) return;
    addOnly = choice === 'keep';
  }
  const rel = S.rel;
  busy(true, `${eng.name}${many ? ' (inside the box)' : ''}…` + (engine === 'sam3' && !S.samLoaded ? ' loading the model the first time (~10 s)' : ''));
  try {
    pushHist();
    const r = await api.post('detect', { rel, engine, params: engine === 'sam3' ? samParams() : engine === S.engine ? engParams() : {}, box: Array.isArray(box) ? box : null, replace: !many && !addOnly });
    if (engine === 'sam3') S.samLoaded = true;
    if (S.rel !== rel) { busy(false, null, rel); return status(`${baseName(rel)}: ${eng.name} found ${r.state.sheets.length} sheet(s)`); }
    setState(r.state); const fresh = await api.get('state', { rel }); S.names = fresh.names || {};
    status(`${eng.name}: ${r.state.sheets.length} sheet(s) in ${r.meta.seconds ?? 0}s`);
    V.mtile = null; requestTile();
  } catch (e) {
    busy(false, null, rel);
    if (S.rel !== rel) return status(`${baseName(rel)}: Detect failed: ${e.message}`);
    status('Detect failed: ' + e.message); alertDialog('Detect failed', e.message);
  }
  busy(false, null, rel); if (S.rel !== rel) return; renderSide(); renderCmdbar(); draw(); refreshItems();
}
async function toggleCompare() {
  if (S.view !== 'editor') return;
  if (S.compare) { S.compare = null; renderSide(); renderCmdbar(); return draw(); }
  const rel = S.rel;
  busy(true, 'Running the other engines…');
  let r = null;
  try { r = await api.post('compare', { rel, engines: S.settings.compare_engines }); } catch (e) { status(e.message); }
  busy(false, null, rel); if (S.rel !== rel) return;
  S.compare = r; renderSide(); renderCmdbar(); draw();
}
function rotateSheets(list, deg) {
  commit(() => list.forEach(x => { x.rot = (((x.rot || 0) + deg) % 360 + 360) % 360; }));
  status(`Rotated ${deg > 0 ? 'right' : 'left'} 90° (lossless; its cut turns too)`);
}
function restoreVersion(i) {
  const v = S.st.history[i]; if (!v) return;
  commit(() => {
    // lo stato di adesso va a sua volta nella storia: tornare indietro non perde niente
    S.st.history.splice(i, 1);
    S.st.history.unshift({ time: Date.now() / 1000, engine: S.st.engine, sheets: S.st.sheets });
    S.st.sheets = v.sheets; S.st.engine = v.engine; S.selSheet = null;
  });
  status('Earlier version restored (the current one is kept in the list)');
}
async function doExport(sub) {
  if (S.view !== 'editor' || !S.st) return;
  if (!S.st.sheets.length) {
    // nessuna parte: Cut passa la scansione intera come un taglio (si chiede, e' una scelta)
    if (await choose('Pass whole', 'No parts: pass the whole scan as one cut?', 'The whole scan becomes one part and one cut, nothing cut away (paper scanned at its own size). Detect finds the sheets instead.', [['yes', 'Pass whole', true], [null, 'Cancel']]) !== 'yes') return;
    wholeSheet();
  }
  await flushSave();
  const rel = S.rel;
  busy(true, 'Saving the cuts…');
  try {
    const r = await api.post('export', { rel, subfolder: typeof sub === 'string' ? sub : null });
    if (S.rel !== rel) { busy(false, null, rel); refreshItems(); return status(`${baseName(rel)}: cut ${r.written.filter(w => w.status === 'written').length} cut(s)`); }
    const moved = r.written.find(w => w.status === 'moved');
    if (moved) { S.rel = moved.rel; S.dir = moved.rel.split('/').slice(0, -1).join('/'); }
    const st = await api.get('state', { rel: S.rel }); setState(st);
    const list = r.written.map(w => `${w.status === 'identical' ? '= ' : w.status === 'moved' ? '→ ' : '✓ '}${w.path.replace(S.root + '/', '')}${w.status === 'identical' ? '   (already there, identical)' : ''}${w.moved_old ? '   (old one moved aside)' : ''}${w.status === 'moved' ? '   (the cut you started from, kept)' : ''}`).join('\n');
    status(`Cut ${r.written.filter(w => w.status === 'written').length} cut(s)`);
    alertDialog('Cut', h('pre', { class: 'log' }, list || 'Nothing to cut.'));
  } catch (e) { busy(false, null, rel); if (S.rel !== rel) return status(`${baseName(rel)}: cut failed: ${e.message}`); alertDialog('Cut failed', e.message); }
  busy(false, null, rel); if (S.rel !== rel) return; renderSide(); refreshItems();
}
// in blocco: ogni fonte scelta diventa una parte intera e un taglio, girata come si sceglie (a passi di 90°, senza perdita)
async function keepWhole(rels) {
  if (!rels.length) return;
  let rot = 0;
  const radio = d => h('label', { class: 'radio', style: { marginRight: '12px' } }, h('input', { type: 'radio', name: 'wrot', checked: d === 0, onchange: () => rot = d }), ` ${d}°`);
  dialog('Whole scan as cut', `${rels.length} scan(s): one part and one cut each, whole`,
    h('div', { style: { width: '420px', lineHeight: 1.45 } }, h('div', {}, 'Nothing is cut away: for paper scanned at its own size. The part is a normal part: open the scan to rotate, label or trim it later.'),
      h('div', { style: { marginTop: '10px' } }, 'Turn clockwise ', ...[0, 90, 180, 270].map(radio))),
    [['Pass whole', async () => {
      await api.post('whole', { rels, rot }).catch(e => status(e.message));
      status(`${rels.length} scan(s) passed whole: one part each, cutting… (see Jobs)`); pollJobs(); refreshItems();
    }, true], ['Cancel', () => true]]);
}
// Le azioni in blocco, le stesse dappertutto: menu Batch, pannello della galleria, fonti scelte nella libreria.
// ctx: rels (le scansioni), edited (quelle con parti gia' segnate), items (le voci della libreria, se ci sono), cuts (uuid dei tagli)
function batchActions(ctx) {
  const rels = ctx.rels || [], n = rels.length, ed = ctx.edited || [], items = ctx.items || [];
  const job = (body, msg) => async () => { await api.post('jobs', body); status(msg); pollJobs(); };
  return [
    { label: `Detect with ${engName(S.engine)}`, title: 'Finds the parts of each source with the chosen engine; nothing is cut yet', disabled: !n,
      do: job({ kind: 'batch', rels, engine: S.engine, params: engParams(), export: false }, `${n} source(s) queued with ${engName(S.engine)}`) },
    { label: 'Detect + cut', title: 'Finds the parts and cuts them, in one job', disabled: !n, default: true,
      do: job({ kind: 'batch', rels, engine: S.engine, params: engParams(), export: true }, `${n} source(s) queued with ${engName(S.engine)}, then cut`) },
    { label: `Cut the parts${ed.length ? ` (${ed.length})` : ''}`, title: 'Cuts the parts already marked on these sources (by Detect or by hand), as they are now; nothing is detected again', disabled: !ed.length,
      do: () => exportMany(ed) },
    { label: 'Pass whole…', title: 'Each source becomes one part and one cut, whole: nothing is cut away (paper scanned at its own size); turned if you say so', disabled: !n,
      do: () => keepWhole(rels) },
    { label: 'Turn their cuts left', title: 'Every cut of these sources (and its part) turns 90° left, losslessly, in the background', disabled: !n,
      do: async () => turnSources((items.length ? items : await libItemsFor(rels)).map(x => x.uuid), -90) },
    { label: 'Turn their cuts right', title: 'Every cut of these sources (and its part) turns 90° right, losslessly, in the background', disabled: !n,
      do: async () => turnSources((items.length ? items : await libItemsFor(rels)).map(x => x.uuid), 90) },
    '-',
    { label: 'Read text…', title: 'Their cuts or the whole scans, with the reader you choose for this job', disabled: !n,
      do: () => readFromCtx(ctx) },
    '-',
    { label: 'Join as one object…', title: 'The parts of these sources are the same piece of paper (front and back, two pages): joined in the library, every view shows them together', disabled: n < 1,
      do: () => joinFromRels(rels) },
    { label: 'Multipage file…', title: 'One file with one page per source (or per cut): PDF or TIFF, lossless', disabled: !n,
      do: async () => multipageDialog(items.length ? items : await libItemsFor(rels)) },
    '-',
    { label: 'Move to Trash', title: 'The sources and their cuts go to the library’s Trash', disabled: !n,
      do: async () => { const its = items.length ? items : await libItemsFor(rels); if (its.length) libTrash({ items: its.map(x => x.uuid) }, `${its.length} source(s) and their cuts`); else status('These scans are not in the library yet'); } },
  ];
}
// leggere da una galleria o dalle fonti: in una cartella di tagli sono i tagli stessi; se no le fonti (i loro tagli, o intere)
function readFromCtx(ctx) {
  const rels = ctx.rels || [];
  if (!rels.length) return;
  if (rels.every(r => r.startsWith('cut/'))) return textDialog({ files: rels, label: `${rels.length} cut(s)` });
  textDialog({ sources: rels, label: `${rels.length} source(s)` });
}
// le azioni sui tagli scelti nella vista Cuts (menu Batch e pannello): cuts = [{uuid, rel, name, title, item, region, object}]
function cutBatchActions(cuts) {
  const n = cuts.length, rels = cuts.map(c => c.rel).filter(Boolean);
  // dietro le quinte, come dall'editor: le miniature girano, la vista si rifa' alla fine
  const rot = deg => async () => { const r = await api.post('jobs', { kind: 'rotate', rels, deg }).catch(e => ({ error: e.message })); status(r.error || `Turning ${rels.length} cut(s) ${deg > 0 ? 'right' : 'left'}, losslessly, in the background (Jobs)`); pollJobs(); };
  return [
    { label: 'Read text…', title: 'With the reader you choose for this job; only those not read yet, or again', disabled: !n, default: true,
      do: () => textDialog({ cuts: cuts.map(c => c.uuid), label: `${n} cut(s)` }) },
    { label: 'Turn left', title: 'Each cut and its part turn 90° left, losslessly', disabled: !rels.length, do: rot(-90) },
    { label: 'Turn right', title: 'Each cut and its part turn 90° right, losslessly', disabled: !rels.length, do: rot(90) },
    '-',
    { label: 'Join as one object…', title: 'These cuts are the same piece of paper (front and back, two pages): joined in the library', disabled: n < 2,
      do: () => joinDialog(cuts.map(c => ({ ref: c.uuid, label: c.region?.label || c.name, title: c.title, rel: c.rel, side: c.object?.side }))) },
    { label: 'Multipage file…', title: 'One PDF or TIFF with one page per cut, in this order, lossless', disabled: !n, do: () => multipageDialog([], cuts) },
    { label: 'Export these cuts…', title: 'A copy in a folder of your choice (by place, series or flat), with what you choose to travel', disabled: !n, do: () => exportCutsDialog(cuts.map(c => c.uuid)) },
    { label: 'Show their sources', title: 'Library › Sources with the sources of these cuts selected', disabled: !n,
      do: async () => { const items = [...new Set(cuts.map(c => c.item))]; LIB.mode = 'objects'; store('libmode', 'objects'); await renderLibrary(); LIB.picks = new Set(items); $$('#libgrid .thumb').forEach((el, k) => el.classList.toggle('sel', LIB.picks.has(LIB.items[k]?.uuid))); renderSide(); } },
    '-',
    { label: 'Move to Trash', title: 'These cuts go to the library’s Trash; their parts are left out of the cut until they come back', disabled: !n,
      do: () => libTrash({ cuts: cuts.map(c => c.uuid) }, `${n} cut(s)`) },
  ];
}
// i bottoni di quelle azioni (per i pannelli); le voci di menu sono le stesse cose
const batchButtons = ctx => h('div', { class: 'btns' }, batchActions(ctx).filter(a => a !== '-').map(a => h('button', { class: 'btn small' + (a.default ? ' default' : ''), title: a.title, disabled: a.disabled, onclick: a.do }, a.label)));
const batchCtx = () => S.view === 'editor' && S.rel ? { rels: [S.rel], edited: S.st?.sheets.length ? [S.rel] : [], items: [] }
  : S.view === 'gallery' ? (sel => ({ rels: sel.map(i => i.rel), edited: sel.filter(i => i.sheets).map(i => i.rel) }))(S.items.filter(i => S.sel.has(i.rel)))
  : S.view === 'library' && LIB.mode === 'objects' ? (items => ({ rels: items.map(x => x.thumb).filter(Boolean), edited: items.filter(x => x.regions && x.thumb).map(x => x.thumb), items }))(libPickedItems())
  : { rels: [], edited: [], items: [] };
// le voci della libreria di queste scansioni (per i lavori che vogliono la libreria, da una galleria)
async function libItemsFor(rels) {
  const out = [];
  for (const rel of rels) {
    const w = await api.get('library/where', { rel }).catch(() => null);
    if (!w?.item) continue;
    const d = await api.get('library/item', { uuid: w.item }).catch(() => null);
    if (d) out.push({ uuid: d.item.uuid, title: d.item.title, batch: d.item.batch, cuts: d.assets.filter(a => a.role === 'cutout').length, regions: d.regions.length, thumb: rel });
  }
  return out;
}
async function exportMany(rels) { if (!rels.length) return; await api.post('jobs', { kind: 'export', rels }); status(`Cutting ${rels.length} scan(s)… (see Jobs)`); pollJobs(); }
// il lavoro sulle fonti scelte dove si e' (la libreria, una galleria, la scansione aperta), mai una scelta di prima
async function batch(exp) {
  const rels = batchCtx().rels; if (!rels.length) return status('Select sources first');
  await api.post('jobs', { kind: 'batch', rels, engine: S.engine, params: engParams(), export: exp });
  status(`${rels.length} scan(s) queued with ${engName(S.engine)}`); pollJobs();
}
async function refreshItems() { if (!S.dir) return; S.items = await api.get('list', { dir: S.dir }).catch(() => S.items); if (S.view === 'gallery') renderGallery(); }

// ------------------------------------------------------------ dialoghi
function dialog(title, instr, body, buttons, opts = {}) {
  const back = h('div', { class: 'dlg-back', onmousedown: e => { if (e.target === back && !opts.modal) back.remove(); } });
  const d = h('div', { class: 'dlg', style: opts.style || {} },
    h('div', { class: 'titlebar' }, h('div', { class: 'title' }, h('span', {}, title)), h('div', { class: 'caption' }, h('span', { class: 'close', onclick: () => back.remove() }, '✕'))),
    h('div', { class: 'content', style: { display: 'flex', flexDirection: 'column' } },
      instr ? h('div', { class: 'main-instr' }, instr) : null, h('div', { class: 'inner', style: { flex: 1, overflow: 'auto' } }, body),
      h('div', { class: 'foot' }, (buttons || [['OK', () => true, true]]).map(([l, fn, def]) => h('button', { class: 'btn' + (def ? ' default' : ''), onclick: async () => { if ((await fn()) !== false) back.remove(); } }, l)))));
  back.append(d); document.body.append(back);
  return back;
}
// una domanda con piu' risposte, come le finestre di Vista: risolve con il valore del pulsante scelto
function choose(title, instr, text, buttons) {
  return new Promise(res => {
    const back = dialog(title, instr, h('div', { style: { maxWidth: '480px', lineHeight: 1.45 } }, text),
      buttons.map(([v, l, def]) => [l, () => { res(v); return true; }, def]), { modal: true });
    back.querySelector('.titlebar .close')?.addEventListener('click', () => res(null));
  });
}
const alertDialog = (title, body) => dialog('Scan Studio', title, typeof body === 'string' ? h('div', {}, body) : body);

function cutoutDialog(s) {
  let full = false;
  const img = h('img', { style: { display: 'block', margin: 'auto', maxWidth: '100%' } });
  const info = h('div', { class: 'small muted', style: { marginTop: '6px' } }, 'Rendering…');
  const box = h('div', { style: { background: bgCss(), overflow: 'auto', maxHeight: '68vh', minHeight: '200px', border: '1px solid #ccc', cursor: 'zoom-in' } }, img);
  const load = async () => {
    flushSave().then(() => {
      img.src = `/api/cutout?${qs({ rel: S.rel, id: s.id, max: full ? 100000 : 1400, v: S.st.version })}`;
      img.style.maxWidth = full ? 'none' : '100%'; box.style.cursor = full ? 'zoom-out' : 'zoom-in';
    });
  };
  img.onload = () => info.textContent = full ? 'Actual pixels. Click to fit.' : 'Exactly what will be saved (straightened, only transparency changed). Click for actual pixels.';
  img.onerror = () => info.textContent = 'Nothing to show (empty sheet?)';
  box.onclick = () => { full = !full; load(); };
  load();
  dialog('Cut preview', S.names[s.id] || 'Cut', h('div', {}, box, info), [['Close', () => true, true]], { style: { width: '760px' } });
}

function fakePixelsDialog() {
  dialog('Fix', 'Only real pixels, unless you ask', h('div', { style: { width: '520px', lineHeight: 1.5 } },
    h('p', {}, 'Everything else in Scan Studio only decides which pixels of your scan are kept: cuts change transparency, never colour. The sources are never touched.'),
    h('p', {}, 'The Fix tools are different: they compute new pixel values (removing moiré, changing contrast, smoothing grain). That is what “fake pixels” means here. So they never overwrite anything: each one saves an extra copy next to the cut, named after the fix, and the copy is marked in its file information.'),
    h('p', { class: 'muted' }, 'Dust removal is left out on purpose: without an infrared channel (the LiDE 400 has none) a speck of dust and a dot of ink look the same, and any software fix invents what is under the speck.')),
    [['OK', () => true, true]]);
}
async function settingsDialog() {
  const s = await api.get('settings');
  const f = {};
  const field = (id, label, el, hint) => { f[id] = el; return h('div', { class: 'row', style: { alignItems: 'flex-start' } }, h('label', { style: { width: '120px', paddingTop: '3px' } }, label), h('div', { class: 'f' }, el, hint ? h('div', { class: 'small muted' }, hint) : null)); };
  const body = h('div', { style: { width: '560px' } },
    h('div', { class: 'gh', style: { color: '#1e3287', margin: '6px 0' } }, 'Where cuts go'),
    field('out_root', 'Folder', h('input', { type: 'text', value: s.out_root }), 'Relative to ~/Scans, or a full path.'),
    field('template', 'Name template', h('input', { type: 'text', value: s.template }), '{batch} {stem} {sheet} (" a", " b"…) {letter} {n} {label} {date} {engine}. Use / for subfolders.'),
    field('batch_folders', 'Per batch', h('textarea', { rows: 3, placeholder: 'sketchbook = ~/Pictures/Sketchbook', value: Object.entries(s.batch_folders || {}).map(([k, v]) => `${k} = ${v}`).join('\n') }), 'One per line: batch = folder. Overrides the folder above.'),
    h('div', { class: 'gh', style: { color: '#1e3287', margin: '12px 0 6px' } }, 'Eagle'),
    field('eagle', 'Add to Eagle', h('input', { type: 'checkbox', checked: s.eagle }), 'Also import each new cut into Eagle (Eagle must be open).'),
    field('eagle_folder', 'Eagle folder id', h('input', { type: 'text', value: s.eagle_folder }), 'Optional.'),
    h('div', { class: 'gh', style: { color: '#1e3287', margin: '12px 0 6px' } }, 'Engines and Claude'),
    h('div', { class: 'gh', style: { color: '#1e3287', margin: '12px 0 6px' } }, 'Cuts'),
    field('export_format', 'Format', h('select', {}, [['png', 'PNG'], ['jxl', 'JPEG XL, lossless (smaller, keeps transparency)']].map(([v, l]) => h('option', { value: v, selected: s.export_format === v }, l))), 'JPEG XL is checked after writing: decoded back and compared pixel by pixel, else PNG is kept.'),
    field('ocr_on_export', 'Text (OCR)', h('input', { type: 'checkbox', checked: s.ocr_on_export }), 'Read any writing on each cut with Apple Vision (on this Mac) and store it in the file description. Adds a few seconds per cut.'),
    field('verify_jxl', 'Check JPEG XL', h('input', { type: 'checkbox', checked: s.verify_jxl }), 'Decode every JPEG XL back and compare it pixel by pixel (cjxl -d 0 is lossless by design; this only guards against a tool bug). Slower.'),
    field('keep_16bit', 'Keep 16 bits', h('input', { type: 'checkbox', checked: s.keep_16bit }), 'Cuts of 48-bit colour or 16-bit grey scans keep all 16 bits per channel (PNG or JPEG XL). Off: 8-bit cuts.'),
    field('export_existing', 'Name taken', h('select', {}, [['new_copy', 'Keep the old one, save the new one as “(2)”'], ['replace', 'Move the old one to studio-data/replaced']].map(([v, l]) => h('option', { value: v, selected: s.export_existing === v }, l))), 'Identical cuts are never written twice.'),
    field('export_subfolder', 'Subfolder', h('input', { type: 'text', value: s.export_subfolder || 'extra' }), 'Used by “Freeze a copy in …/”: a copy of the cuts that stays as it is (it does not follow its parts).'),
    h('div', { class: 'gh', style: { color: '#1e3287', margin: '12px 0 6px' } }, 'Colour calibration (IT8)'),
    field('it8_remind', 'Remind me', h('input', { type: 'checkbox', checked: s.it8_remind }), 'A reminder to recalibrate with the IT8.7/2 chart.'),
    field('it8_days', 'Every', h('input', { type: 'number', min: 7, max: 730, step: 1, value: s.it8_days || 90 }), 'days (90 = quarterly). ' + (s.it8_last ? 'Counting since ' + new Date(s.it8_last * 1000).toLocaleDateString() + '.' : '')),
    h('div', { class: 'btns', style: { margin: '0 0 6px 126px' } }, h('button', { class: 'btn small', onclick: async () => { S.settings = await api.post('settings', { it8_last: Date.now() / 1000, it8_snooze: 0 }); status('IT8 count restarted today'); } }, 'I calibrated today')),
    h('div', { class: 'gh', style: { color: '#1e3287', margin: '12px 0 6px' } }, 'Scan agent'),
    field('autocut', 'Cut automatically', h('input', { type: 'checkbox', checked: s.autocut }), 'On: new scans in the inbox are filed into originals/ and cut. Off: only filed; you cut them here when you want.'),
    field('compare_engines', 'Compare', h('input', { type: 'text', value: (s.compare_engines || []).join(', ') }), 'Engines shown by Compare, e.g. classic, vision, sam3'),
    field('claude_tools', 'Claude may use', h('input', { type: 'text', value: s.claude_tools }), 'Passed to claude --allowedTools.'),
    field('claude_model', 'Claude model', h('select', {}, [['sonnet', 'Sonnet (balanced)'], ['haiku', 'Haiku (fastest)'], ['opus', 'Opus (most capable, slowest)'], ['', 'Claude Code default']].map(([v, l]) => h('option', { value: v, selected: (s.claude_model || '') === v }, l))), 'Ask Claude gets the matching help sections first, so it rarely needs to read the code.'),
    h('div', { class: 'gh', style: { color: '#1e3287', margin: '12px 0 6px' } }, 'Text (OCR) readers'),
    field('llm_url', 'Model server', h('input', { type: 'text', value: s.llm_url || 'http://localhost:11434/v1' }), 'Ollama: http://localhost:11434/v1 · LM Studio: http://localhost:1234/v1 · llama.cpp / mlx_lm.server: http://localhost:8080/v1. Any OpenAI-compatible server on this Mac.'),
    h('div', { class: 'gh', style: { color: '#1e3287', margin: '12px 0 6px' } }, 'Library'),
    field('trash_days', 'Empty the Trash after', h('input', { type: 'number', min: 1, value: s.trash_days || 91, style: { width: '80px' } }), 'days (91 = every three months). Then things in Library › Trash are deleted for good.'),
    field('ocr_engine', 'Reads text with', h('input', { type: 'text', value: s.ocr_engine || 'vision' }), 'vision (Apple, built in), ollama:<model> (e.g. ollama:glm-ocr) or mlx:unlimited-ocr. Easier: Add-ons › Text (OCR) › Use.'),
  );
  body.style.maxHeight = '70vh'; body.style.overflow = 'auto';
  dialog('Settings', 'Scan Studio settings', body, [['OK', async () => {
    const bf = {}; f.batch_folders.value.split('\n').forEach(l => { const m = l.split('='); if (m.length >= 2 && m[0].trim()) bf[m[0].trim()] = m.slice(1).join('=').trim(); });
    S.settings = await api.post('settings', { out_root: f.out_root.value.trim() || 'cut', template: f.template.value.trim() || '{batch}/{stem}{sheet}', batch_folders: bf,
      eagle: f.eagle.checked, eagle_folder: f.eagle_folder.value.trim(), export_format: f.export_format.value, export_existing: f.export_existing.value,
      export_subfolder: f.export_subfolder.value.trim() || 'extra', autocut: f.autocut.checked, verify_jxl: f.verify_jxl.checked, keep_16bit: f.keep_16bit.checked, ocr_on_export: f.ocr_on_export.checked,
      it8_remind: f.it8_remind.checked, it8_days: Math.max(7, +f.it8_days.value || 90), compare_engines: f.compare_engines.value.split(',').map(x => x.trim()).filter(Boolean), claude_tools: f.claude_tools.value.trim(),
      claude_model: f.claude_model.value, llm_url: f.llm_url.value.trim() || 'http://localhost:11434/v1',
      ocr_engine: f.ocr_engine.value.trim() || 'vision', trash_days: Math.max(1, +f.trash_days.value || 91) });
    if (S.view === 'editor') { const st = await api.get('state', { rel: S.rel }); S.names = st.names || {}; renderSide(); }
  }, true], ['Cancel', () => true]]);
}

// ------------------------------------------------------------ lavori
let jobTimer = null;
// le scansioni (rel) su cui un lavoro sta lavorando o aspetta
// le scansioni in lavorazione adesso (girano) e quelle che aspettano il loro turno (in coda): un lavoro che va una
// scansione alla volta dice quale (now); quelle prima sono fatte, quelle dopo aspettano
function busyRels(waiting) {
  const out = new Set(), wait = new Set();
  for (const j of S.jobs || []) {
    if (j.status !== 'running' && j.status !== 'queued') continue;
    const a = j.args || {}, rels = (Array.isArray(a.rels) ? a.rels : []).filter(r => typeof r === 'string');
    const k = j.status === 'running' && j.now ? rels.indexOf(j.now) : -1;
    if (k >= 0) { out.add(j.now); rels.slice(k + 1).forEach(r => wait.add(r)); }
    else if (j.status === 'queued' && rels.length > 1) rels.forEach(r => wait.add(r));
    else rels.forEach(r => out.add(r));
    if (typeof a.rel === 'string') out.add(a.rel);
  }
  out.forEach(r => wait.delete(r));
  return waiting ? wait : out;
}
// le miniature delle scansioni in lavorazione girano; finito un lavoro, la vista si rifa' (niente stato vecchio)
function markWorking() {
  const b = busyRels(), w = busyRels(true);
  $$('.thumb[data-rel]').forEach(el => { el.classList.toggle('working', b.has(el.dataset.rel)); el.classList.toggle('queued', w.has(el.dataset.rel)); });
}
async function pollJobs() {
  clearTimeout(jobTimer);
  S.jobs = await api.get('jobs').catch(() => S.jobs);
  updateJobBar();
  const doneN = S.jobs.filter(j => j.status === 'done' || j.status === 'failed').length;
  if (S._doneN != null && doneN !== S._doneN) { if (S.view === 'library') libLoad(); else if (S.view === 'gallery') refreshItems(); }
  S._doneN = doneN;
  markWorking();
  if (S.view === 'jobs') renderJobs();
  const active = S.jobs.some(j => j.status === 'running' || j.status === 'queued');
  if (active || S.view === 'jobs') jobTimer = setTimeout(pollJobs, active ? 900 : 3000);
  if (!active && S._wasActive) { refreshItems(); renderNav(); if (S.view === 'editor' && S.st && S.rel) { const rel = S.rel, st = await api.get('state', { rel }).catch(() => null); if (st && rel === S.rel && S.st && st.version !== S.st.version) { setState(st); renderSide(); draw(); } } }
  S._wasActive = active;
}
// avanzamento vero di un lavoro: passi fatti / passi totali, e il tempo che resta dal ritmo misurato
const JOB_NAMES = { rotate: 'Rotate', recut: 'Re-cut', readcuts: 'Read text of cuts', libimport: 'Library import', edit_in: 'Edit in', read: 'Read text', batch: 'Batch', export: 'Cut', ocr: 'Text of cuts', ocr_sheets: 'Text of sheets', ocr_box: 'Read text (box)', detect: 'Detect', sam: 'SAM 3',
  compare: 'Compare', help: 'Ask (local)', claude: 'Ask Claude', scan: 'Scan', preview: 'Preview', install: 'Install', file: 'File scans', multipage: 'Multipage file' };
// lavori senza avanzamento misurabile (un Detect, una domanda): la barra scorre, si vede il tempo
const jobVague = j => j.status === 'running' && j.total === 1 && j.pct == null;
function jobPct(j) { return j.status === 'done' ? 100 : j.pct != null ? Math.round(j.pct) : Math.round(100 * j.done / Math.max(1, j.total)); }
function jobLine(j) {
  const pct = jobPct(j), el = j.started ? Date.now() / 1000 - j.started : 0;
  if (jobVague(j)) return `${JOB_NAMES[j.kind] || j.kind}${j.current ? ' · ' + j.current : ''} · ${Math.round(el)} s`;
  const left = j.done > 0 && j.done < j.total ? el / j.done * (j.total - j.done) : null;
  const t = s => s < 60 ? `${Math.max(1, Math.round(s))} s` : `${Math.round(s / 60)} min`;
  if (j.total === 1 && j.pct != null) return `${j.kind === 'install' && String(j.args?.what || '').startsWith('pull:') ? 'Download ' + j.args.what.slice(5) : JOB_NAMES[j.kind] || j.kind} · ${pct}%` + (j.current ? ` · ${j.current}` : '');
  return `${JOB_NAMES[j.kind] || j.kind}: ${j.done} of ${j.total} steps · ${pct}%` + (left != null ? ` · about ${t(left)} left` : '') + (j.current ? ` · ${j.current}` : '');
}
S.jobsSeen = +(store('jobsseen') || 0);
function updateJobBadge() {
  const el = $('#jobcount'); if (!el) return;
  if (S.view === 'jobs') { S.jobsSeen = Date.now() / 1000; store('jobsseen', S.jobsSeen); }
  const live = S.jobs.filter(j => j.status === 'running' || j.status === 'queued').length;
  const news = S.jobs.filter(j => !['running', 'queued'].includes(j.status) && (j.finished || j.created) > S.jobsSeen);
  const bad = news.some(j => j.status === 'failed');
  el.textContent = live || news.length || '';
  el.className = 'count' + (live ? ' badge live' : news.length ? ' badge' + (bad ? ' bad' : '') : '');
  el.title = live ? `${live} job(s) running or waiting` : news.length ? `${news.length} finished since you last looked${bad ? ', some failed' : ''}` : '';
}
function updateJobBar() {
  updateJobBadge();
  const bar = $('#jobbar'); if (!bar) return;
  const j = S.jobs.find(x => x.status === 'running' && x.kind !== 'claude' && !(S.view === 'scanners' && ['scan', 'preview'].includes(x.kind)));
  if (!j && bar.style.display !== 'none' && $('#status')?.textContent === bar.title) status('');      // finito: via la riga ferma
  bar.style.display = j ? '' : 'none';
  if (j) { bar.classList.toggle('marquee', jobVague(j)); bar.firstChild.style.width = jobVague(j) ? '' : jobPct(j) + '%'; bar.title = jobLine(j); status(jobLine(j), true); }
}
// un clic su un lavoro: la sua scansione, cartella o pagina, in una scheda (quella che c'e' gia', o nuova)
async function openJob(j, e) {
  const a = j.args || {}, dirOf = r => r.split('/').slice(0, -1).join('/');
  if (j.kind === 'claude') return toggleChat(true, 'claude');
  if (j.kind === 'install') return openLoc('view:addons', e);
  if (['scan', 'preview'].includes(j.kind)) return openLoc('view:scanners', e);
  if (a.rel) {
    // una lettura: quel che ha letto, fatto vedere (le parti lette; un riquadro: i testi della scansione)
    if (j.kind === 'ocr_sheets') return openRevealed(a.rel, a.ids?.length ? { ids: a.ids } : { all: true }, e);
    if (j.kind === 'ocr_box') return openRevealed(a.rel, { all: true }, e);
    return openLoc('scan:' + a.rel, e);
  }
  if (['read', 'readcuts'].includes(j.kind)) {
    // un lavoro di lettura: quel che ha letto, col suo testo; uno solo nell'editor con il pannello del testo,
    // piu' d'uno nel lettore dei testi (il testo di adesso, dalla libreria: anche le correzioni fatte dopo)
    const rels = [...new Set([...(j.result || []).map(d => d.rel), ...(a.rels || [])].filter(r => typeof r === 'string'))];
    if (rels.length === 1) return openRevealed(rels[0], { all: true }, e);
    if (rels.length) {
      const docs = await Promise.all(rels.map(async rel => {
        // un taglio: i testi della sua parte; una scansione: quelli delle sue parti e aree, e quello della pagina intera
        const t = await api.get('library/texts_for', { rel }).catch(() => []);
        let parts = [];
        if (!/^cut\//.test(rel)) {
          const st = await api.get('state', { rel }).catch(() => null);
          parts = (st?.sheets || []).flatMap(sh => [sh.ocr, ...(sh.areas || []).map(a => a.text)]).concat((st?.loose || []).map(a => a.text));
        }
        const text = [...parts, ...(t || []).map(x => x.plain)].filter(Boolean).join('\n\n');
        return { rel, text: text || (j.result || []).find(d => d.rel === rel)?.text || '' };
      }));
      return showReader(docs, 'the text in the library now, corrections included');
    }
  }
  if (j.kind === 'multipage') return openLoc('view:library', e);
  if (a.rels?.length && typeof a.rels[0] === 'string') {
    const dirs = [...new Set(a.rels.map(dirOf))];
    await openLoc('dir:' + dirs[0], e);
    a.rels.filter(r => dirOf(r) === dirs[0]).forEach(r => S.sel.add(r)); renderGallery(); renderSide(); renderCmdbar();
  }
}
function renderJobs() {
  // come nelle finestre di copia del Mac: in corso in alto con la barra; finiti con un segno, quanto
  // hanno messo e cosa hanno fatto. Clic su una riga: dove lavora, in una scheda
  const main = $('#main'); main.innerHTML = '';
  const live = S.jobs.filter(j => ['running', 'queued'].includes(j.status)), past = S.jobs.filter(j => !['running', 'queued'].includes(j.status));
  const dur = j => { const t = (j.finished || Date.now() / 1000) - (j.started || j.created); return t < 60 ? `${t.toFixed(t < 10 ? 1 : 0)} s` : `${Math.floor(t / 60)} min ${Math.round(t % 60)} s`; };
  // una scansione tiene in rels le sue aree (non nomi di file): si dice la serie e quante aree
  const what = j => { const a = j.args || {}, rels = Array.isArray(a.rels) && typeof a.rels[0] === 'string' ? a.rels : null;
    return j.kind === 'scan' ? `${a.batch || ''}${(a.areas || []).length > 1 ? ` · ${a.areas.length} areas` : ''}` : a.rel ? a.rel.split('/').pop() : rels ? (rels.length === 1 ? rels[0].split('/').pop() : `${rels.length} files`) : a.items ? `${a.items.length} source(s)` : a.what ? String(a.what).replace(/^pull:/, 'download ') : a.message ? '“' + a.message.slice(0, 50) + '”' : ''; };
  const icon = j => ({ done: ['✓', 'ok'], failed: ['✗', 'bad'], cancelled: ['–', 'off'] }[j.status] || ['…', 'off']);
  const summary = j => j.status === 'failed' ? (j.log.find(l => l.startsWith('ERROR')) || 'failed').replace(/^ERROR \w+: /, '') : j.status === 'cancelled' ? 'Cancelled' : (j.log.filter(l => !l.startsWith('done in')).at(-1) || 'Done').replace(/ · \d+(\.\d+)? s$/, '');
  const row = j => {
    const going = ['running', 'queued'].includes(j.status), [ic, cls] = icon(j);
    return h('div', { class: 'jrow' + (going ? ' live' : ''), title: 'Open where this job works', onclick: e => { if (!e.target.closest('button, details')) openJob(j, e); } },
      h('div', { class: 'jic ' + (going ? 'run' : cls) }, going ? h('span', { class: 'tspin' }) : ic),
      h('div', { class: 'jmain' },
        h('div', {}, h('b', {}, JOB_NAMES[j.kind] || j.kind), ' ', h('span', {}, what(j)), j.args?.engine ? h('span', { class: 'muted' }, ' · ' + engName(j.args.engine)) : null),
        going ? h('div', { class: 'jbar' }, h('div', { class: 'progress' + (jobVague(j) || (j.status === 'queued') ? ' marquee' : '') }, h('i', { style: { width: jobVague(j) ? '' : jobPct(j) + '%' } })),
                  h('span', { class: 'small muted' }, j.status === 'queued' ? 'Waiting…' : jobLine(j).replace(/^[^:·]+[:·] ?/, '')))
          : h('div', { class: 'small ' + (j.status === 'failed' ? 'warn' : 'muted') }, `${summary(j)} · ${dur(j)} · ${new Date((j.finished || j.created) * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`),
        j.log.length > 1 ? h('details', { class: 'small' }, h('summary', {}, 'Details'), h('pre', { class: 'log' }, j.log.slice(-80).join('\n'))) : null),
      going ? h('button', { class: 'btn small', onclick: () => api.post('cancel', { id: j.id }).then(pollJobs) }, 'Cancel') : null);
  };
  main.append(addressBar(null, null, 'Jobs'), h('div', { class: 'jobs' },
    live.length ? h('div', { class: 'gh' }, `In progress (${live.length})`) : null, ...live.map(row),
    past.length ? h('div', { class: 'gh', style: { display: 'flex', alignItems: 'center' } }, `Finished (${past.length})`,
      h('button', { class: 'btn small', style: { marginLeft: 'auto' }, onclick: async () => { await api.post('jobs_clear', {}); pollJobs(); } }, 'Clear finished')) : null,
    ...past.map(row),
    S.jobs.length ? null : h('div', { class: 'empty' }, 'No jobs yet. Everything the studio does (Detect, text, cuts, batches, downloads) shows up here.')));
}

// ------------------------------------------------------------ scanner e script
// ------------------------------------------------------------ scanner (SANE)
const SC = { devs: null, dev: null, opts: null, areas: [], sel: -1, img: null, job: null, pct: 0 };
const PRESETS = [['A4', 210, 297], ['A5', 148, 210], ['A5 landscape', 210, 148], ['Letter', 215.9, 279.4], ['10 × 15 cm', 100, 150], ['13 × 18 cm', 130, 180], ['A6', 105, 148]];
async function renderScanners() {
  const main = $('#main'); main.innerHTML = '';
  const bed = h('div', { class: 'bedwrap' }); const side = h('div', { class: 'scanside' });
  main.append(addressBar(null, null, 'Scanners'), h('div', { class: 'scanpage' }, bed, side));
  side.append(h('div', { class: 'group' }, h('div', { class: 'gh' }, 'Scanner'), h('div', { class: 'muted' }, 'Looking for scanners…')));
  if (!SC.devs) {
    const r = await api.get('scanners', SC.retry ? { refresh: 1 } : undefined).catch(e => ({ error: e.message, available: true, devices: [] }));
    SC.retry = true;
    // nel frattempo la pagina puo' essere stata ridisegnata: questa e' vecchia, non tocca niente
    if (S.view !== 'scanners' || !bed.isConnected) return;
    if (!r.available) {
      side.innerHTML = '';
      side.append(group('Scanner driver', h('div', {}, 'Scanning needs SANE, the open-source scanner driver (the only one that gives the LiDE 400 its 48-bit mode on the Mac).'),
        h('div', { class: 'btns' }, h('button', { class: 'btn default', onclick: async () => { const j = await api.post('jobs', { kind: 'install', what: 'sane' }); status('Installing SANE…'); const t = async () => { const x = await api.get('job', { id: j.id }); if (['queued', 'running'].includes(x.status)) return setTimeout(t, 1000); status(x.status === 'done' ? 'SANE installed' : 'SANE install failed: see Jobs'); SC.devs = null; renderScanners(); }; t(); } }, 'Install the scanner driver'),
          info('Runs “brew install sane-backends” (Homebrew must be installed). Takes a minute.'))));
      return;
    }
    SC.devs = r.devices || [];
    SC.dev = SC.devs.find(d => d.id === S.settings.scan_device) || SC.devs[0] || null;
    SC.res = S.settings.scan_res || 600; SC.mode = S.settings.scan_mode || 'Color'; SC.batch = S.settings.scan_batch || 'scan';
  }
  if (!bed.isConnected) return;
  if (!SC.img) loadPreview();
  bedCanvas(bed);
  renderScanSide(side);
}
function loadAreaPreview() {
  api.get('scanner_preview_area', { meta: 1 }).then(m => {
    if (!m.area) return;
    const im = new Image(); im.onload = () => { SC.zoom = { img: im, area: m.area }; drawBed(); }; im.src = '/api/scanner_preview_area?t=' + Date.now();
  }).catch(() => {});
}
function loadPreview() { const im = new Image(); im.onload = () => { SC.img = im; SC.zoom = null; drawBed(); }; im.onerror = () => { SC.img = null; drawBed(); }; im.src = '/api/scanner_preview?t=' + Date.now(); }
function renderScanSide(side) {
  side = side || $('.scanside'); if (!side) return; side.innerHTML = '';
  const o = SC.dev?.options || {};
  if (SC.dev && o.error) {
    side.append(group('Scanner', h('div', { style: { color: '#b03030' } }, `${SC.dev.name} is connected but not responding (${o.error}).`),
      h('div', { class: 'small', style: { margin: '6px 0' } }, 'This happens after a scan was cut off halfway. Unplug the scanner’s USB cable for about 10 seconds, plug it back in, then:'),
      h('button', { class: 'btn default', onclick: () => { SC.devs = null; renderScanners(); } }, 'Look again')));
    return;
  }
  if (!SC.devs.length) {
    side.append(group('Scanner', h('div', { class: 'muted' }, 'No scanner found. Plug in the LiDE 400, switch it on, then '), h('button', { class: 'btn', onclick: () => { SC.devs = null; renderScanners(); } }, 'Look again')));
    return;
  }
  const running = !!scanBusy();
  side.append(group('Scanner',
    h('select', { onchange: e => { SC.dev = SC.devs.find(d => d.id === e.target.value); renderScanSide(); } }, SC.devs.map(d => h('option', { value: d.id, selected: d === SC.dev }, d.name))),
    h('div', { class: 'small muted', style: { marginTop: '4px' } }, `Bed ${o.width_mm?.toFixed(1)} × ${o.height_mm?.toFixed(1)} mm · up to ${Math.max(...(o.resolutions || [0]))} dpi · via SANE`),
    h('div', { class: 'btns' }, h('button', { class: 'btn', disabled: running, onclick: () => startScanJob('preview') }, 'Preview whole bed'), info('A quick 75 dpi scan of the whole bed (about 15 s), to see where your sheets are and draw the areas to scan.'))));
  const list = h('div');
  SC.areas.forEach((a, i) => {
    const ar = (a[4] && a[4].res) || SC.res, am = (a[4] && a[4].mode) || SC.mode;
    const px = [Math.round(a[2] / 25.4 * ar), Math.round(a[3] / 25.4 * ar)];
    const mb = px[0] * px[1] * (am.startsWith('Gray') || am.includes('gray') ? 1 : 3) * (am.includes('48') || am.includes('16') ? 2 : 1) / 1048576;
    const own = a[4] || {}, res = own.res || SC.res, mode = own.mode || SC.mode;
    list.append(h('div', { class: 'sheet' + (i === SC.sel ? ' sel' : ''), onclick: () => { SC.sel = i; drawBed(); renderScanSide(); } },
      h('span', { class: 'dot', style: { background: sheetColor(S.st?.sheets?.[i], i) } }), h('span', {}),
      h('div', { class: 'nm' }, `${a[2].toFixed(0)} × ${a[3].toFixed(0)} mm`, h('small', {}, `${px[0]} × ${px[1]} px · ${mb.toFixed(0)} MB${a[4] ? ` · own: ${res} dpi, ${mode}` : ''}`)),
      h('button', { class: 'btn small', title: 'Remove this area', onclick: e => { e.stopPropagation(); SC.areas.splice(i, 1); SC.sel = -1; drawBed(); renderScanSide(); } }, '✕')));
  });
  if (!SC.areas.length) list.append(h('div', { class: 'muted small' }, 'No areas: the whole bed is scanned. Drag on the bed to draw an area, or add a format:'));
  const cur = SC.areas[SC.sel];
  if (cur) {
    const own = cur[4] || {};
    const setOwn = (k, v) => { const o = Object.assign({}, cur[4] || {}); if (v) o[k] = v; else delete o[k]; if (Object.keys(o).length) cur[4] = o; else cur.length = 4; renderScanSide(); };
    list.append(h('div', { class: 'multi' }, h('div', { class: 'mh' }, `Area ${SC.sel + 1}`),
      h('div', { class: 'row' }, h('label', {}, 'Resolution'), h('select', { class: 'f', onchange: e => setOwn('res', +e.target.value || null) },
        h('option', { value: '' }, `as below (${SC.res} dpi)`), (o.resolutions || []).map(r => h('option', { value: r, selected: own.res === r }, r + ' dpi')))),
      h('div', { class: 'row' }, h('label', {}, 'Colour'), h('select', { class: 'f', onchange: e => setOwn('mode', e.target.value || null) },
        h('option', { value: '' }, `as below (${SC.mode})`), (o.modes || []).filter(m => m !== 'Lineart').map(m => h('option', { value: m, selected: own.mode === m }, m)))),
      h('div', { class: 'btns' }, h('button', { class: 'btn small', disabled: running, onclick: () => startScanJob('preview', cur) }, 'Preview this area (300 dpi)'),
        info('A quick sharper look at just this area (a few seconds), drawn in place on the bed, to put the edges exactly where you want them.'))));
  }
  const sets = S.settings.frame_sets || {};
  side.append(group('Areas', list,
    h('div', { class: 'chips', style: { marginTop: '6px' } }, PRESETS.map(([n, w, hh]) => h('span', { class: 'chip', title: `Add a ${n} area at the top left of the bed`, onclick: () => addArea(w, hh) }, n))),
    h('div', { class: 'row' }, h('label', {}, 'Frame sets'),
      h('select', { class: 'f', onchange: e => { if (e.target.value) { SC.areas = JSON.parse(JSON.stringify(sets[e.target.value])); SC.sel = -1; drawBed(); renderScanSide(); } } },
        h('option', { value: '' }, Object.keys(sets).length ? 'Load…' : '(none saved)'), Object.keys(sets).map(k => h('option', { value: k }, k))),
      info('Saved groups of areas, e.g. "two A5 side by side". Draw the areas, then Save.')),
    h('div', { class: 'btns' },
      h('button', { class: 'btn small', disabled: !SC.areas.length, onclick: saveFrameSet }, 'Save areas as…'),
      h('button', { class: 'btn small', disabled: !SC.areas.length, onclick: () => { SC.areas = []; SC.sel = -1; drawBed(); renderScanSide(); } }, 'Clear'))));
  const deep = m => m.includes('48') || m.includes('16 bits');
  side.append(group('Settings',
    h('div', { class: 'row' }, h('label', {}, 'Resolution'), h('select', { class: 'f', onchange: e => { SC.res = +e.target.value; renderScanSide(); } },
      (o.resolutions || [300, 600]).map(r => h('option', { value: r, selected: r === SC.res }, r + ' dpi' + (r === 4800 ? ' (no extra detail, measured)' : r === 2400 ? ' (finest real detail)' : '')))),
      info('Only the resolutions the scanner itself offers, never upscaled. Measured on your LiDE 400 (1 cm of paper and pencil, 4 Nov 2026): 1200 shows clearly more than 600, 2400 adds a little fibre detail, 4800 adds nothing over 2400 (4× the file). Drawings: 600; fine pencil or texture: 1200; maximum real detail: 2400.')),
    h('div', { class: 'row' }, h('label', {}, 'Colour'), h('select', { class: 'f', onchange: e => { SC.mode = e.target.value; renderScanSide(); } },
      (o.modes || ['Color']).filter(m => m !== 'Lineart').map(m => h('option', { value: m, selected: m === SC.mode },
        ({ Color: 'Colour (24-bit)', Gray: 'Grey (8-bit)', '48 bits color': 'Colour 48-bit (16 per channel)', '16 bits gray': 'Grey 16-bit' })[m] || m))),
      info('48-bit colour and 16-bit grey keep 65,536 levels per channel instead of 256: smoother gradients and room for later corrections. Detection works on an 8-bit view; cuts keep all 16 bits (16-bit PNG or JPEG XL). Files are twice as large.')),
    h('div', { class: 'row' }, h('label', {}, 'Series'), h('input', { type: 'text', class: 'f', value: SC.batch, oninput: e => { SC.batch = e.target.value; nextName(); } }),
      info('The series in the library: each scan is named “<series> <number>.tif”, becomes a source of that series at once, and keeps how it was scanned (scanner, resolution, mode, area).')),
    h('div', { class: 'small muted', id: 'nextname' }, '')));
  nextName();
  SC.every = SC.every || 15;
  side.append(group('Session',
    h('div', { class: 'small muted' }, 'For many pages by hand: put a page on the bed, scan, swap, repeat. Every scan gets the next number in the batch.'),
    h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: !!SC.spaceMode, onchange: e => { SC.spaceMode = e.target.checked; e.target.blur(); renderScanSide(); } }), ' Space bar scans the next page', info('Big-button mode: press Space (on any page, except while typing) or the round button at the bottom to scan the next page with the current areas and settings. During a timed session Space skips the countdown. In the editor, Space then no longer drags the view: use the hand tool.')),
    SC.spaceMode ? h('div', { style: { textAlign: 'center', margin: '8px 0' } },
      h('div', { class: 'orb big', title: 'Scan the next page (Space)', onclick: scanNextPage }, svg(I.orb_scan)), h('div', { class: 'small muted' }, 'Space · next page')) : null,
    h('div', { class: 'row' }, h('label', {}, 'Every'), h('input', { type: 'number', min: 3, max: 600, step: 1, value: SC.every, class: 'f', onchange: e => { SC.every = Math.max(3, +e.target.value || 15); } }), h('span', { class: 'muted' }, 's'),
      SC.timed ? h('button', { class: 'btn', onclick: stopTimed }, 'Stop') : h('button', { class: 'btn', disabled: running, onclick: e => { e.currentTarget.blur(); startTimed(); } }, 'Start timed'),
      info('Timed scanning: the first page is scanned at once; when the scanner has read it, a countdown of this many seconds gives you time to swap the page (three beeps at the end), then the next scan. Space skips the wait; Stop, Esc or Cancel end it.')),
    h('div', { class: 'small' }, `Pages this session: ${SC.pages || 0}`)));
  const stopping = running && SC.job.status === 'cancelled';
  side.append(group('Scan',
    h('div', { class: 'btns' }, h('button', { class: 'btn default', style: { minWidth: '140px', height: '28px' }, disabled: running, onclick: () => startScanJob('scan') },
      SC.areas.length > 1 ? `Scan ${SC.areas.length} areas` : 'Scan'),
      running ? h('button', { class: 'btn', id: 'scancancel', disabled: stopping, onclick: cancelScan }, 'Cancel') : null),
    h('div', { id: 'scanstatus' })));
  scanStatus();
}
// lo stato della scansione in corso, con le sue fasi: lo scanner si prepara (lampada, calibrazione), legge, si ferma, archivia
function scanStatus() {
  const el = $('#scanstatus'); if (!el) return;
  const j = SC.job, live = scanLive(j);
  const secs = s => s < 60 ? `${Math.max(1, Math.round(s))} s` : `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, '0')} s`;
  let line = '', pct = 0, marquee = false;
  if (SC.countdown) line = `Next page in ${SC.countdown} s · swap the page now (Space: scan now, Esc: stop)`;
  if (live) {
    const since = j.phase_t ? Date.now() / 1000 - j.phase_t : 0, of = j.areas > 1 ? ` area ${j.area} of ${j.areas}` : '';
    const what = j.kind === 'preview' ? 'Preview' : 'Scanning' + of;
    pct = Math.round(j.pct || 0);
    if (j.status === 'queued') { line = 'Waiting for the scanner…'; marquee = true; }
    else if (j.phase === 'stopping' || j.status === 'cancelled') { line = 'Stopping: the scanner head is going back home…'; marquee = true; }
    else if (j.phase === 'warming') { line = `${what} · the scanner is getting ready (lamp, calibration) · ${secs(since)}`; marquee = !pct; }
    else if (j.phase === 'filing') { line = SC.countdown ? `Next page in ${SC.countdown} s · swap the page now (Space: scan now, Esc: stop) · filing the last one…` : 'Filing the scans into the library…'; pct = 100; }
    else line = `${what} · ${pct}%` + (j.eta != null ? ` · about ${secs(j.eta)} left` : '');
  }
  const done = j && !live && j.status === 'done' && j.kind === 'scan', bad = j && !live && j.status === 'failed', off = j && !live && j.status === 'cancelled';
  el.replaceChildren(...[
    live || SC.countdown ? h('div', { style: { marginTop: '8px' } },
      h('div', { class: 'progress' + (marquee ? ' marquee' : '') }, h('i', { style: { width: (SC.countdown && !live ? 100 * (1 - SC.countdown / SC.every) : pct) + '%' } })),
      h('div', { class: 'small muted', style: { marginTop: '3px' } }, line)) : null,
    done && !SC.countdown ? h('div', { class: 'small', style: { color: '#2d7a2d', marginTop: '6px' } }, scanDoneLine(j)) : null,
    off && !SC.countdown ? h('div', { class: 'small muted', style: { marginTop: '6px' } }, `Stopped. ${j.done ? j.done + ' finished scan(s) kept; ' : ''}the scanner is ready again.`) : null,
    bad ? h('div', { class: 'small', style: { color: '#b03030', marginTop: '6px' } }, j.log.at(-1)) : null].filter(Boolean));
}
function scanDoneLine(j) {
  const n = j.result?.rels?.length ?? j.done, same = (j.result?.scanned ?? n) - n;
  return `✓ ${n} scan(s) filed among the sources and in the library` + (same > 0 ? ` · ${same} identical to an earlier scan, not kept twice` : '') + '.';
}
async function cancelScan() {
  if (!SC.job) return;
  SC.timed = false; SC.countdown = 0;                        // fermare una scansione ferma anche la sessione a tempo
  await api.post('cancel', { id: SC.job.id }).catch(() => {});
  SC.job.status = 'cancelled'; SC.job.phase = 'stopping'; drawBed(); renderScanSide();
}
async function nextName() {
  const el = $('#nextname'); if (!el) return;
  const r = await api.get('next_scan_name', { batch: SC.batch || 'scan' }).catch(() => null);
  if (r) el.textContent = 'Next file: ' + r.name.replace(/\.tif$/, '');
}
function addArea(w, hh) {
  const o = SC.dev.options; w = Math.min(w, o.width_mm); hh = Math.min(hh, o.height_mm);
  SC.areas.push([0, 0, w, hh]); SC.sel = SC.areas.length - 1; drawBed(); renderScanSide();
}
function saveFrameSet() {
  const inp = h('input', { type: 'text', value: '', placeholder: 'e.g. two A5 side by side' });
  dialog('Frame sets', 'Save these areas', h('div', { style: { width: '380px' } }, inp), [['Save', async () => {
    const n = inp.value.trim(); if (!n) return false;
    const sets = Object.assign({}, S.settings.frame_sets || {}, { [n]: SC.areas });
    S.settings = await api.post('settings', { frame_sets: sets }); renderScanSide();
  }, true], ['Cancel', () => true]]);
  setTimeout(() => inp.focus(), 0);
}
async function startScanJob(kind, area, onScanned) {
  if (!SC.dev) return;
  const body = kind === 'preview' ? { kind, dev: SC.dev.id, area: area ? area.slice(0, 4) : null } : { kind, dev: SC.dev.id, res: SC.res, mode: SC.mode, batch: SC.batch, areas: SC.areas, rels: SC.areas.length ? SC.areas : [0] };
  SC.job = await api.post('jobs', body).catch(e => (alertDialog('Scanner', e.message), null));
  if (!SC.job) return null;
  pollJobs();
  if (S.view !== 'scanners' && kind === 'scan') status('Scanning… (Jobs shows it; the result goes to the series and the library)', true);
  const mine = SC.job.id; let counted = false;
  renderScanSide();
  return new Promise(resolve => {
    const tick = async () => {
      const j = await api.get('job', { id: mine }).catch(() => null); if (!j) return resolve(null);
      const shown = SC.job?.id === mine, was = shown ? SC.job : j; if (shown) SC.job = j;
      if (!counted && j.kind === 'scan' && (j.phase === 'filing' || !scanLive(j))) { counted = true; SC.pages = (SC.pages || 0) + j.done; if (S.view === 'scanners') { renderScanSide(); loadPreview(); } else SC.img = null; }   // letta = contata; il letto mostra la scansione nuova
      if (onScanned && (j.phase === 'filing' || j.phase === 'stopping' || !['queued', 'running'].includes(j.status))) { onScanned(j); onScanned = null; }   // la testina e' libera: si puo' cambiare foglio
      if (shown && S.view === 'scanners') { if (was.status !== j.status || scanBusy() !== busyBefore(was)) renderScanSide(); else scanStatus(); }
      if (['queued', 'running'].includes(j.status) || j.phase) return setTimeout(tick, 400);
      if (j.kind === 'preview' && j.status === 'done') { if (j.args.area) loadAreaPreview(); else loadPreview(); }
      if (j.kind === 'scan' && j.status === 'done') { status(scanDoneLine(j)); api.get('tree').then(t => { S.tree = t.tree; renderNav(); }); if (S.view === 'library') renderLibrary(); }
      if (onScanned) onScanned(j);
      if (SC.job?.id === mine && S.view === 'scanners') renderScanSide();
      resolve(j);
    };
    tick();
  });
}
// sessione pagina per pagina: Spazio per la prossima, o a tempo con il conto alla rovescia
let beepCtx = null;
function beep(f = 880, ms = 90) {
  try {
    beepCtx = beepCtx || new AudioContext();
    const o = beepCtx.createOscillator(), g = beepCtx.createGain();
    o.frequency.value = f; g.gain.value = 0.06; o.connect(g); g.connect(beepCtx.destination); o.start(); o.stop(beepCtx.currentTime + ms / 1000);
  } catch (e) {}
}
function busyBefore(j) { const k = SC.job; SC.job = j; const b = scanBusy(); SC.job = k; return b; }
function scanBusy() { const j = SC.job; return !!j && (j.status === 'queued' || ['warming', 'scanning', 'stopping'].includes(j.phase) || (j.status === 'running' && !j.phase)); }
const scanLive = j => j && (['queued', 'running'].includes(j.status) || j.phase);
async function scanNextPage() {
  if (SC.timed) { SC.skip = true; return; }                  // durante il conto alla rovescia: subito
  if (!await scanReady()) return;
  if (scanBusy()) { flashScan(); return; }
  await startScanJob('scan');
}
// pronti a scandire da qualunque pagina: lo scanner (cercato una volta, come fa la pagina Scanners) e le aree.
// Se manca qualcosa: un avviso e la pagina Scanners, dove si sistema
async function scanReady() {
  if (!SC.devs) {
    status('Looking for the scanner…', true);
    const r = await api.get('scanners').catch(() => ({ devices: [] }));
    if (r.available === false) { status('Scanning needs the scanner driver: see the Scanners page'); if (S.view !== 'scanners') go('scanners'); return false; }
    SC.devs = r.devices || []; SC.retry = true;
    SC.dev = SC.devs.find(d => d.id === S.settings.scan_device) || SC.devs[0] || null;
    SC.res = SC.res || S.settings.scan_res || 600; SC.mode = SC.mode || S.settings.scan_mode || 'Color'; SC.batch = SC.batch || S.settings.scan_batch || 'scan';
  }
  if (!SC.dev || SC.dev.options?.error) { status('No scanner connected: plug it in, switch it on, then “Look again” on the Scanners page'); if (S.view !== 'scanners') go('scanners'); return false; }
  if (!SC.areas.length && S.view !== 'scanners') { status('No scan area yet: draw one on the bed, or pick a paper size, on the Scanners page'); go('scanners'); return false; }
  return true;
}
function flashScan() { const el = $('#scanstatus'); if (el) { el.animate([{ background: '#fff3b0' }, { background: 'transparent' }], 600); } status('Still scanning: the next page starts when this one is done'); }
// a tempo: la prima pagina subito (e' gia' sul letto); finita la lettura, il conto alla rovescia per cambiare
// foglio (tre bip alla fine), poi la prossima. Spazio salta l'attesa, Esc o Stop finiscono, Cancel anche.
async function startTimed() {
  if (!SC.dev || scanBusy()) return;
  SC.timed = true; SC.skip = false; renderScanSide();
  while (SC.timed) {
    let scanned; const freed = new Promise(r => (scanned = r));
    const job = startScanJob('scan', null, scanned);
    await freed;                                              // la testina e' tornata: si cambia foglio mentre questa si archivia
    if (!SC.timed || !SC.job || SC.job.status === 'failed' || SC.job.status === 'cancelled') break;
    SC.skip = false;
    for (let t = SC.every; t > 0 && SC.timed && !SC.skip; t--) {
      SC.countdown = t; drawBed(); scanStatus();
      if (t <= 3) beep(t === 1 ? 1320 : 880);
      for (let q = 0; q < 10 && SC.timed && !SC.skip; q++) await new Promise(r => setTimeout(r, 100));
    }
    SC.countdown = 0; drawBed();
    job.then(j => { if (j && j.status === 'failed') SC.timed = false; });   // l'archiviazione va avanti accanto
  }
  SC.timed = false; SC.countdown = 0; drawBed(); renderScanSide();
}
function stopTimed() { SC.timed = false; SC.countdown = 0; drawBed(); renderScanSide(); }
let bedcv, bedctx, bedV = { s: 1, ox: 0, oy: 0 }, bedDrag = null;
function bedCanvas(wrap) {
  bedcv = h('canvas'); wrap.append(bedcv); bedctx = bedcv.getContext('2d');
  new ResizeObserver(() => drawBed()).observe(wrap);
  const mm = e => { const r = bedcv.getBoundingClientRect(); return [(e.clientX - r.left - bedV.ox) / bedV.s, (e.clientY - r.top - bedV.oy) / bedV.s]; };
  const clampA = a => { const o = SC.dev.options; a[2] = Math.max(5, Math.min(a[2], o.width_mm)); a[3] = Math.max(5, Math.min(a[3], o.height_mm)); a[0] = Math.max(0, Math.min(a[0], o.width_mm - a[2])); a[1] = Math.max(0, Math.min(a[1], o.height_mm - a[3])); return a; };
  bedcv.addEventListener('pointerdown', e => {
    if (!SC.dev) return; bedcv.setPointerCapture(e.pointerId);
    const p = mm(e), tol = 6 / bedV.s;
    const sel = SC.areas[SC.sel];
    if (sel) {
      for (const [cx, cy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) if (Math.abs(p[0] - (sel[0] + cx * sel[2])) < tol && Math.abs(p[1] - (sel[1] + cy * sel[3])) < tol) { bedDrag = { resize: [cx, cy], start: sel.slice(), p }; return; }
    }
    const hit = SC.areas.map((a, i) => [a, i]).reverse().find(([a]) => p[0] >= a[0] && p[0] <= a[0] + a[2] && p[1] >= a[1] && p[1] <= a[1] + a[3]);
    if (hit) { SC.sel = hit[1]; bedDrag = { move: true, start: hit[0].slice(), p }; renderScanSide(); drawBed(); return; }
    bedDrag = { create: p }; SC.sel = -1;
  });
  bedcv.addEventListener('pointermove', e => {
    if (!bedDrag) return; const p = mm(e), o0 = bedDrag.p || bedDrag.create, d = [p[0] - o0[0], p[1] - o0[1]];
    if (bedDrag.create) bedDrag.box = [Math.min(p[0], o0[0]), Math.min(p[1], o0[1]), Math.abs(d[0]), Math.abs(d[1])];
    else if (bedDrag.move) { const a = SC.areas[SC.sel]; a[0] = bedDrag.start[0] + d[0]; a[1] = bedDrag.start[1] + d[1]; clampA(a); }
    else if (bedDrag.resize) {
      const a = SC.areas[SC.sel], s0 = bedDrag.start, [cx, cy] = bedDrag.resize;
      if (cx) a[2] = s0[2] + d[0]; else { a[0] = s0[0] + d[0]; a[2] = s0[2] - d[0]; }
      if (cy) a[3] = s0[3] + d[1]; else { a[1] = s0[1] + d[1]; a[3] = s0[3] - d[1]; }
      if (a[2] < 5) a[2] = 5; if (a[3] < 5) a[3] = 5; clampA(a);
    }
    drawBed();
  });
  bedcv.addEventListener('pointerup', () => {
    if (bedDrag?.box && bedDrag.box[2] > 5 && bedDrag.box[3] > 5) { SC.areas.push(clampA(bedDrag.box.map(v => Math.round(v * 10) / 10))); SC.sel = SC.areas.length - 1; }
    bedDrag = null; drawBed(); renderScanSide();
  });
}
function drawBed() {
  if (!bedcv || !SC.dev) return;
  const wrap = bedcv.parentElement, r = wrap.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  bedcv.width = r.width * dpr; bedcv.height = r.height * dpr; bedcv.style.width = r.width + 'px'; bedcv.style.height = r.height + 'px';
  const c = bedctx, o = SC.dev.options; c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.fillStyle = bgPaint(c); c.fillRect(0, 0, r.width, r.height);
  const m = 24; bedV.s = Math.min((r.width - 2 * m) / o.width_mm, (r.height - 2 * m) / o.height_mm);
  bedV.ox = (r.width - o.width_mm * bedV.s) / 2; bedV.oy = (r.height - o.height_mm * bedV.s) / 2;
  const X = v => bedV.ox + v * bedV.s, Y = v => bedV.oy + v * bedV.s;
  c.save(); c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 10; c.shadowOffsetY = 2; c.fillStyle = '#f4f4f2'; c.fillRect(X(0), Y(0), o.width_mm * bedV.s, o.height_mm * bedV.s); c.restore();
  if (SC.img) c.drawImage(SC.img, X(0), Y(0), o.width_mm * bedV.s, o.height_mm * bedV.s);
  if (SC.zoom) { const z = SC.zoom.area; c.drawImage(SC.zoom.img, X(z[0]), Y(z[1]), z[2] * bedV.s, z[3] * bedV.s); }
  else { c.fillStyle = '#7a8796'; c.font = '13px "Segoe UI", Tahoma, sans-serif'; c.textAlign = 'center'; c.fillText('Press “Preview whole bed” to see what is on the scanner', X(o.width_mm / 2), Y(o.height_mm / 2)); c.textAlign = 'left'; }
  const areas = SC.areas;
  if (areas.length) { c.save(); c.beginPath(); c.rect(X(0), Y(0), o.width_mm * bedV.s, o.height_mm * bedV.s); areas.forEach(a => c.rect(X(a[0]), Y(a[1]), a[2] * bedV.s, a[3] * bedV.s)); c.fillStyle = 'rgba(20,30,45,.35)'; c.fill('evenodd'); c.restore(); }
  areas.forEach((a, i) => {
    const col = COLORS[i % COLORS.length];
    c.save(); c.lineWidth = i === SC.sel ? 2.5 : 1.5; c.strokeStyle = col; c.setLineDash(i === SC.sel ? [] : [6, 4]); c.strokeRect(X(a[0]), Y(a[1]), a[2] * bedV.s, a[3] * bedV.s); c.setLineDash([]);
    const label = `${i + 1} · ${a[2].toFixed(0)} × ${a[3].toFixed(0)} mm`; c.font = '600 11px "Segoe UI", Tahoma, sans-serif'; const w = c.measureText(label).width + 10;
    c.fillStyle = col; c.fillRect(X(a[0]), Y(a[1]) - 17, w, 16); c.fillStyle = '#fff'; c.fillText(label, X(a[0]) + 5, Y(a[1]) - 5);
    if (i === SC.sel) [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(([cx, cy]) => { c.fillStyle = '#fff'; c.strokeStyle = '#000'; c.lineWidth = 1; c.fillRect(X(a[0] + cx * a[2]) - 4, Y(a[1] + cy * a[3]) - 4, 8, 8); c.strokeRect(X(a[0] + cx * a[2]) - 4, Y(a[1] + cy * a[3]) - 4, 8, 8); });
    c.restore();
  });
  if (SC.countdown) {
    const r2 = bedcv.parentElement.getBoundingClientRect(), cx = r2.width / 2, cy = r2.height / 2;
    c.save(); c.fillStyle = 'rgba(16,40,64,.55)'; c.beginPath(); c.roundRect(cx - 150, cy - 90, 300, 180, 14); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 2; c.stroke();
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = '600 72px "Segoe UI", Tahoma, sans-serif'; c.fillText(String(SC.countdown), cx, cy + 20);
    c.font = '15px "Segoe UI", Tahoma, sans-serif'; c.fillText('swap the page · Space: now · Esc: stop', cx, cy + 62); c.restore();
  }
  if (bedDrag?.box) { const b = bedDrag.box; c.save(); c.setLineDash([4, 3]); c.strokeStyle = '#000'; c.strokeRect(X(b[0]), Y(b[1]), b[2] * bedV.s, b[3] * bedV.s); c.fillStyle = 'rgba(51,153,255,.15)'; c.fillRect(X(b[0]), Y(b[1]), b[2] * bedV.s, b[3] * bedV.s); c.restore(); }
}
// ------------------------------------------------------------ componenti aggiuntivi
const ADD = { list: null, jobs: {}, err: {}, token: '', pct: {} };
async function renderAddons(refresh = true) {
  const main = $('#main');
  if (refresh || !ADD.list) ADD.list = await api.get('addons').catch(e => (status(e.message), []));
  if (S.view !== 'addons') return;
  main.innerHTML = '';
  const row = a => {
    const job = ADD.jobs[a.id];
    const pill = h('span', { class: 'pill ' + (a.ok ? 'ok' : 'no') }, a.ok ? (a.id === 'sam3' ? '✓ Found' : '✓ Installed') : 'Not installed');
    const pull = a.id.startsWith('pull:') || a.id.startsWith('matte:');
    const btn = job ? h('button', { class: 'btn', disabled: true }, (pull ? 'Downloading' : 'Installing') + (ADD.pct[a.id] != null ? ` ${Math.round(ADD.pct[a.id])}%` : '…'))
      : a.use && a.ok ? h('button', { class: 'btn' + (a.inuse ? '' : ' default'), disabled: a.inuse, onclick: async () => { S.settings = await api.post('settings', a.use); status(`${a.name} is now used for Text (OCR)`); renderAddons(); } }, a.inuse ? '✓ In use' : 'Use')
      : a.id === 'ollama' && a.ok ? null
      : a.id === 'ollama' && !a.blocked ? h('button', { class: 'btn default', onclick: () => installAddon('ollama') }, 'Install')
      : a.id === 'ollama' ? h('button', { class: 'btn default', onclick: () => api.post('open', { what: 'hfpage', url: a.link }) }, 'Get Ollama…')
      : a.id === 'sam3' || a.gated || (a.ok && a.id !== 'helpers') ? null
      : h('button', { class: 'btn' + (a.ok ? '' : ' default'), disabled: !!a.blocked, onclick: () => installAddon(a.id) }, a.ok ? 'Rebuild' : pull ? 'Download' : 'Install');
    return h('div', { class: 'addon' },
      h('div', { class: 'addon-main' },
        h('div', {}, h('b', {}, a.name), ' ', pill),
        h('div', {}, a.ok && a.path && a.id === 'sam3' ? 'Meta’s segmentation model.' : a.line),
        a.path ? h('div', { class: 'small muted' }, a.path) : h('code', { class: 'small muted' }, a.cmd),
        a.blocked ? h('div', { class: 'small warn' }, a.blocked) : null,
        ADD.err[a.id] ? h('div', { class: 'small warn' }, ADD.err[a.id]) : null,
        (a.id === 'sam3' || a.gated) && !a.ok ? h('div', { class: 'addon-steps' },
          h('div', {}, '1. ', h('a', { href: '#', onclick: e => { e.preventDefault(); api.post('open', a.id === 'sam3' ? { what: 'sam3page' } : { what: 'hfpage', url: a.link }); } }, 'Request access on Hugging Face'), a.id === 'sam3' ? ' (free account; Meta approves it).' : ' (free account; approved at once).'),
          h('div', {}, '2. ', h('a', { href: '#', onclick: e => { e.preventDefault(); api.post('open', { what: 'hftokens' }); } }, 'Create a read token'), ', paste it, download. Not stored.'),
          h('div', { class: 'row' }, h('input', { class: 'f', type: 'password', placeholder: 'hf_… (or leave empty after “hf auth login”)', value: ADD.token, oninput: e => { ADD.token = e.target.value; } }),
            job ? h('button', { class: 'btn', disabled: true }, 'Downloading…')
              : h('button', { class: 'btn default', onclick: () => installAddon(a.id, { token: ADD.token }) }, 'Download'))) : null),
      btn);
  };
  const groups = [['Tools', ADD.list.filter(a => !a.group)], ['SAM 3', ADD.list.filter(a => a.group === 'SAM 3')],
    ['Remove background', ADD.list.filter(a => a.group === 'Remove background')],
    ['Text (OCR)', ADD.list.filter(a => a.group === 'Text (OCR)')]];
  main.append(addressBar(null, null, 'Add-ons'), h('div', { style: { padding: '14px', overflow: 'auto', maxWidth: '780px' } },
    h('div', { class: 'muted', style: { marginBottom: '10px' } }, 'Optional. Cutting works without any of these.'),
    ...groups.map(([t, l], i) => h('div', { class: 'group', style: { margin: i ? '16px 0 0' : 0 } }, h('div', { class: 'gh' }, t), l.map(row)))));
}
async function installAddon(id, extra = {}) {
  delete ADD.err[id];
  const j = await api.post('jobs', { kind: 'install', what: id, ...extra });
  ADD.jobs[id] = j.id; renderAddons(false);
  for (;;) {
    await new Promise(r => setTimeout(r, 1000));
    const x = await api.get('job', { id: j.id });
    if (['queued', 'running'].includes(x.status)) {
      if (x.pct != null && Math.round(x.pct) !== Math.round(ADD.pct[id] ?? -1)) { ADD.pct[id] = x.pct; if (S.view === 'addons') renderAddons(false); }
      continue;
    }
    delete ADD.jobs[id]; delete ADD.pct[id];
    if (x.status !== 'done') ADD.err[id] = (x.log.filter(l => l.startsWith('ERROR')).pop() || 'Failed: see Jobs').replace(/^ERROR \w+: /, '');
    if (x.status === 'done') ADD.token = '';
    S.engines = await api.get('engines');
    status(x.status === 'done' ? 'Installed' : 'Install failed');
    return renderAddons();
  }
}
function renderScripts() {
  const main = $('#main'); main.innerHTML = '';
  const scripts = S.engines.filter(e => e.kind === 'script');
  main.append(addressBar(null, null, 'Scripts'), h('div', { style: { padding: '14px', overflow: 'auto', maxWidth: '760px' } },
    h('div', { class: 'group', style: { margin: 0 } }, h('div', { class: 'gh' }, 'Your engines'),
      scripts.length ? scripts.map(e => h('div', { class: 'row' }, svg(I.script), h('b', {}, e.name), h('span', { class: 'muted' }, e.note))) : h('div', { class: 'muted' }, 'None yet.'),
      h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: () => api.post('open', { what: 'scripts' }) }, 'Open scripts folder'), h('button', { class: 'btn', onclick: async () => { S.engines = await api.get('engines'); renderScripts(); } }, 'Refresh'))),
    h('div', { class: 'group', style: { margin: '16px 0 0' } }, h('div', { class: 'gh' }, 'Writing one'),
      h('div', {}, 'Each .py file in scripts/ becomes an engine. It needs one function:'),
      h('pre', { class: 'log', style: { background: '#f6f8fb', border: '1px solid #dde5ee', padding: '8px' } },
        "NAME = 'My cutter'\nNOTE = 'what it is good for'\n\ndef segment(rgb, ppm, params):\n    # rgb: HxWx3 uint8 scan, ppm: pixels per mm\n    # return a list of masks (HxW bool), one per sheet,\n    # or dicts {'mask': ..., 'holes': ...}\n    return [mask]"),
      h('div', { class: 'muted' }, 'It is reloaded on every run, so you can edit and press Detect again. See example_threshold.py.'))));
}

// ------------------------------------------------------------ Claude
// Chiedi: l'assistente locale (aiuto, veloce, su questo Mac) o Claude (sa anche fare lavori)
// ------------------------------------------------------------ Chiedi a Claude
// Claude Code nella cartella del progetto: risponde e fa lavori; riceve prima le sezioni d'aiuto che servono
const CHAT = { hist: [] };
function toggleChat(open, mode, q) {
  const d = $('#drawer');
  const want = open === true ? true : open === false ? false : !d.classList.contains('on');
  d.classList.toggle('on', want);
  if (!want) return;
  d.innerHTML = '';
  const log = h('div', { class: 'chatlog' });
  const inp = h('textarea', { rows: 2, class: 'f', onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } } });
  const cont = h('input', { type: 'checkbox', checked: true, title: 'Continue the same conversation' });
  const send = async (text) => {
    const m = (text ?? inp.value).trim(); if (!m) return; inp.value = '';
    log.append(h('div', { class: 'me' }, m));
    const out = h('div', { class: 'ai' }, h('div', { class: 'progress marquee', style: { width: '120px' } }, h('i')));
    log.append(out); log.scrollTop = 1e9;
    const j = await api.post('jobs', { kind: 'claude', message: m, rel: S.view === 'editor' ? S.rel : null, resume: cont.checked }).catch(e => ({ error: e.message }));
    if (j.error) { out.textContent = j.error; return; }
    pollJobs();
    const tick = async () => {
      const r = await api.get('job', { id: j.id }).catch(() => null); if (!r) return;
      const going = r.status === 'running' || r.status === 'queued';
      out.innerHTML = '';
      r.log.forEach(l => out.append(h('div', { class: l.startsWith('⚙') ? 'tool' : '' }, l)));
      if (going) { out.append(h('div', { class: 'progress marquee', style: { width: '120px', marginTop: '4px' } }, h('i'))); setTimeout(tick, 800); }
      log.scrollTop = 1e9;
    };
    tick();
  };
  inp.placeholder = 'Ask Claude, or give it a job…';
  log.append(h('div', { class: 'muted small' }, 'Claude Code runs in the project folder and can read this scan, its parts and the studio, and do jobs: “detect all scans in this series with SAM 3 and cut them”. For how things work, see Help (the Help menu, or ? in the search box).'));
  const box = h('div', { class: 'dlg' },
    h('div', { class: 'titlebar' }, h('svg', {}), h('div', { class: 'title' }, h('span', {}, 'Ask Claude')), h('div', { class: 'caption' }, h('span', { class: 'close', onclick: () => toggleChat(false) }, '✕'))),
    h('div', { class: 'content', style: { display: 'flex', flexDirection: 'column' } }, log,
      h('div', { class: 'chatin' }, inp, h('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px' } }, h('button', { class: 'btn default', onclick: () => send() }, 'Send'),
        h('label', { class: 'small' }, cont, ' continue')))));
  d.append(box);
  setTimeout(() => inp.focus(), 0);
  if (q) send(q);
}

// ------------------------------------------------------------ Aiuto (come la finestra Aiuto di Affinity)
// Una pagina in una scheda sua: indice dei capitoli a sinistra con la ricerca, l'articolo a destra.
const HELP = { chapters: null, cur: null, sec: null, q: '', hits: null };
async function openHelp(q) {
  HELP.q = q || ''; HELP.hits = null;
  const t = TABS.list.findIndex(x => x.loc === 'view:help');
  if (t >= 0 && t !== TABS.i) await switchTab(t);
  else if (S.view !== 'help') await newTab('view:help', { shiftKey: true });
  renderHelp();
}
// un argomento: id di sezione ("text/where-it-is-stored"), di capitolo, o un titolo; altrimenti si cerca
async function showHelpTopic(topic) {
  if (!HELP.chapters) HELP.chapters = await api.get('help').catch(() => []);
  const low = String(topic || '').toLowerCase();
  let ch = null, sec = null;
  for (const c of HELP.chapters) {
    if (c.id === topic || c.title.toLowerCase() === low) { ch = c; break; }
    const s = c.sections.find(x => x.id === topic || (x.title && x.title.toLowerCase() === low));
    if (s) { ch = c; sec = s.id; break; }
  }
  if (!ch && /shortcut/.test(low)) ch = HELP.chapters.find(c => c.id === 'shortcuts');   // il menu Aiuto del Mac
  if (!ch) return openHelp(topic);
  HELP.cur = ch.id; HELP.sec = sec; HELP.q = ''; HELP.hits = null;
  await openHelp(''); 
}
async function renderHelp() {
  if (S.view !== 'help') return;
  if (!HELP.chapters) HELP.chapters = await api.get('help').catch(() => []);
  if (HELP.q && !HELP.hits) HELP.hits = await api.get('help', { q: HELP.q }).catch(() => []);
  const main = $('#main'); main.innerHTML = '';
  const cur = HELP.chapters.find(c => c.id === HELP.cur) || HELP.chapters[0];
  if (!cur) return main.append(h('div', { class: 'empty' }, 'No help found.'));
  const words = HELP.q ? HELP.q.toLowerCase().split(/\s+/).filter(w => w.length > 2) : [];
  const mark = html => markWords(html, words);
  const show = (cid, sid) => { HELP.cur = cid; HELP.sec = sid || null; renderHelp(); };
  const search = h('input', { type: 'search', class: 'f', placeholder: 'Search the help', value: HELP.q, oninput: e => {
    clearTimeout(HELP.t); HELP.t = setTimeout(() => { HELP.q = e.target.value.trim(); HELP.hits = null; renderHelp().then(() => { const i = $('#helpq'); i?.focus(); i?.setSelectionRange(i.value.length, i.value.length); }); }, 250); } });
  search.id = 'helpq';
  const toc = h('div', { class: 'helptoc' });
  if (HELP.q) {
    toc.append(h('div', { class: 'small muted', style: { margin: '6px 2px' } }, HELP.hits?.length ? `${HELP.hits.length} result${HELP.hits.length > 1 ? 's' : ''}` : 'Nothing found. Try other words, or Ask Claude.'));
    (HELP.hits || []).forEach(x => toc.append(h('div', { class: 'hhit', onclick: () => show(x.id.split('/')[0], x.id.includes('/') ? x.id : null) },
      h('b', {}, x.title), h('div', { class: 'small muted' }, x.chapter), h('div', { class: 'small', html: mark(x.snippet.replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]))) }))));
  } else {
    HELP.chapters.forEach(c => {
      toc.append(h('div', { class: 'hch' + (c.id === cur.id ? ' on' : ''), onclick: () => show(c.id) }, c.title));
      if (c.id === cur.id) c.sections.filter(x => x.title).forEach(x => toc.append(h('div', { class: 'hsec' + (x.id === HELP.sec ? ' on' : ''), onclick: () => show(c.id, x.id) }, x.title)));
    });
  }
  const idx = HELP.chapters.indexOf(cur), prev = HELP.chapters[idx - 1], next = HELP.chapters[idx + 1];
  const art = h('div', { class: 'helpart' }, h('h1', {}, cur.title),
    ...cur.sections.map(x => h('section', { id: 'h-' + x.id.replace(/\W/g, '_') }, x.title ? h('h2', {}, x.title) : null, h('div', { class: 'mtext', html: mark(mdToHtml(x.md, null)) }))),
    h('div', { class: 'helpnav' }, prev ? h('a', { href: '#', onclick: e => { e.preventDefault(); show(prev.id); } }, '‹ ' + prev.title) : h('span'),
      next ? h('a', { href: '#', onclick: e => { e.preventDefault(); show(next.id); } }, next.title + ' ›') : h('span')));
  main.append(h('div', { class: 'helppage' }, h('div', { class: 'helpside' }, search, toc), art));
  if (HELP.sec) $('#h-' + HELP.sec.replace(/\W/g, '_'))?.scrollIntoView({ block: 'start' }); else art.scrollTop = 0;
  if (HELP.q && words.length) art.querySelector('mark')?.scrollIntoView({ block: 'center' });
}

// ------------------------------------------------------------ finestra (pywebview senza cornice)
// nell'app del Dock la finestra e' trasparente: fuori dalla cornice Vista non si disegna niente
if (window.__scanStudioApp || window.webkit?.messageHandlers?.studio) document.documentElement.classList.add('native');
$$('.caption [data-win]').forEach(el => el.addEventListener('click', () => {
  const a = window.pywebview?.api; const w = el.dataset.win;
  // nell'app del Dock (WebKit nativo): riduci nel Dock, ingrandisci, chiudi davvero
  const mac = window.webkit?.messageHandlers?.studio;
  if (mac) return mac.postMessage({ cmd: w });
  if (a) return a[w]?.();
  // in Chrome: ingrandisci = schermo intero, riduci = nascondi la finestra, chiudi = chiudi
  if (w === 'max') return document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  if (w === 'min') return api.post('open', { what: 'hide' });
  if (w === 'close') { flushSave().finally(() => window.close()); }
}));

// ------------------------------------------------------------ trascinare file nella finestra
// Su Tagli (la vista dei tagli, la cartella cut/ o la voce Tagli a sinistra): tagli portati da fuori.
// Ovunque altro: nuove fonti (nell'inbox, poi fra le fonti e nella libreria, come una scansione).
// dove si lascia cadere decide anche il contesto: su una serie (o la sua cartella, o dentro di essa) il file entra in
// quella serie con il suo nome e il numero dopo; su un posto, va in quel posto. Il nome originale resta nel suo arrivo
function dropTarget(e) {
  const node = e.target.closest?.('.node');
  const key = node?.dataset?.key || '';
  const seriesName = u => { const x = (LIB.seriesList || []).find(x => (x.uuid || 'none') === u); return x ? x.batch || x.name : null; };
  const placeName = u => (LIB.places || []).find(p => p.uuid === u)?.name || null;
  if (key === 'v:library-cutouts' || key === 'cut' || key.startsWith('cut/')) return { to: 'cuts' };
  if (key.startsWith('series:')) return { to: 'sources', series: seriesName(key.slice(7)) };
  if (key.startsWith('place:')) return { to: 'sources', place: key.slice(6), placeName: placeName(key.slice(6)) };
  if (/^originals\/[^/]+$/.test(key)) return { to: 'sources', series: key.split('/')[1] };
  if (node) return { to: 'sources' };
  if (S.view === 'library' && LIB.mode === 'cutouts') return { to: 'cuts' };
  if (S.view === 'gallery' && (S.dir || '').startsWith('cut')) return { to: 'cuts' };
  if (S.view === 'gallery' && /^originals\/[^/]+/.test(S.dir || '')) return { to: 'sources', series: S.dir.split('/')[1] };
  if (S.view === 'editor' && /^originals\/[^/]+/.test(S.rel || '')) return { to: 'sources', series: S.rel.split('/')[1] };
  if (S.view === 'library' && LIB.series) return { to: 'sources', series: seriesName(LIB.series) };
  if (S.view === 'library' && LIB.place) return { to: 'sources', place: LIB.place, placeName: placeName(LIB.place) };
  return { to: 'sources' };
}
let dropEl = null;
function dropHint(on, to) {
  if (!dropEl) { dropEl = h('div', { class: 'drophint' }); document.body.append(dropEl); }
  dropEl.textContent = to?.to === 'cuts' ? 'Drop to add as cuts' : to?.series ? `Drop to add to the series “${to.series}”` : to?.place ? `Drop to add as sources, kept in “${to.placeName || 'this place'}”` : 'Drop to add as sources';
  dropEl.classList.toggle('on', on);
}
document.addEventListener('dragover', e => {
  if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
  e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; dropHint(true, dropTarget(e));
});
document.addEventListener('dragleave', e => { if (!e.relatedTarget) dropHint(false); });
document.addEventListener('drop', async e => {
  if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
  e.preventDefault(); dropHint(false);
  const to = dropTarget(e), files = [...e.dataTransfer.files];
  if (files.length) addFiles(files, to);
});
async function addFiles(files, to) {
  let ok = 0; const bad = [];
  for (const [i, f] of files.entries()) {
    status(`Adding ${i + 1} of ${files.length}: ${f.name}…`, true);
    const r = await fetch(`/api/add_file?${qs({ to: to.to, name: f.name, ...(to.series ? { series: to.series } : {}) })}`, { method: 'POST', headers: { 'X-Studio': '1', 'Content-Type': 'application/octet-stream' }, body: f })
      .then(r => r.json()).catch(e => ({ error: e.message }));
    if (r.error) bad.push(r.error); else ok++;
  }
  let rels = [];
  if (to.to === 'sources' && ok) { status('Filing them among the sources…', true); rels = (await api.post('add_done', to.place ? { place: to.place } : {}).catch(() => ({ rels: [] }))).rels || []; }
  const t = await api.get('tree').catch(() => null); if (t) { S.tree = t.tree; renderNav(); }
  if (S.view === 'library') renderLibrary(); else if (S.view === 'gallery') refreshItems();
  status(`${ok} file${ok === 1 ? '' : 's'} added as ${to.to}${to.series ? ` in “${to.series}”` : ''}${to.place ? ` in “${to.placeName || 'the place'}”` : ''}${bad.length ? ` · ${bad.length} skipped: ${bad[0]}` : ''}`);
  if (to.to === 'sources' && rels.length === 1 && S.view !== 'editor') openScan(rels[0]);
  if (S.view === 'library') { await libPlaces(); renderNav(); }
}

// ------------------------------------------------------------ pannelli ridimensionabili
function applyPaneSizes() {
  $('#nav').style.width = (+store('navw') || 210) + 'px';
  $('#side').style.width = (+store('sidew') || 290) + 'px';
  // un pannello chiuso del tutto lascia posto all'immagine: resta una linguetta per riaprirlo
  for (const [pane, sp, key, open, shut] of [['#nav', '#split1', 'navhide', '›', '‹'], ['#side', '#split2', 'sidehide', '‹', '›']]) {
    const hid = store(key) === '1';
    $(pane).classList.toggle('hidden', hid); $(sp).classList.toggle('closed', hid);
    let tab = $(sp).querySelector('.paneflap');
    if (!tab) { tab = h('div', { class: 'paneflap', onpointerdown: e => e.stopPropagation(), onclick: e => { e.stopPropagation(); togglePane(key); } }); $(sp).append(tab); }
    tab.textContent = hid ? open : shut; tab.title = (hid ? 'Show' : 'Hide') + (key === 'navhide' ? ' the sidebar (⌥⌘1)' : ' the right pane (⌥⌘2)');
  }
  if (S.view === 'editor' && typeof resize === 'function' && cv) { resize(); draw(); }
}
function togglePane(key) { store(key, store(key) === '1' ? '' : '1'); applyPaneSizes(); }
function splitter(el, key, sign, min, max) {
  el.addEventListener('pointerdown', e => {
    el.setPointerCapture(e.pointerId); el.classList.add('on');
    const pane = $(key === 'navw' ? '#nav' : '#side'), w0 = pane.getBoundingClientRect().width, x0 = e.clientX;
    const move = ev => { const w = Math.max(min, Math.min(max, w0 + sign * (ev.clientX - x0))); pane.style.width = w + 'px'; store(key, Math.round(w)); };
    const up = () => { el.classList.remove('on'); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up);
  });
  el.addEventListener('dblclick', () => { store(key, ''); applyPaneSizes(); });
}
applyPaneSizes();
splitter($('#split1'), 'navw', 1, 140, 480);
splitter($('#split2'), 'sidew', -1, 220, 620);

// ------------------------------------------------------------ promemoria IT8 (ogni 90 giorni, rimandabile)
async function it8Reminder() {
  const s = S.settings, day = 86400, now = Date.now() / 1000;
  if (!s.it8_remind) return;
  if (!s.it8_last) { S.settings = await api.post('settings', { it8_last: now }); return; }   // si comincia a contare oggi
  if (now < s.it8_last + (s.it8_days || 90) * day || now < (s.it8_snooze || 0)) return;
  const since = Math.round((now - s.it8_last) / day);
  const c = await choose('Colour calibration', 'Time to recalibrate the scanner colours?',
    `The last IT8 calibration (or the start of the count) was ${since} days ago. Scanner lamps and sensors drift slowly; recalibrating every ${s.it8_days || 90} days keeps colours accurate. You need the IT8.7/2 chart and about five minutes.`,
    [['snooze', 'Remind me in 2 weeks', true], ['done', 'I calibrated today'], ['off', 'Turn off reminders']]);
  if (c === 'snooze') S.settings = await api.post('settings', { it8_snooze: now + 14 * day });
  if (c === 'done') S.settings = await api.post('settings', { it8_last: now, it8_snooze: 0 });
  if (c === 'off') { S.settings = await api.post('settings', { it8_remind: false }); status('IT8 reminders off (Settings › Colour calibration)'); }
}

// anteprima (--dev): il codice cambia -> la pagina si ricarica da sola, salvando prima i ritocchi
(function devReload() {
  let first = null;
  const tick = async () => {
    const p = await api.get('ping').catch(() => null);
    if (p && !p.dev) return;                                 // l'app di tutti i giorni: niente
    if (p?.build) { if (first === null) first = p.build; else if (p.build !== first) { try { await flushSave(); } catch (e) {} return location.reload(); } }
    setTimeout(tick, 1500);
  };
  setTimeout(tick, 1500);
})();

// ------------------------------------------------------------ avvio
(async function init() {
  renderCmdbar(); renderNavbar();
  const [t, engines, settings] = await Promise.all([api.get('tree'), api.get('engines'), api.get('settings')]);
  libPlaces().then(renderNav); seriesListFresh().then(toCutFresh).then(renderNav);
  api.get('ping').then(p => { S.version = p.version; renderNav(); }).catch(() => {});
  S.root = t.root; S.tree = t.tree; S.engines = engines; S.settings = settings;
  renderNav();
  const hash = decodeURIComponent(location.hash.slice(1));
  let saved = null; try { saved = JSON.parse(store('tabs') || 'null'); } catch (e) {}
  TABS.list = (saved?.list || []).filter(Boolean).map(loc => ({ loc, back: [], fwd: [] }));
  TABS.i = Math.min(Math.max(0, saved?.i || 0), Math.max(0, TABS.list.length - 1));
  if (hash) {
    // un indirizzo con la scansione (screenshot, link): in una scheda sua
    const loc = 'scan:' + hash, j = TABS.list.findIndex(t => t.loc === loc);
    if (j >= 0) TABS.i = j; else { TABS.list.push({ loc, back: [], fwd: [] }); TABS.i = TABS.list.length - 1; }
  }
  if (!TABS.list.length) TABS.list = [{ loc: 'dir:originals', back: [], fwd: [] }];
  renderTabs();
  const loc = TABS.list[TABS.i].loc;
  if (loc.startsWith('scan:')) { S.dir = loc.slice(5).split('/').slice(0, -1).join('/'); S.items = await api.get('list', { dir: S.dir }).catch(() => []); }
  goLoc(loc).catch(() => openDir('originals'));
  pollJobs();
  setTimeout(it8Reminder, 2500);
  setInterval(async () => { const t = await api.get('tree').catch(() => null); if (t && JSON.stringify(t.tree) !== JSON.stringify(S.tree)) { S.tree = t.tree; await seriesListFresh(); await toCutFresh(); renderNav(); if (S.view === 'gallery') refreshItems(); } }, 5000);
})();

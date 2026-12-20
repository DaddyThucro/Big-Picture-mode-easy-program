// Boot Videos — renderer
const $ = (id) => document.getElementById(id);
const api = window.bv;

let state = null;
let mode = 'library';
let items = [];          // focusable cards: {kind:'default'|'lib'|'dl'|'web', v, el}
let focusIdx = 0;
const lastFocus = { library: null, browse: null };
let muted = true;
let busy = false;
const meta = new Map();  // file/url -> {w,h,dur}

const browse = { posts: null, list: [], shown: 0, q: '', sort: 'downloads', dev: 'all', loading: false, error: null, time: 0 };
const PAGE = 48;

// ---------- helpers ----------
const fmtDur = (s) => (!s || !isFinite(s) ? '' : s < 60 ? `${Math.round(s)}s` : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`);
const fmtSize = (b) => (b > 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.round(b / 1e3) + ' KB');
const fmtNum = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(n >= 1e4 ? 0 : 1) + 'k' : String(n));
const is169 = (m) => m && m.w && Math.abs(m.w / m.h - 16 / 9) < 0.02;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const keyOf = (it) => (it ? (it.kind === 'web' ? 'web:' + it.v.id : it.v ? it.v.file : it.kind) : null);
const isTV = (p) => (p.devices || []).includes('steam_machine');

function toast(msg, kind = '') {
  const t = document.createElement('div');
  t.className = 'toast ' + kind;
  t.innerHTML = `<span class="ic">${kind === 'bad' ? '!' : kind === 'good' ? '✓' : 'i'}</span><span>${esc(msg)}</span>`;
  $('toasts').appendChild(t);
  setTimeout(() => { t.style.transition = 'opacity .4s'; t.style.opacity = 0; setTimeout(() => t.remove(), 400); }, 3800);
}
const isActive = (v) => state.active.exists && state.active.file === v.file;
const libFileFor = (post) => state.downloaded && state.downloaded[post.id];
const libItemFor = (post) => { const f = libFileFor(post); return f && state.library.find((v) => v.file === f); };

// ---------- cards ----------
function cardHTML(kind, v) {
  if (kind === 'default') {
    const live = !state.active.exists && !state.shuffle;
    return `<div class="thumb"><div class="default-thumb"><div class="steam-tile"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z"/></svg></div></div>
      ${live ? '<span class="badge live">At startup</span>' : ''}</div>
      <div class="card-body"><div class="card-title">Steam default</div><div class="card-sub">No custom video</div></div>`;
  }
  if (kind === 'shuffle') {
    return `<div class="thumb"><div class="shuffle-thumb"><div class="steam-tile"><svg viewBox="0 0 24 24"><path d="M17 3l4 4-4 4V8h-2.6l-3 4 3 4H17v-3l4 4-4 4v-3h-3.6l-3.4-4.5L6.6 18H3v-2h2.6l3-4-3-4H3V6h3.6L10 10.5 13.4 6H17z"/></svg></div></div>
      ${state.shuffle ? '<span class="badge live">On</span>' : ''}</div>
      <div class="card-body"><div class="card-title">Shuffle</div><div class="card-sub">${state.shuffle ? 'A new video every time' : 'Random video every time'}</div></div>`;
  }
  if (kind === 'web') {
    const have = libItemFor(v);
    const live = have && isActive(have);
    return `<div class="thumb"><img src="${esc(v.thumb)}" loading="lazy" alt="" onerror="this.style.opacity=0">
        ${live ? '<span class="badge live">At startup</span>' : have ? '<span class="badge have">In library</span>' : ''}
        ${isTV(v) ? '<span class="badge tv">TV</span>' : ''}
        <span class="dur">${fmtDur(v.dur)}</span></div>
      <div class="card-body"><div class="card-title" title="${esc(v.title)}">${esc(v.title)}</div>
        <div class="card-sub stats"><span>⬇ ${fmtNum(v.downloads)}</span><span>♥ ${fmtNum(v.likes)}</span><span>${esc(v.author || '')}</span></div></div>`;
  }
  const m = meta.get(v.file);
  const live = kind === 'lib' && isActive(v);
  const warn = m && !is169(m);
  return `<div class="thumb"><video src="${v.url}" preload="metadata" muted></video>
      ${live ? '<span class="badge live">At startup</span>' : kind === 'dl' ? '<span class="badge new">New</span>' : ''}
      ${warn ? '<span class="badge warn">Not 16:9</span>' : ''}
      <span class="dur">${m ? fmtDur(m.dur) : ''}</span></div>
    <div class="card-body"><div class="card-title" title="${esc(v.name)}">${esc(v.name)}</div>
      <div class="card-sub">${m ? `${m.w}×${m.h} · ` : ''}${fmtSize(v.size)}</div></div>`;
}

function makeCard(grid, kind, v) {
  const el = document.createElement('button');
  el.className = 'card';
  el.innerHTML = cardHTML(kind, v);
  const idx = items.length;
  items.push({ kind, v, el });
  el.addEventListener('click', () => setFocus(idx, false));
  el.addEventListener('dblclick', () => primary());
  const vid = el.querySelector('video');
  if (vid) vid.addEventListener('loadedmetadata', () => {
    try { vid.currentTime = Math.min(1.5, (vid.duration || 3) / 3); } catch {}
    if (!meta.has(v.file)) { meta.set(v.file, { w: vid.videoWidth, h: vid.videoHeight, dur: vid.duration }); refreshCard(idx); if (idx === focusIdx) showHero(); }
  }, { once: true });
  grid.appendChild(el);
}

function refreshCard(idx) {
  const it = items[idx];
  if (!it || it.kind === 'web') return;
  const tmp = document.createElement('div');
  tmp.innerHTML = cardHTML(it.kind, it.v);
  it.el.querySelector('.card-body').replaceWith(tmp.querySelector('.card-body'));
  it.el.querySelectorAll('.thumb .badge, .thumb .dur').forEach((n) => n.remove());
  tmp.querySelectorAll('.thumb .badge, .thumb .dur').forEach((n) => it.el.querySelector('.thumb').appendChild(n));
}

// ---------- rendering ----------
function render(keepKey) {
  document.body.dataset.mode = mode;
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.mode === mode));
  const prev = keepKey !== undefined ? keepKey : keyOf(items[focusIdx]);
  items = [];
  $('libGrid').innerHTML = ''; $('dlGrid').innerHTML = ''; $('webGrid').innerHTML = '';

  if (mode === 'library') {
    makeCard($('libGrid'), 'default');
    makeCard($('libGrid'), 'shuffle');
    state.library.forEach((v) => makeCard($('libGrid'), 'lib', v));
    state.downloads.forEach((v) => makeCard($('dlGrid'), 'dl', v));
    $('libCount').textContent = `${state.library.length} video${state.library.length === 1 ? '' : 's'}`;
    $('dlCount').textContent = state.downloads.length ? `${state.downloads.length} found in ${state.downloadsDir}` : '';
    $('dlShelf').style.display = state.downloads.length ? '' : 'none';
  } else {
    renderBrowseGrid();
  }

  const activeV = state.library.find(isActive);
  $('nowName').textContent = state.shuffle ? `Shuffle${activeV ? ' · ' + activeV.name : ''}` : !state.active.exists ? 'Steam default' : activeV ? activeV.name : 'A custom video (not in library)';
  $('steamLabel').textContent = state.inSteam ? 'In Steam ✓' : 'Add to Steam';
  $('btnSteam').classList.toggle('in-steam', !!state.inSteam);

  let i = items.findIndex((it) => keyOf(it) === prev);
  if (i < 0 && mode === 'library') i = Math.max(0, items.findIndex((it) => it.v && isActive(it.v)));
  setFocus(Math.max(0, i), false);
}

function applyBrowseFilter() {
  const q = browse.q.trim().toLowerCase();
  const words = q.split(/\s+/).filter(Boolean);
  let list = browse.posts || [];
  if (browse.dev === 'tv') list = list.filter(isTV);
  if (words.length) list = list.filter((p) => { const hay = (p.title + ' ' + (p.author || '') + ' ' + p.content).toLowerCase(); return words.every((w) => hay.includes(w)); });
  const by = browse.sort === 'likes' ? (a, b) => b.likes - a.likes : browse.sort === 'new' ? (a, b) => (b.created || '').localeCompare(a.created || '') : (a, b) => b.downloads - a.downloads;
  browse.list = [...list].sort(by);
  browse.shown = PAGE;
}

function renderBrowseGrid() {
  const grid = $('webGrid');
  if (browse.loading && !browse.posts) {
    grid.innerHTML = '<div class="loading-note"><div class="spinner"></div>Loading videos from steamdeckrepo.com…</div>';
    $('browseCount').textContent = ''; $('browseMore').textContent = '';
    return;
  }
  if (browse.error && !browse.posts) {
    grid.innerHTML = `<div class="loading-note">⚠ ${esc(browse.error)}</div>`;
    return;
  }
  const show = browse.list.slice(0, browse.shown);
  show.forEach((p) => makeCard(grid, 'web', p));
  $('browseTitle').textContent = browse.q ? `Results for “${browse.q}”` : browse.sort === 'new' ? 'Newest uploads' : browse.sort === 'likes' ? 'Most liked' : 'Most popular';
  $('browseCount').textContent = `${browse.list.length.toLocaleString()} video${browse.list.length === 1 ? '' : 's'}`;
  $('browseMore').textContent = browse.list.length > browse.shown ? 'Keep going down to load more' : browse.list.length ? 'That\'s everything' : 'Nothing found — try another word';
}

function appendBrowse() {
  if (mode !== 'browse' || browse.shown >= browse.list.length) return;
  const start = browse.shown;
  browse.shown += PAGE;
  browse.list.slice(start, browse.shown).forEach((p) => makeCard($('webGrid'), 'web', p));
  $('browseMore').textContent = browse.list.length > browse.shown ? 'Keep going down to load more' : 'That\'s everything';
}

async function loadBrowse(force = false) {
  if (browse.loading) return;
  browse.loading = true; browse.error = null;
  if (mode === 'browse') render();
  try {
    const r = await api.browseList(force);
    browse.posts = r.posts; browse.time = r.time;
    if (r.warning) toast(r.warning);
    if (force && !r.cached) toast(`Updated — ${r.posts.length.toLocaleString()} videos`, 'good');
    applyBrowseFilter();
  } catch (e) { browse.error = String(e.message || e); }
  browse.loading = false;
  if (mode === 'browse') render(null);
}

// ---------- hero ----------
let heroKey = null;
function playHero(key, src) {
  const hv = $('heroVideo');
  if (heroKey === key) return;
  heroKey = key;
  hv.src = src; hv.muted = muted; hv.play().catch(() => {});
}

function showHero() {
  if (picker.open || trim.open) return;
  const it = items[focusIdx];
  const screen = $('screen'), hv = $('heroVideo');
  const chips = [];
  let desc = '', kicker = '', title = '', btns = [];

  if (!it) {
    screen.classList.add('empty'); hv.pause(); heroKey = null;
    $('kicker').textContent = mode === 'browse' ? 'Browse' : ''; $('title').textContent = mode === 'browse' ? 'steamdeckrepo.com' : '';
    $('chips').innerHTML = ''; $('desc').textContent = mode === 'browse' ? 'Thousands of fan-made boot videos. Search for a game, show or console.' : ''; $('actions').innerHTML = '';
    return;
  }

  if (it.kind === 'default') {
    screen.classList.add('empty');
    hv.pause(); hv.removeAttribute('src'); hv.load(); heroKey = null;
    kicker = 'Built in'; title = 'Steam default';
    desc = 'Removes your custom video, so Big Picture plays Steam\'s own startup movie — or the one picked under Settings → Customization.';
    if (!state.active.exists) chips.push('<span class="chip live">At startup</span>');
    btns.push(!state.active.exists ? '<button class="btn done" disabled>✓ In use</button>' : '<button class="btn primary" data-act="primary"><i class="g a">A</i>Use Steam default</button>');
  } else if (it.kind === 'shuffle') {
    screen.classList.add('empty');
    hv.pause(); hv.removeAttribute('src'); hv.load(); heroKey = null;
    kicker = 'Mix it up'; title = 'Shuffle';
    const n = state.library.length;
    const cur = state.library.find(isActive);
    desc = 'Plays a different video from your library each time Big Picture opens. A tiny helper starts with Windows and picks the next one right after each start.';
    if (state.shuffle) chips.push('<span class="chip live">On</span>');
    chips.push(`<span class="chip">${n} video${n === 1 ? '' : 's'} in the mix</span>`);
    if (state.shuffle && cur) chips.push(`<span class="chip">Next up: ${esc(cur.name)}</span>`);
    if (state.shuffle) btns.push('<button class="btn primary" data-act="shufflenow"><i class="g a">A</i>Pick another now</button>', '<button class="btn" data-act="shuffleoff">Turn off</button>');
    else btns.push(`<button class="btn primary" data-act="primary"${n < 2 ? ' disabled' : ''}><i class="g a">A</i>Turn on shuffle</button>`);
    if (n < 2) desc += ' Add at least 2 videos to your library first.';
  } else if (it.kind === 'web') {
    const p = it.v;
    screen.classList.remove('empty');
    playHero('web:' + p.id, p.video);
    const m = meta.get('web:' + p.id);
    const have = libItemFor(p);
    kicker = 'steamdeckrepo.com · by ' + (p.author || 'unknown');
    title = p.title;
    if (have && isActive(have)) chips.push('<span class="chip live">At startup</span>');
    else if (have) chips.push('<span class="chip good">In your library</span>');
    if (m) chips.push(`<span class="chip">${m.w}×${m.h}</span>`);
    chips.push(`<span class="chip">${fmtDur(p.dur || (m && m.dur))}</span>`);
    if (m) chips.push(is169(m) ? '<span class="chip good">16:9 · fills Steam\'s box</span>' : '<span class="chip warn">Not 16:9 · can fix after download</span>');
    else if (isTV(p)) chips.push('<span class="chip good">Made for TV (16:9)</span>');
    chips.push(`<span class="chip">⬇ ${fmtNum(p.downloads)}</span>`, `<span class="chip">♥ ${fmtNum(p.likes)}</span>`);
    desc = (p.content || '').replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim().slice(0, 220) || 'A fan-made boot video from steamdeckrepo.com.';
    if (have) {
      btns.push(isActive(have) ? '<button class="btn done" disabled>✓ At startup</button>' : '<button class="btn primary" data-act="primary"><i class="g a">A</i>Set as startup video</button>');
    } else {
      btns.push('<button class="btn primary" data-act="primary"><i class="g a">A</i>Download & use at startup</button>',
        '<button class="btn" data-act="save"><i class="g x">X</i>Just download</button>');
    }
    btns.push('<button class="btn" data-act="page">Open page</button>');
  } else {
    screen.classList.remove('empty');
    playHero(it.v.file, it.v.url);
    const m = meta.get(it.v.file);
    title = it.v.name;
    kicker = it.kind === 'dl' ? 'New in Downloads' : 'Library';
    if (it.kind === 'lib' && isActive(it.v)) chips.push('<span class="chip live">At startup</span>');
    if (m) {
      chips.push(`<span class="chip">${m.w}×${m.h}</span>`, `<span class="chip">${fmtDur(m.dur)}</span>`);
      chips.push(is169(m) ? '<span class="chip good">16:9 · fills Steam\'s box</span>' : '<span class="chip warn">Not 16:9 · will look squished</span>');
      if (m.dur > 30) chips.push('<span class="chip warn">Long for a startup video</span>');
    }
    if (it.kind === 'lib') chips.push(`<span class="chip">Format: ${FORMAT_NAMES[it.v.format] || 'Original'}</span>`);
    if (it.kind === 'lib' && it.v.trim && (it.v.trim.start > 0.01 || it.v.trim.end != null)) chips.push(`<span class="chip">✂ Trimmed ${it.v.trim.start.toFixed(1)}s – ${it.v.trim.end != null ? it.v.trim.end.toFixed(1) + 's' : 'end'}</span>`);
    chips.push(`<span class="chip">${fmtSize(it.v.size)}</span>`);
    if (it.kind === 'dl') {
      desc = 'Found in your Downloads. Add it to your library to use it.';
      btns.push('<button class="btn primary" data-act="primary"><i class="g a">A</i>Add to library</button>', '<button class="btn" data-act="dismiss">Hide</button>');
    } else {
      desc = m && !is169(m)
        ? 'Steam stretches startup videos to 16:9, so this one will look squished. Press "Edit" to pick how it should fill the screen.'
        : 'The preview shows it the way Steam does. Black bars, wrong shape or too long? Press "Edit" to fit or trim it.';
      btns.push(isActive(it.v) ? '<button class="btn done" disabled>✓ At startup</button>' : '<button class="btn primary" data-act="primary"><i class="g a">A</i>Set as startup video</button>');
      btns.push('<button class="btn" data-act="fit"><i class="g x">X</i>Edit</button>', '<button class="btn danger" data-act="remove">Remove</button>');
    }
  }
  $('kicker').textContent = kicker;
  $('title').textContent = title;
  $('chips').innerHTML = chips.join('');
  $('desc').textContent = desc;
  $('actions').innerHTML = btns.join('');
  $('actions').querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => {
    const a = b.dataset.act;
    if (a === 'primary') primary(); else if (a === 'fit' || a === 'save') secondary(); else if (a === 'remove') remove(); else if (a === 'dismiss') dismiss();
    else if (a === 'shufflenow') primary(); else if (a === 'shuffleoff') guard(async () => { state = await api.setShuffle(false); render(); toast('Shuffle is off — the current video stays'); });
    else if (a === 'page') api.openExternal(it.v.url);
  }));

  const webHave = it.kind === 'web' && libItemFor(it.v);
  $('hintA').textContent = it.kind === 'dl' ? 'Add to library' : it.kind === 'default' ? 'Use Steam default' : it.kind === 'shuffle' ? (state.shuffle ? 'Pick another' : 'Turn on shuffle') : it.kind === 'web' && !webHave ? 'Download & use' : 'Set as startup';
  $('hintX').textContent = it.kind === 'web' ? 'Just download' : 'Edit (fit / trim)';
  $('hintXWrap').style.display = it.kind === 'lib' || (it.kind === 'web' && !webHave) ? '' : 'none';
}

$('heroVideo').addEventListener('loadedmetadata', () => {
  const hv = $('heroVideo');
  if (heroKey && heroKey.startsWith('web:') && !meta.has(heroKey)) { meta.set(heroKey, { w: hv.videoWidth, h: hv.videoHeight, dur: hv.duration }); showHero(); }
});

function setFocus(i, scroll = true) {
  if (!items.length) { focusIdx = 0; showHero(); return; }
  focusIdx = Math.max(0, Math.min(items.length - 1, i));
  items.forEach((it, j) => it.el.classList.toggle('focus', j === focusIdx));
  if (scroll) items[focusIdx].el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  if (mode === 'browse' && focusIdx > items.length - 10) appendBrowse();
  showHero();
}

function switchMode(m) {
  if (m === mode) return;
  lastFocus[mode] = keyOf(items[focusIdx]);
  mode = m;
  $('shelves').scrollTop = 0;
  if (mode === 'browse' && !browse.posts && !browse.loading) loadBrowse();
  render(lastFocus[mode]);
}

// ---------- actions ----------
async function guard(fn) {
  if (busy) return;
  busy = true;
  try { await fn(); } catch (e) { toast(String(e.message || e).split('\n')[0].slice(0, 180), 'bad'); }
  busy = false;
}

function showModal(t, text, sub = '') {
  $('modalTitle').textContent = t; $('modalText').textContent = text;
  $('modalBar').style.width = '0%'; $('modalPct').textContent = sub;
  $('modal').classList.add('show');
}
const hideModal = () => $('modal').classList.remove('show');

async function downloadPost(p) {
  showModal('Downloading…', p.title, 'Starting…');
  try { const r = await api.browseDownload(p); state = r.state; return r.file; } finally { hideModal(); }
}

function primary() {
  const it = items[focusIdx];
  if (!it) return;
  guard(async () => {
    if (it.kind === 'shuffle') {
      if (state.library.length < 2) return toast('Add at least 2 videos to your library first');
      if (!state.shuffle) { state = await api.setShuffle(true); render(); toast('Shuffle is on — a different video each time Big Picture opens', 'good'); }
      else { state = await api.shuffleNow(); render(); const c = state.library.find(isActive); toast(`Next up: ${c ? c.name : 'a new video'}`, 'good'); }
      return;
    }
    if (it.kind === 'default') {
      if (!state.active.exists && !state.shuffle) return;
      state = await api.setDefault(); render(); toast('Big Picture will use Steam\'s default video', 'good');
    } else if (it.kind === 'dl') {
      const r = await api.addFromDownloads(it.v.file); state = r.state; render(r.added); toast(`Added "${it.v.name}" to your library`, 'good');
    } else if (it.kind === 'web') {
      const had = libFileFor(it.v);
      let file = had || await downloadPost(it.v);
      const m = meta.get('web:' + it.v.id);
      if (!had && m && !is169(m)) await applyFormat(file, it.v.title, 'fill');   // not 16:9 → fill the screen so it isn't squished
      const v = state.library.find((x) => x.file === file);
      if (v && isActive(v) && !state.shuffle) return;
      state = await api.setActive(file); render(); toast(`"${it.v.title}" will play when Big Picture starts`, 'good');
    } else {
      if (isActive(it.v) && !state.shuffle) return;
      state = await api.setActive(it.v.file); render(); toast(`"${it.v.name}" will play when Big Picture starts`, 'good');
    }
  });
}

function secondary() {
  const it = items[focusIdx];
  if (!it) return;
  if (it.kind === 'lib') return openPicker();
  if (it.kind === 'web' && !libFileFor(it.v)) return guard(async () => { await downloadPost(it.v); render(); toast(`Saved "${it.v.title}" to your library`, 'good'); });
}

// ---------- format picker ----------
const FORMAT_NAMES = { fill: 'Fill screen', fit: 'Show everything', original: 'Original' };
const FORMATS = ['fill', 'fit', 'original', 'trim'];
const NOPT = FORMATS.length;
const picker = { open: false, idx: 0, item: null };

function releaseFile(file) {
  // stop every <video> using this file so Windows lets us replace it
  const hv = $('heroVideo');
  if (heroKey === file) { hv.pause(); hv.removeAttribute('src'); hv.load(); heroKey = null; }
  items.forEach((it) => { if (it.v && it.v.file === file) { const v = it.el.querySelector('video'); if (v) { v.removeAttribute('src'); v.load(); } } });
}

function pickerPreview() {
  const scr = $('screen');
  scr.classList.remove('pv-fill', 'pv-fit', 'pv-original');
  if (FORMATS[picker.idx] !== 'trim') scr.classList.add('pv-' + FORMATS[picker.idx]);
  document.querySelectorAll('.fmt').forEach((b, i) => b.classList.toggle('focus', i === picker.idx));
}

function openPicker() {
  const it = items[focusIdx];
  if (!it || it.kind !== 'lib' || busy) return;
  picker.open = true; picker.item = it;
  picker.idx = Math.max(0, FORMATS.indexOf(it.v.format === 'original' ? 'fill' : it.v.format));
  document.querySelectorAll('.fmt').forEach((b) => {
    b.querySelector('.cur')?.remove();
    if (b.dataset.mode === (it.v.format || 'original')) b.insertAdjacentHTML('afterbegin', '<span class="cur">● Now</span>');
  });
  // preview the untouched original, so every choice shows what it would really do
  const src = it.v.origUrl || it.v.url;
  heroKey = 'picker'; const hv = $('heroVideo'); hv.src = src; hv.muted = muted; hv.play().catch(() => {});
  $('picker').classList.add('show');
  pickerPreview();
}

function closePicker() {
  picker.open = false;
  $('picker').classList.remove('show');
  $('screen').classList.remove('pv-fill', 'pv-fit', 'pv-original');
  heroKey = null; showHero();
}

function applyPicker() {
  const it = picker.item, mode = FORMATS[picker.idx];
  closePicker();
  if (!it) return;
  if (mode === 'trim') return openTrim(it);
  if (mode === (it.v.format || 'original')) return toast(`Already using "${FORMAT_NAMES[mode]}"`);
  guard(() => applyFormat(it.v.file, it.v.name, mode));
}

async function applyFormat(file, name, mode) {
  releaseFile(file);
  showModal(mode === 'original' ? 'Restoring original…' : `Making it "${FORMAT_NAMES[mode]}"…`, name, mode === 'original' ? '' : 'Checking the video…');
  try {
    const r = await api.setEdit(file, { format: mode });
    meta.delete(file);
    state = r.state;
    render(file);
    toast(mode === 'original' ? 'Back to the original video' : `Done — "${FORMAT_NAMES[mode]}"${r.info.barsRemoved ? ', black bars removed' : ''}`, 'good');
    return r;
  } finally { hideModal(); }
}

document.querySelectorAll('.fmt').forEach((b, i) => {
  b.addEventListener('mouseenter', () => { picker.idx = i; pickerPreview(); });
  b.addEventListener('click', () => { picker.idx = i; pickerPreview(); applyPicker(); });
});
$('picker').addEventListener('click', (e) => { if (e.target === $('picker')) closePicker(); });

// ---------- trim ----------
const trim = { open: false, item: null, dur: 0, start: 0, end: 0, active: 'start' };
const fmtT = (t) => t.toFixed(1) + 's';

function openTrim(it) {
  trim.open = true; trim.item = it; trim.active = 'start';
  trim.start = (it.v.trim && it.v.trim.start) || 0;
  trim.end = it.v.trim && it.v.trim.end != null ? it.v.trim.end : null;
  trim.dur = 0;
  const hv = $('heroVideo');
  heroKey = 'trim'; hv.src = it.v.origUrl || it.v.url; hv.muted = muted; hv.loop = false;
  hv.onloadedmetadata = () => {
    trim.dur = hv.duration || 0;
    if (trim.end == null || trim.end > trim.dur) trim.end = trim.dur;
    hv.currentTime = trim.start; hv.play().catch(() => {});
    drawTrim();
  };
  $('trimmer').classList.add('show');
  drawTrim();
}

function closeTrim() {
  trim.open = false;
  const hv = $('heroVideo'); hv.onloadedmetadata = null; hv.loop = true;
  $('trimmer').classList.remove('show');
  heroKey = null; showHero();
}

function drawTrim() {
  const d = trim.dur || 1;
  const a = (trim.start / d) * 100, b = ((trim.end ?? d) / d) * 100;
  $('hStart').style.left = a + '%'; $('hEnd').style.left = b + '%';
  $('tlRange').style.left = a + '%'; $('tlRange').style.width = Math.max(0, b - a) + '%';
  $('lStart').textContent = fmtT(trim.start); $('lEnd').textContent = fmtT(trim.end ?? d);
  $('hStart').classList.toggle('on', trim.active === 'start'); $('hEnd').classList.toggle('on', trim.active === 'end');
  $('tLen').textContent = fmtT(Math.max(0, (trim.end ?? d) - trim.start));
  $('tTotal').textContent = trim.dur ? `Full video: ${fmtT(trim.dur)}` : 'Loading…';
}

function nudgeTrim(delta) {
  if (!trim.dur) return;
  const hv = $('heroVideo');
  if (trim.active === 'start') { trim.start = Math.max(0, Math.min(trim.end - 0.5, +(trim.start + delta).toFixed(2))); hv.currentTime = trim.start; }
  else { trim.end = Math.min(trim.dur, Math.max(trim.start + 0.5, +(trim.end + delta).toFixed(2))); hv.currentTime = Math.max(trim.start, trim.end - 1.5); }
  drawTrim();
}

function resetTrim() { if (!trim.dur) return; trim.start = 0; trim.end = trim.dur; $('heroVideo').currentTime = 0; drawTrim(); }

function saveTrim() {
  const it = trim.item, start = trim.start, end = trim.end >= trim.dur - 0.05 ? null : trim.end;
  closeTrim();
  if (!it) return;
  guard(async () => {
    releaseFile(it.v.file);
    showModal('Trimming…', it.v.name, 'Starting…');
    try {
      const r = await api.setEdit(it.v.file, { start, end });
      meta.delete(it.v.file); state = r.state; render(it.v.file);
      toast(end == null && start < 0.01 ? 'Back to the full length' : `Trimmed to ${fmtT((end ?? trim.dur) - start)}`, 'good');
    } finally { hideModal(); }
  });
}

// loop the picked part while trimming
$('heroVideo').addEventListener('timeupdate', () => {
  if (!trim.open || !trim.dur) return;
  const hv = $('heroVideo');
  if (hv.currentTime >= (trim.end ?? trim.dur) - 0.04 || hv.currentTime < trim.start - 0.25) { hv.currentTime = trim.start; hv.play().catch(() => {}); }
  $('tlPlay').style.left = (hv.currentTime / trim.dur) * 100 + '%';
});
$('heroVideo').addEventListener('ended', () => { if (trim.open) { $('heroVideo').currentTime = trim.start; $('heroVideo').play().catch(() => {}); } });

// mouse: drag handles or click the bar
(() => {
  const tl = $('tl');
  let drag = null;
  const at = (x) => { const r = tl.getBoundingClientRect(); return Math.max(0, Math.min(1, (x - r.left) / r.width)) * trim.dur; };
  tl.addEventListener('pointerdown', (e) => {
    if (!trim.dur) return;
    const t = at(e.clientX);
    drag = e.target.closest('.tl-h') ? e.target.closest('.tl-h').dataset.h : Math.abs(t - trim.start) < Math.abs(t - trim.end) ? 'start' : 'end';
    trim.active = drag; tl.setPointerCapture(e.pointerId);
    const cur = drag === 'start' ? trim.start : trim.end; nudgeTrim(t - cur);
  });
  tl.addEventListener('pointermove', (e) => { if (drag) { const t = at(e.clientX); nudgeTrim(t - (drag === 'start' ? trim.start : trim.end)); } });
  tl.addEventListener('pointerup', () => { drag = null; });
})();
$('trimmer').addEventListener('click', (e) => { if (e.target === $('trimmer')) closeTrim(); });

// ---------- Add to Steam ----------
$('btnSteam').onclick = () => guard(async () => {
  const r = await api.addToSteam();
  state = r.state; render();
  if (r.added) toast('Added to Steam with artwork — Steam is starting again', 'good');
});

function remove() {
  const it = items[focusIdx];
  if (!it || it.kind !== 'lib') return;
  if (!confirm(`Move "${it.v.name}" to the Recycle Bin?`)) return;
  guard(async () => { state = await api.remove(it.v.file); render(); toast('Moved to the Recycle Bin'); });
}

function dismiss() {
  const it = items[focusIdx];
  if (!it || it.kind !== 'dl') return;
  guard(async () => { state = await api.dismissDownload(it.v.file); render(); });
}

function importVideos() {
  guard(async () => {
    const r = await api.importDialog();
    state = r.state;
    if (mode !== 'library') { mode = 'library'; }
    render(r.added[0]);
    if (r.added.length) toast(`Added ${r.added.length} video${r.added.length > 1 ? 's' : ''}`, 'good');
    for (const f of r.toConvert) {
      const name = f.split(/[\\/]/).pop();
      showModal('Converting…', name, 'Starting…');
      try { const c = await api.importConvert(f); state = c.state; render(c.out); toast(`Added "${name}" — press X to fit it to the screen`, 'good'); } finally { hideModal(); }
    }
  });
}

function setMuted(m) {
  muted = m;
  $('heroVideo').muted = m;
  document.body.classList.toggle('muted', m);
  api.setMuted(m);
}

// ---------- spatial navigation ----------
function move(dir) {
  if (!items.length) { if (dir === 'down' && mode === 'browse') $('q').blur(); return; }
  const cur = items[focusIdx].el.getBoundingClientRect();
  const cx = cur.left + cur.width / 2, cy = cur.top + cur.height / 2;
  let best = -1, bestScore = Infinity;
  items.forEach((it, i) => {
    if (i === focusIdx) return;
    const r = it.el.getBoundingClientRect();
    const dx = r.left + r.width / 2 - cx, dy = r.top + r.height / 2 - cy;
    let main, cross;
    if (dir === 'left') { if (dx > -5) return; main = -dx; cross = Math.abs(dy); }
    if (dir === 'right') { if (dx < 5) return; main = dx; cross = Math.abs(dy); }
    if (dir === 'up') { if (dy > -5) return; main = -dy; cross = Math.abs(dx); }
    if (dir === 'down') { if (dy < 5) return; main = dy; cross = Math.abs(dx); }
    const score = main + cross * 3;
    if (score < bestScore) { bestScore = score; best = i; }
  });
  if (best >= 0) setFocus(best);
  else if (dir === 'up' && mode === 'browse') { $('shelves').scrollTo({ top: 0, behavior: 'smooth' }); }
}

// ---------- keyboard ----------
document.addEventListener('keydown', (e) => {
  if ($('modal').classList.contains('show')) return;
  const k = e.key;
  if (trim.open) {
    const step = e.shiftKey ? 1 : 0.1;
    if (k === 'ArrowLeft') nudgeTrim(-step);
    else if (k === 'ArrowRight') nudgeTrim(step);
    else if (k === 'ArrowUp' || k === 'ArrowDown' || k === 'Tab') { trim.active = trim.active === 'start' ? 'end' : 'start'; drawTrim(); }
    else if (k === 'Enter' || k === ' ') saveTrim();
    else if (k === 'Escape' || k === 'Backspace') closeTrim();
    else if (k === 'x' || k === 'X' || k === 'r' || k === 'R') resetTrim();
    else if (k === 'm' || k === 'M') setMuted(!muted);
    e.preventDefault(); return;
  }
  if (picker.open) {
    if (k === 'ArrowLeft' || k === 'ArrowUp') { picker.idx = (picker.idx + NOPT - 1) % NOPT; pickerPreview(); }
    else if (k === 'ArrowRight' || k === 'ArrowDown') { picker.idx = (picker.idx + 1) % NOPT; pickerPreview(); }
    else if (k === 'Enter' || k === ' ') applyPicker();
    else if (k === 'Escape' || k === 'Backspace') closePicker();
    e.preventDefault(); return;
  }
  if (e.target === $('q')) {
    if (k === 'Escape') { if ($('q').value) { $('q').value = ''; onSearch(); } else $('q').blur(); e.preventDefault(); }
    else if (k === 'Enter' || k === 'ArrowDown') { $('q').blur(); setFocus(0); e.preventDefault(); }
    return;
  }
  if (k === 'ArrowLeft') move('left');
  else if (k === 'ArrowRight') move('right');
  else if (k === 'ArrowUp') move('up');
  else if (k === 'ArrowDown') move('down');
  else if (k === 'Enter' || k === ' ') primary();
  else if (k === 'f' || k === 'F' || k === 'x' || k === 'X') secondary();
  else if (k === 'm' || k === 'M') setMuted(!muted);
  else if (k === 'Delete') remove();
  else if (k === 'Tab') switchMode(mode === 'library' ? 'browse' : 'library');
  else if (k === '/' || (k === 'f' && e.ctrlKey)) { switchMode('browse'); $('q').focus(); }
  else if (k === 'Escape') api.quit();
  else if (k === 'o' && e.ctrlKey) importVideos();
  else if (mode === 'browse' && k.length === 1 && /[\w\d]/.test(k) && !e.ctrlKey && !e.altKey) { $('q').focus(); return; }
  else return;
  e.preventDefault();
});

let searchTimer = null;
function onSearch() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { browse.q = $('q').value; applyBrowseFilter(); $('shelves').scrollTop = 0; render(null); }, 220);
}
$('q').addEventListener('input', onSearch);
document.querySelectorAll('#sortSeg button').forEach((b) => b.onclick = () => {
  browse.sort = b.dataset.sort; document.querySelectorAll('#sortSeg button').forEach((x) => x.classList.toggle('on', x === b)); applyBrowseFilter(); render(null);
});
document.querySelectorAll('#devSeg button').forEach((b) => b.onclick = () => {
  browse.dev = b.dataset.dev; document.querySelectorAll('#devSeg button').forEach((x) => x.classList.toggle('on', x === b)); applyBrowseFilter(); render(null);
});
$('btnRefresh').onclick = () => loadBrowse(true);
document.querySelectorAll('.tab').forEach((t) => t.onclick = () => switchMode(t.dataset.mode));
$('shelves').addEventListener('scroll', () => {
  const s = $('shelves');
  if (mode === 'browse' && s.scrollTop + s.clientHeight > s.scrollHeight - 600) appendBrowse();
});

// ---------- gamepad ----------
const held = {};
let lastMove = 0, moveDelay = 380;
function pollPads() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const now = performance.now();
  const blocked = $('modal').classList.contains('show');
  let dir = null;
  for (const p of pads) {
    if (!p) continue;
    const b = (i) => p.buttons[i] && p.buttons[i].pressed;
    const press = (i, fn) => { const k = p.index + ':' + i; if (b(i) && !held[k]) { held[k] = true; if (!blocked) fn(); } else if (!b(i)) held[k] = false; };
    press(0, () => { if (trim.open) saveTrim(); else if (picker.open) applyPicker(); else if (document.activeElement === $('q')) { $('q').blur(); setFocus(0); } else primary(); });
    press(1, () => { if (trim.open) closeTrim(); else if (picker.open) closePicker(); else if (document.activeElement === $('q')) $('q').blur(); else api.quit(); });
    press(2, () => { if (trim.open) resetTrim(); else if (!picker.open) secondary(); });
    press(3, () => setMuted(!muted));
    press(4, () => { if (trim.open) { trim.active = 'start'; drawTrim(); } else if (!picker.open) switchMode('library'); });   // LB
    press(5, () => { if (trim.open) { trim.active = 'end'; drawTrim(); } else if (!picker.open) switchMode('browse'); });    // RB
    press(8, () => api.toggleFullscreen());  // View
    press(9, () => { if (trim.open || picker.open) return; if (mode === 'browse') $('q').focus(); else importVideos(); }); // Menu
    const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
    if (b(14) || ax < -0.55) dir = 'left';
    else if (b(15) || ax > 0.55) dir = 'right';
    else if (b(12) || ay < -0.55) dir = 'up';
    else if (b(13) || ay > 0.55) dir = 'down';
  }
  const nav = (d) => {
    if (trim.open) { if (d === 'left') nudgeTrim(-0.2); else if (d === 'right') nudgeTrim(0.2); else { trim.active = trim.active === 'start' ? 'end' : 'start'; drawTrim(); } }
    else if (picker.open) { picker.idx = (picker.idx + (d === 'left' || d === 'up' ? NOPT - 1 : 1)) % NOPT; pickerPreview(); }
    else move(d);
  };
  if (dir && !blocked && document.activeElement !== $('q')) {
    if (dir !== pollPads.lastDir) { nav(dir); lastMove = now; moveDelay = 380; }
    else if (now - lastMove > moveDelay) { nav(dir); lastMove = now; moveDelay = 140; }
  }
  pollPads.lastDir = dir;
  requestAnimationFrame(pollPads);
}

// ---------- ambient background + playhead ----------
const amb = $('ambient').getContext('2d');
setInterval(() => {
  const hv = $('heroVideo');
  if (hv.readyState >= 2 && !$('screen').classList.contains('empty')) {
    try { amb.drawImage(hv, 0, 0, 48, 27); } catch {}
    $('playhead').style.width = (hv.duration ? (hv.currentTime / hv.duration) * 100 : 0) + '%';
  } else {
    const g = amb.createLinearGradient(0, 0, 48, 27);
    g.addColorStop(0, '#1d3b6e'); g.addColorStop(1, '#3a2670');
    amb.fillStyle = g; amb.fillRect(0, 0, 48, 27);
    $('playhead').style.width = '0%';
  }
}, 120);

// ---------- wire up ----------
$('btnAdd').onclick = importVideos;
$('btnFolder').onclick = () => api.openFolder();
$('btnFull').onclick = () => api.toggleFullscreen();
$('btnQuit').onclick = () => api.quit();
$('btnSound').onclick = () => setMuted(!muted);
api.onProgress((p) => { const pc = Math.round(p * 100); $('modalBar').style.width = pc + '%'; $('modalPct').textContent = pc + '%'; });
window.addEventListener('focus', async () => {
  if (busy || mode !== 'library') return;
  const s = await api.state();
  if (JSON.stringify(s.downloads.map((d) => d.file)) !== JSON.stringify(state.downloads.map((d) => d.file)) || s.library.length !== state.library.length) { state = s; render(); }
});

// ---------- updates ----------
const pill = $('updatePill');
let manualCheck = false;
api.onUpdate((u) => {
  if (u.state === 'downloading') { pill.hidden = false; pill.classList.remove('ready'); pill.textContent = `Downloading update ${u.version}…`; }
  else if (u.state === 'progress') { pill.hidden = false; pill.textContent = `Downloading update… ${Math.round(u.percent)}%`; }
  else if (u.state === 'ready') { pill.hidden = false; pill.classList.add('ready'); pill.textContent = `Update ${u.version} ready — Restart`; toast(`Version ${u.version} is ready. Click the green button to restart.`, 'good'); }
  else if (u.state === 'error' && manualCheck) { toast('Could not check for updates: ' + u.message, 'bad'); }
  else if (u.state === 'none' && manualCheck) { toast('You have the newest version', 'good'); }
  if (u.state === 'none' || u.state === 'error') manualCheck = false;
});
pill.onclick = () => { if (pill.classList.contains('ready')) api.installUpdate(); };
$('ver').onclick = () => { manualCheck = true; api.checkUpdate(); toast('Checking for updates…'); };

(async () => {
  api.version().then((v) => { $('ver').textContent = '· v' + v; $('ver').title = 'Click to check for updates'; $('ver').style.cursor = 'pointer'; });
  state = await api.state();
  muted = state.muted;
  document.body.classList.toggle('muted', muted);
  render();
  requestAnimationFrame(pollPads);
  loadBrowse(); // warm the browse list in the background
})();

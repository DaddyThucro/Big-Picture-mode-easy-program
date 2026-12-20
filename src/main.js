// Boot Videos — pick your Steam Big Picture startup video
const { app, BrowserWindow, ipcMain, dialog, shell, net } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const { execFile, spawn } = require('child_process');
const { pathToFileURL } = require('url');
const steam = require('./steam');

let autoUpdater = null;
try { ({ autoUpdater } = require('electron-updater')); } catch {}
const CONFIG_FILE = path.join(app.getPath('userData'), 'config.json');
const REPO_API = 'https://steamdeckrepo.com/api/posts/all';
const REPO_CACHE = path.join(app.getPath('userData'), 'repo-cache.json');
const VIDEO_EXT = ['.webm', '.mp4', '.mkv', '.mov', '.avi', '.gif', '.m4v'];

let ffmpegPath = require('ffmpeg-static');
if (ffmpegPath) ffmpegPath = ffmpegPath.replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
let LIB_DIR = null; // set after config loads
let win = null;
let config = {};
let steamPath = null;

// ---------- config ----------
function loadConfig() {
  try { config = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')); } catch { config = {}; }
  // Library lives in Documents so it survives updates and reinstalls.
  LIB_DIR = config.libDir || path.join(app.getPath('documents'), 'Boot Videos', 'Library');
}
function saveConfig() {
  try {
    fs.mkdirSync(path.dirname(CONFIG_FILE), { recursive: true });
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
  } catch (e) { console.error(e); }
}

// ---------- Steam ----------
function findSteam() {
  return new Promise((resolve) => {
    execFile('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], { windowsHide: true }, (err, out) => {
      let fromReg = null;
      if (!err) {
        const m = String(out).match(/SteamPath\s+REG_SZ\s+(.+)/);
        if (m) fromReg = m[1].trim().replace(/\//g, '\\');
      }
      const cands = [config.steamPath, fromReg, 'C:\\Program Files (x86)\\Steam', 'C:\\Program Files\\Steam'].filter(Boolean);
      resolve(cands.find((c) => fs.existsSync(path.join(c, 'steam.exe'))) || cands[0]);
    });
  });
}
const overrideDir = () => path.join(steamPath, 'config', 'uioverrides', 'movies');
const overrideFile = () => path.join(overrideDir(), 'bigpicture_startup.webm');

// ---------- files ----------
function niceName(file) {
  let n = path.basename(file, path.extname(file)).replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  return n.replace(/\b\w/g, (c) => c.toUpperCase());
}
async function statVideo(full) {
  const st = await fsp.stat(full);
  return {
    file: full,
    name: niceName(full),
    ext: path.extname(full).toLowerCase(),
    url: pathToFileURL(full).href + '?v=' + Math.round(st.mtimeMs),
    size: st.size,
    mtime: st.mtimeMs,
  };
}
async function listVideos(dir, exts) {
  try {
    const names = await fsp.readdir(dir);
    const out = [];
    for (const n of names) {
      if (!exts.includes(path.extname(n).toLowerCase())) continue;
      try { out.push(await statVideo(path.join(dir, n))); } catch {}
    }
    return out.sort((a, b) => b.mtime - a.mtime);
  } catch { return []; }
}
function downloadsDir() {
  return config.downloadsDir || app.getPath('downloads');
}
async function uniquePath(dir, base, ext) {
  let p = path.join(dir, base + ext), i = 2;
  while (fs.existsSync(p)) p = path.join(dir, `${base} (${i++})${ext}`);
  return p;
}

async function getState() {
  await fsp.mkdir(LIB_DIR, { recursive: true });
  const library = await listVideos(LIB_DIR, VIDEO_EXT.filter((e) => e === '.webm'));
  const dl = await listVideos(downloadsDir(), ['.webm']);
  const libKeys = new Set(library.map((v) => v.size));
  const downloads = dl.filter((v) => !libKeys.has(v.size) && !(config.dismissed || []).includes(v.file));

  let active = null;
  try {
    const st = await fsp.stat(overrideFile());
    const match = library.find((v) => v.size === st.size);
    active = { exists: true, file: match ? match.file : null, size: st.size };
  } catch { active = { exists: false }; }

  const downloaded = {};
  for (const [id, f] of Object.entries(config.downloaded || {})) if (fs.existsSync(f)) downloaded[id] = f;
  for (const v of library) {
    const ed = editsFor(v.file);
    v.format = ed.format; v.trim = { start: ed.start || 0, end: ed.end };
    const o = path.join(ORIG_DIR(), path.basename(v.file));
    if (fs.existsSync(o)) v.origUrl = pathToFileURL(o).href;
  }
  return {
    shuffle: !!config.shuffle,
    inSteam: app.isPackaged ? await steam.isInSteam(steamPath, process.execPath) : false,
    library, downloads, active, downloaded,
    steamPath, libDir: LIB_DIR, downloadsDir: downloadsDir(),
    muted: config.muted !== false,
  };
}

// ---------- ffmpeg ----------
function runFfmpeg(args, onStderr) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpegPath, args, { windowsHide: true });
    let err = '';
    p.stderr.on('data', (d) => { const s = d.toString(); err += s; if (err.length > 200000) err = err.slice(-100000); onStderr && onStderr(s); });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(err) : reject(new Error(err.split('\n').slice(-4).join('\n')))));
  });
}
const even = (n) => Math.max(2, Math.round(n / 2) * 2);

async function analyse(input) {
  const err = await runFfmpeg(['-hide_banner', '-t', '10', '-i', input, '-vf', 'cropdetect=24:2:0', '-an', '-f', 'null', '-']).catch((e) => String(e.message));
  const dm = err.match(/Duration: (\d+):(\d+):([\d.]+)/);
  const dur = dm ? +dm[1] * 3600 + +dm[2] * 60 + +dm[3] : 0;
  const sm = err.match(/Video:.*?(\d{2,5})x(\d{2,5})/);
  const w = sm ? +sm[1] : 0, h = sm ? +sm[2] : 0;
  const counts = {};
  for (const m of err.matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)) counts[m[0]] = (counts[m[0]] || 0) + 1;
  let best = null, n = 0;
  for (const k in counts) if (counts[k] > n) { n = counts[k]; best = k; }
  let crop = null;
  if (best && w && h) {
    const [cw, ch, cx, cy] = best.slice(5).split(':').map(Number);
    // only trust real letterbox (full width) or pillarbox (full height) bars
    if (cw >= w - 8 && ch < h * 0.96 && ch > h * 0.4) crop = { cw: w, ch: even(ch - 1), cx: 0, cy: cy + 1 };
    else if (ch >= h - 8 && cw < w * 0.96 && cw > w * 0.4) crop = { cw: even(cw - 1), ch: h, cx: cx + 1, cy: 0 };
  }
  return { w, h, dur, crop, audio: /Stream #.*Audio:/.test(err) };
}

// ---------- formats ----------
// Steam always shows the startup video stretched into a 16:9 box.
//   fill     → remove black bars, crop the edges so it fills 16:9 (nothing squished)
//   fit      → keep the whole picture, add black bars to make it 16:9
//   original → the video as it was downloaded (Steam stretches it if it isn't 16:9)
const ORIG_DIR = () => path.join(LIB_DIR, '.originals');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function encode(input, out, filters, dur, progress, opts = {}) {
  const tmp = out + '.part.webm';
  const args = ['-hide_banner', '-y'];
  if (opts.start) args.push('-ss', opts.start.toFixed(3));
  if (opts.length) args.push('-t', opts.length.toFixed(3));
  args.push('-i', input);
  if (filters.length) args.push('-vf', filters.join(','));
  if (opts.afilters && opts.afilters.length) args.push('-af', opts.afilters.join(','));
  args.push('-c:v', 'libvpx-vp9', '-crf', '31', '-b:v', '0', '-deadline', 'good', '-cpu-used', '4', '-row-mt', '1',
    '-c:a', 'libopus', '-b:a', '128k', '-ac', '2', tmp);
  await runFfmpeg(args, (s) => {
    const m = s.match(/time=(\d+):(\d+):([\d.]+)/);
    if (m && dur) progress(Math.min(1, (+m[1] * 3600 + +m[2] * 60 + +m[3]) / dur));
  });
  return tmp;
}

// Replace a file, retrying while something (like a playing preview) still holds it.
async function replaceFile(src, dest, move = true) {
  for (let i = 0; i < 25; i++) {
    try {
      if (move) { try { await fsp.unlink(dest); } catch (e) { if (e.code !== 'ENOENT') throw e; } await fsp.rename(src, dest); }
      else await fsp.copyFile(src, dest);
      return;
    } catch (e) {
      if (!['EBUSY', 'EPERM', 'EACCES'].includes(e.code) || i === 24) throw new Error('The video is in use. Close anything playing it and try again.');
      await sleep(200);
    }
  }
}

function buildFilters(a, mode) {
  const target = 16 / 9;
  const filters = [];
  let { cw, ch, cx, cy } = (mode === 'fill' && a.crop) || { cw: a.w, ch: a.h, cx: 0, cy: 0 };
  const ratio = cw / ch;
  let W = cw, H = ch;
  if (mode === 'fill') {
    if (ratio > target + 0.01) { const nw = even(ch * target); cx += Math.floor((cw - nw) / 4) * 2; cw = nw; }
    else if (ratio < target - 0.01) { const nh = even(cw / target); cy += Math.floor((ch - nh) / 4) * 2; ch = nh; }
    filters.push(`crop=${cw}:${ch}:${cx}:${cy}`);
    W = cw; H = ch;
  } else if (mode === 'fit') {
    if (ratio > target + 0.01) { H = even(Math.ceil(cw / target)); W = cw; filters.push(`pad=${W}:${H}:0:(oh-ih)/2:black`); }
    else if (ratio < target - 0.01) { W = even(Math.ceil(ch * target)); H = ch; filters.push(`pad=${W}:${H}:(ow-iw)/2:0:black`); }
  }
  const H2 = even(Math.min(1440, H));
  const W2 = even(H2 * target);
  filters.push(`scale=${W2}:${H2}:flags=lanczos`, 'setsar=1', 'format=yuv420p');
  return { filters, size: `${W2}x${H2}` };
}

async function isActiveFile(file) {
  try { return (await fsp.stat(overrideFile())).size === (await fsp.stat(file)).size; } catch { return false; }
}

// Every edit is made from the untouched original: { format, start, end }.
function editsFor(file) {
  const k = path.basename(file);
  const old = (config.formats || {})[k];
  return { format: old || 'original', start: 0, end: null, ...((config.edits || {})[k] || {}) };
}

async function applyEdits(file, change, progress) {
  const e = { ...editsFor(file), ...change };
  if (!['fill', 'fit', 'original'].includes(e.format)) throw new Error('Unknown format');
  const wasActive = await isActiveFile(file);
  await fsp.mkdir(ORIG_DIR(), { recursive: true });
  const orig = path.join(ORIG_DIR(), path.basename(file));
  if (!fs.existsSync(orig)) await fsp.copyFile(file, orig);   // keep the untouched original once

  const a = await analyse(orig);
  if (!a.w || !a.h) throw new Error('Could not read this video.');
  e.start = Math.max(0, Math.min(+e.start || 0, Math.max(0, a.dur - 0.5)));
  e.end = e.end == null || e.end >= a.dur - 0.05 ? null : Math.max(e.start + 0.5, +e.end);
  const trimmed = e.start > 0.01 || e.end != null;
  let info = { ...e };

  if (e.format === 'original' && !trimmed) {
    await replaceFile(orig, file, false);
  } else {
    let filters, size;
    if (e.format === 'original') { filters = ['scale=trunc(iw/2)*2:trunc(ih/2)*2', 'format=yuv420p']; size = `${a.w}x${a.h}`; }
    else ({ filters, size } = buildFilters(a, e.format));
    const length = (e.end != null ? e.end : a.dur) - e.start;
    const afilters = trimmed && a.audio && length > 0.6 ? [`afade=t=out:st=${(length - 0.3).toFixed(3)}:d=0.3`] : [];
    const tmp = await encode(orig, file, filters, length, progress, { start: e.start, length: e.end != null ? length : 0, afilters });
    await replaceFile(tmp, file);
    info = { ...e, size, barsRemoved: e.format === 'fill' && !!a.crop };
  }
  config.edits = { ...(config.edits || {}), [path.basename(file)]: { format: e.format, start: e.start, end: e.end } };
  if (config.formats) delete config.formats[path.basename(file)];
  saveConfig();
  if (wasActive) await replaceFile(file, overrideFile(), false);   // keep Steam's copy in sync
  return info;
}

// Turn an mp4/mkv/gif/… into a webm in the library (same shape as the original).
async function importConvert(input, progress) {
  const a = await analyse(input);
  if (!a.w || !a.h) throw new Error('Could not read ' + path.basename(input));
  const out = await uniquePath(LIB_DIR, path.basename(input, path.extname(input)), '.webm');
  const tmp = await encode(input, out, ['scale=trunc(iw/2)*2:trunc(ih/2)*2', 'format=yuv420p'], a.dur, progress);
  await fsp.rename(tmp, out);
  return out;
}

// ---------- shuffle ----------
// A small background helper ("--shuffle-daemon") starts with Windows. Each time Big Picture
// opens, it waits for the startup video to play, then swaps in a new random one for next time.
const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const RUN_NAME = 'Boot Videos Shuffle';
const PID_FILE = () => path.join(app.getPath('userData'), 'shuffle.pid');
const run = (cmd, args) => new Promise((r) => execFile(cmd, args, { windowsHide: true }, (err, out) => r(err ? null : String(out))));

function daemonArgs() { return app.isPackaged ? ['--shuffle-daemon'] : [app.getAppPath(), '--shuffle-daemon']; }
function daemonAlive() {
  try { const pid = +fs.readFileSync(PID_FILE(), 'utf8'); if (pid && pid !== process.pid) { process.kill(pid, 0); return pid; } } catch {}
  return 0;
}
function startDaemon() {
  if (daemonAlive()) return;
  spawn(process.execPath, daemonArgs(), { detached: true, stdio: 'ignore', windowsHide: true }).unref();
}

async function pickRandom() {
  const lib = (await listVideos(LIB_DIR, ['.webm']));
  if (!lib.length) return null;
  let curSize = -1;
  try { curSize = (await fsp.stat(overrideFile())).size; } catch {}
  const pool = lib.length > 1 ? lib.filter((v) => v.size !== curSize) : lib;
  const v = pool[Math.floor(Math.random() * pool.length)];
  await fsp.mkdir(overrideDir(), { recursive: true });
  await replaceFile(v.file, overrideFile(), false);
  config.shuffleCurrent = v.file; saveConfig();
  return v.file;
}

async function setShuffle(on) {
  if (!!config.shuffle === !!on) return;
  config.shuffle = !!on; saveConfig();
  if (process.platform !== 'win32') return;
  if (on) {
    const cmd = `"${process.execPath}" ${daemonArgs().map((a) => `"${a}"`).join(' ')}`;
    await run('reg', ['add', RUN_KEY, '/v', RUN_NAME, '/t', 'REG_SZ', '/d', cmd, '/f']);
    await pickRandom();
    startDaemon();
  } else {
    await run('reg', ['delete', RUN_KEY, '/v', RUN_NAME, '/f']);
    // the helper notices shuffle is off and closes itself
  }
}

async function runDaemon() {
  if (daemonAlive()) return app.quit();
  fs.mkdirSync(path.dirname(PID_FILE()), { recursive: true });
  fs.writeFileSync(PID_FILE(), String(process.pid));
  loadConfig();
  steamPath = await findSteam();
  if (!config.shuffle) return app.quit();
  // a fresh pick each time Windows starts, unless Big Picture is already open
  if (!(await steam.bigPictureOpen())) await pickRandom().catch(() => {});
  let wasOpen = await steam.bigPictureOpen();
  const tick = async () => {
    loadConfig();
    if (!config.shuffle) { try { fs.unlinkSync(PID_FILE()); } catch {} return app.quit(); }
    const open = await steam.bigPictureOpen();
    if (open && !wasOpen) setTimeout(() => { loadConfig(); if (config.shuffle) pickRandom().catch(() => {}); }, 30000);
    wasOpen = open;
    setTimeout(tick, 5000);
  };
  setTimeout(tick, 5000);
}

ipcMain.handle('set-shuffle', async (_e, on) => { await setShuffle(on); return getState(); });
ipcMain.handle('shuffle-now', async () => { await pickRandom(); return getState(); });

// ---------- Add to Steam ----------
ipcMain.handle('add-to-steam', async () => {
  if (!app.isPackaged) throw new Error('Only works in the installed app.');
  const running = await steam.isRunning('steam.exe');
  if (running) {
    const r = await dialog.showMessageBox(win, {
      type: 'question', buttons: ['Close Steam and add', 'Cancel'], defaultId: 0, cancelId: 1,
      title: 'Add to Steam', message: 'Steam needs to close for a moment.',
      detail: 'Boot Videos will close Steam, add itself to your library with artwork, and start Steam again.',
    });
    if (r.response !== 0) return { state: await getState(), cancelled: true };
    await steam.closeSteam(steamPath);
  }
  await steam.addToSteam({ steamPath, exe: process.execPath, artDir: path.join(process.resourcesPath, 'art') });
  steam.startSteam(steamPath);
  return { state: await getState(), added: true };
});

// ---------- window ----------
function createWindow() {
  const fullscreen = process.argv.includes('--fullscreen') || config.fullscreen === true;
  win = new BrowserWindow({
    width: 1400, height: 860, minWidth: 900, minHeight: 600,
    backgroundColor: '#0b0f17',
    title: 'Boot Videos',
    fullscreen,
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  win.setMenu(null);
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
}

// ---------- IPC ----------
const send = (ch, data) => win && !win.isDestroyed() && win.webContents.send(ch, data);

ipcMain.handle('state', () => getState());

ipcMain.handle('set-active', async (_e, file) => {
  await fsp.mkdir(overrideDir(), { recursive: true });
  const dest = overrideFile();
  const tmp = dest + '.tmp';
  await fsp.copyFile(file, tmp);
  try { await fsp.unlink(dest); } catch {}
  await fsp.rename(tmp, dest);
  config.active = file; await setShuffle(false); saveConfig();
  return getState();
});

ipcMain.handle('set-default', async () => {
  try { await fsp.unlink(overrideFile()); } catch {}
  config.active = null; await setShuffle(false); saveConfig();
  return getState();
});

ipcMain.handle('add-from-downloads', async (_e, file) => {
  await fsp.mkdir(LIB_DIR, { recursive: true });
  const dest = await uniquePath(LIB_DIR, path.basename(file, path.extname(file)), '.webm');
  await fsp.copyFile(file, dest);
  return { state: await getState(), added: dest };
});

ipcMain.handle('dismiss-download', async (_e, file) => {
  config.dismissed = [...new Set([...(config.dismissed || []), file])]; saveConfig();
  return getState();
});

ipcMain.handle('import-dialog', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Add videos to your library',
    defaultPath: downloadsDir(),
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Videos', extensions: VIDEO_EXT.map((e) => e.slice(1)) }],
  });
  if (r.canceled) return { state: await getState(), added: [], toConvert: [] };
  await fsp.mkdir(LIB_DIR, { recursive: true });
  const added = [], toConvert = [];
  for (const f of r.filePaths) {
    if (path.extname(f).toLowerCase() === '.webm') {
      const dest = await uniquePath(LIB_DIR, path.basename(f, '.webm'), '.webm');
      await fsp.copyFile(f, dest); added.push(dest);
    } else toConvert.push(f);
  }
  return { state: await getState(), added, toConvert };
});

ipcMain.handle('set-edit', async (_e, file, change) => {
  const info = await applyEdits(file, change, (p) => send('progress', p));
  return { state: await getState(), info };
});
ipcMain.handle('import-convert', async (_e, file) => {
  const out = await importConvert(file, (p) => send('progress', p));
  return { state: await getState(), out };
});

// ---------- Browse (steamdeckrepo.com) ----------
function trimPost(p) {
  return {
    id: p.id, title: p.title, content: (p.content || '').slice(0, 400),
    author: p.user && p.user.steam_name, thumb: p.thumbnail, video: p.video,
    dur: p.video_duration, created: p.created_at, likes: p.likes || 0, downloads: p.downloads || 0,
    devices: p.devices || [], url: p.url,
  };
}
ipcMain.handle('browse-list', async (_e, force) => {
  let cached = null;
  try { cached = JSON.parse(await fsp.readFile(REPO_CACHE, 'utf8')); } catch {}
  const fresh = cached && Date.now() - cached.time < 6 * 3600 * 1000;
  if (cached && fresh && !force) return { posts: cached.posts, time: cached.time, cached: true };
  try {
    const res = await net.fetch(REPO_API, { headers: { 'User-Agent': 'BootVideos/1.0 (Steam Big Picture picker)' } });
    if (!res.ok) throw new Error(res.status === 429 ? 'The site says slow down (too many requests). Try again in a minute.' : `The site answered ${res.status}`);
    const json = await res.json();
    const posts = (json.posts || []).filter((p) => p.type === 'boot_video' && p.video).map(trimPost);
    const data = { time: Date.now(), posts };
    await fsp.writeFile(REPO_CACHE, JSON.stringify(data));
    return { posts, time: data.time, cached: false };
  } catch (e) {
    if (cached) return { posts: cached.posts, time: cached.time, cached: true, warning: 'Offline — showing the saved list.' };
    throw new Error('Could not reach steamdeckrepo.com: ' + e.message);
  }
});

function safeName(t) {
  return String(t).replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Boot video';
}
ipcMain.handle('browse-download', async (_e, post) => {
  await fsp.mkdir(LIB_DIR, { recursive: true });
  const existing = (config.downloaded || {})[post.id];
  if (existing && fs.existsSync(existing)) return { state: await getState(), file: existing };
  const dest = await uniquePath(LIB_DIR, safeName(post.title), '.webm');
  const tmp = dest + '.part';
  let res = await net.fetch(`https://steamdeckrepo.com/post/download/${post.id}`).catch(() => null);
  const ct = res && res.headers.get('content-type') || '';
  if (!res || !res.ok || !/video|octet-stream|webm/i.test(ct)) res = await net.fetch(post.video);
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  const total = +res.headers.get('content-length') || 0;
  const out = fs.createWriteStream(tmp);
  let got = 0;
  const reader = res.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      got += value.length;
      if (!out.write(Buffer.from(value))) await new Promise((r) => out.once('drain', r));
      if (total) send('progress', got / total);
    }
  } finally { await new Promise((r) => out.end(r)); }
  await fsp.rename(tmp, dest);
  config.downloaded = { ...(config.downloaded || {}), [post.id]: dest }; saveConfig();
  return { state: await getState(), file: dest };
});
ipcMain.handle('open-external', (_e, url) => { if (/^https:\/\/(www\.)?steamdeckrepo\.com\//.test(url) || /^http:\/\/steamdeckrepo\.com\//.test(url)) shell.openExternal(url); });

ipcMain.handle('remove', async (_e, file) => {
  await shell.trashItem(file);
  try { await fsp.unlink(path.join(ORIG_DIR(), path.basename(file))); } catch {}
  if (config.formats) delete config.formats[path.basename(file)];
  if (config.edits) delete config.edits[path.basename(file)];
  saveConfig();
  return getState();
});

ipcMain.handle('open-folder', () => shell.openPath(LIB_DIR));
ipcMain.handle('set-muted', (_e, m) => { config.muted = !!m; saveConfig(); });
ipcMain.handle('toggle-fullscreen', () => { const f = !win.isFullScreen(); win.setFullScreen(f); config.fullscreen = f; saveConfig(); return f; });
ipcMain.handle('quit', () => app.quit());
ipcMain.handle('app-version', () => app.getVersion());

// ---------- auto-update (GitHub Releases) ----------
let updateReady = false;
function setupUpdater() {
  if (!app.isPackaged || !autoUpdater) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-available', (i) => send('update', { state: 'downloading', version: i.version }));
  autoUpdater.on('download-progress', (p) => send('update', { state: 'progress', percent: p.percent }));
  autoUpdater.on('update-downloaded', (i) => { updateReady = true; send('update', { state: 'ready', version: i.version }); });
  autoUpdater.on('update-not-available', () => send('update', { state: 'none' }));
  autoUpdater.on('error', (e) => send('update', { state: 'error', message: String((e && e.message) || e).split('\n')[0] }));
  setTimeout(() => autoUpdater.checkForUpdates().catch(() => {}), 3000);
  setInterval(() => { if (!updateReady) autoUpdater.checkForUpdates().catch(() => {}); }, 60 * 60 * 1000); // every hour
}
ipcMain.handle('update-check', async () => {
  if (!app.isPackaged || !autoUpdater) return { state: 'dev' };
  try { await autoUpdater.checkForUpdates(); return { state: 'checking' }; } catch (e) { return { state: 'error', message: String(e.message || e) }; }
});
ipcMain.handle('update-install', () => { if (updateReady) autoUpdater.quitAndInstall(false, true); });

const IS_DAEMON = process.argv.includes('--shuffle-daemon');

app.whenReady().then(async () => {
  if (IS_DAEMON) return runDaemon();
  loadConfig();
  steamPath = await findSteam();
  createWindow();
  setupUpdater();
  if (config.shuffle) startDaemon();
});
app.on('window-all-closed', () => { if (!IS_DAEMON) app.quit(); });

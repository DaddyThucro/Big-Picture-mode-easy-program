// Steam helpers: binary VDF (shortcuts.vdf), "Add to Steam", process checks.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { execFile, spawn } = require('child_process');

// ---------- binary VDF ----------
// Values keep their type: strings stay strings, ints become {__int}, uint64 {__u64}, floats {__f}.
function readBinVdf(buf) {
  let i = 0;
  const str = () => { const e = buf.indexOf(0, i); const s = buf.toString('utf8', i, e); i = e + 1; return s; };
  const map = () => {
    const o = {};
    for (;;) {
      if (i >= buf.length) return o;
      const t = buf[i++];
      if (t === 8) return o;
      const k = str();
      if (t === 0) o[k] = map();
      else if (t === 1) o[k] = str();
      else if (t === 2) { o[k] = { __int: buf.readInt32LE(i) }; i += 4; }
      else if (t === 3) { o[k] = { __f: buf.readFloatLE(i) }; i += 4; }
      else if (t === 7) { o[k] = { __u64: buf.readBigUInt64LE(i) }; i += 8; }
      else throw new Error('Unknown VDF type ' + t);
    }
  };
  return map();
}

function writeBinVdf(obj) {
  const parts = [];
  const s = (x) => Buffer.from(String(x) + '\0', 'utf8');
  const w = (o) => {
    for (const [k, v] of Object.entries(o)) {
      if (typeof v === 'string') parts.push(Buffer.from([1]), s(k), s(v));
      else if (v && v.__int !== undefined) { const b = Buffer.alloc(4); b.writeInt32LE(v.__int | 0); parts.push(Buffer.from([2]), s(k), b); }
      else if (v && v.__f !== undefined) { const b = Buffer.alloc(4); b.writeFloatLE(v.__f); parts.push(Buffer.from([3]), s(k), b); }
      else if (v && v.__u64 !== undefined) { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(v.__u64)); parts.push(Buffer.from([7]), s(k), b); }
      else { parts.push(Buffer.from([0]), s(k)); w(v || {}); parts.push(Buffer.from([8])); }
    }
  };
  w(obj);
  parts.push(Buffer.from([8]));
  return Buffer.concat(parts);
}

// ---------- crc32 (for the shortcut's app id) ----------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(str) {
  const b = Buffer.from(str, 'utf8');
  let c = 0xffffffff;
  for (const x of b) c = CRC_TABLE[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// ---------- processes ----------
function run(cmd, args) {
  return new Promise((resolve) => execFile(cmd, args, { windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (err, out) => resolve(err ? '' : String(out))));
}
async function isRunning(image) {
  const out = await run('tasklist', ['/FI', `IMAGENAME eq ${image}`, '/NH', '/FO', 'CSV']);
  return out.toLowerCase().includes(`"${image.toLowerCase()}"`);
}
async function bigPictureOpen() {
  const out = await run('tasklist', ['/V', '/FO', 'CSV', '/NH', '/FI', 'IMAGENAME eq steamwebhelper.exe']);
  return /big picture/i.test(out);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function closeSteam(steamPath) {
  if (!(await isRunning('steam.exe'))) return;
  spawn(path.join(steamPath, 'steam.exe'), ['-shutdown'], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  for (let i = 0; i < 60; i++) { await sleep(500); if (!(await isRunning('steam.exe'))) { await sleep(1000); return; } }
  throw new Error('Steam did not close. Close it from the tray icon and try again.');
}
function startSteam(steamPath) {
  spawn(path.join(steamPath, 'steam.exe'), [], { detached: true, stdio: 'ignore', cwd: steamPath }).unref();
}

// ---------- which Steam account ----------
async function userConfigDir(steamPath) {
  const ud = path.join(steamPath, 'userdata');
  try {
    const txt = await fsp.readFile(path.join(steamPath, 'config', 'loginusers.vdf'), 'utf8');
    let best = null, bestTs = -1;
    for (const m of txt.matchAll(/"(\d{17})"\s*\{([^}]*)\}/g)) {
      const recent = /"MostRecent"\s*"1"/i.test(m[2]);
      const ts = +((m[2].match(/"Timestamp"\s*"(\d+)"/i) || [])[1] || 0);
      const score = recent ? Infinity : ts;
      if (score > bestTs) { bestTs = score; best = m[1]; }
    }
    if (best) {
      const id = String(BigInt(best) - 76561197960265728n);
      if (fs.existsSync(path.join(ud, id))) return path.join(ud, id, 'config');
    }
  } catch {}
  // fallback: the account whose localconfig.vdf changed last
  let pick = null, t = 0;
  for (const d of await fsp.readdir(ud).catch(() => [])) {
    try { const st = await fsp.stat(path.join(ud, d, 'config', 'localconfig.vdf')); if (st.mtimeMs > t) { t = st.mtimeMs; pick = d; } } catch {}
  }
  if (!pick) throw new Error('Could not find your Steam account folder.');
  return path.join(ud, pick, 'config');
}

const NAME = 'Boot Videos';
const getKey = (o, k) => Object.keys(o).find((x) => x.toLowerCase() === k.toLowerCase()) || k;
const getVal = (o, k) => o[getKey(o, k)];

async function readShortcuts(cfgDir) {
  try { return readBinVdf(await fsp.readFile(path.join(cfgDir, 'shortcuts.vdf'))); } catch { return { shortcuts: {} }; }
}

async function isInSteam(steamPath, exe) {
  try {
    const d = await readShortcuts(await userConfigDir(steamPath));
    const sc = d[getKey(d, 'shortcuts')] || {};
    return Object.values(sc).some((e) => String(getVal(e, 'Exe') || '').toLowerCase().includes(exe.toLowerCase()));
  } catch { return false; }
}

async function addToSteam({ steamPath, exe, artDir }) {
  const cfgDir = await userConfigDir(steamPath);
  const file = path.join(cfgDir, 'shortcuts.vdf');
  const d = await readShortcuts(cfgDir);
  const rootKey = getKey(d, 'shortcuts');
  const sc = d[rootKey] || (d[rootKey] = {});
  let key = Object.keys(sc).find((k) => {
    const e = sc[k];
    return String(getVal(e, 'AppName') || '').toLowerCase() === NAME.toLowerCase() || /boot videos\.exe/i.test(String(getVal(e, 'Exe') || ''));
  });
  if (key === undefined) key = String(Object.keys(sc).reduce((m, k) => Math.max(m, +k + 1 || 0), 0));
  const e = sc[key] || (sc[key] = {});

  const exeQ = `"${exe}"`;
  const appid = (crc32(exeQ + NAME) | 0x80000000) >>> 0;
  const set = (k, v) => { e[getKey(e, k)] = v; };
  const def = (k, v) => { if (getVal(e, k) === undefined) set(k, v); };
  set('appid', { __int: appid | 0 });
  set('AppName', NAME);
  set('Exe', exeQ);
  set('StartDir', `"${path.dirname(exe)}\\"`);
  set('icon', exe);
  def('ShortcutPath', '');
  def('LaunchOptions', '--fullscreen');
  def('IsHidden', { __int: 0 });
  def('AllowDesktopConfig', { __int: 1 });
  def('AllowOverlay', { __int: 1 });
  def('OpenVR', { __int: 0 });
  def('Devkit', { __int: 0 });
  def('DevkitGameID', '');
  def('DevkitOverrideAppID', { __int: 0 });
  def('LastPlayTime', { __int: 0 });
  def('FlatpakAppID', '');
  def('tags', {});

  if (fs.existsSync(file)) await fsp.copyFile(file, file + '.bootvideos-backup');
  await fsp.writeFile(file, writeBinVdf(d));

  // library artwork
  const grid = path.join(cfgDir, 'grid');
  await fsp.mkdir(grid, { recursive: true });
  const art = [['capsule.png', `${appid}p.png`], ['wide.png', `${appid}.png`], ['hero.png', `${appid}_hero.png`], ['logo.png', `${appid}_logo.png`]];
  for (const [src, dst] of art) { try { await fsp.copyFile(path.join(artDir, src), path.join(grid, dst)); } catch {} }
  return { appid };
}

module.exports = { readBinVdf, writeBinVdf, crc32, isRunning, bigPictureOpen, closeSteam, startSteam, addToSteam, isInSteam };

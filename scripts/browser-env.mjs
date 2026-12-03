// Shared, portable browser settings for the local test suites (Phase G, GAP-INT-CI).
// No box-only paths: the Chrome binary and the artifact folder are resolved at run time.
//   CHROME_PATH      override the Chrome/Chromium binary
//   SC_ARTIFACT_DIR  where screenshots and manifests are written (default: <tmp>/sc-test-artifacts)
import { existsSync, mkdirSync, mkdtempSync, accessSync, constants, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { deflateSync, inflateSync } from 'node:zlib';

export function chromePath() {
  const list = [process.env.CHROME_PATH, '/opt/google/chrome/chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].filter(Boolean);
  const hit = list.find(p => existsSync(p));
  if (!hit) throw new Error('No Chrome found. Set CHROME_PATH. Looked in: ' + list.join(', '));
  return hit;
}

export function artifactDir() {
  const wanted = process.env.SC_ARTIFACT_DIR || join(tmpdir(), 'sc-test-artifacts');
  try { mkdirSync(wanted, { recursive: true }); accessSync(wanted, constants.W_OK); return wanted; }
  catch { const fallback = join(tmpdir(), 'sc-test-artifacts-fallback'); mkdirSync(fallback, { recursive: true }); return fallback; }
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

// Launch headless Chrome with a FRESH profile and a free debugging port, and return a small CDP client.
// Why not `chrome --screenshot=...`: that one-shot mode never exits on a cold profile on the test box (see billing-ops check 22
// notes in V2_PHASE_G_PREDEPLOY_REPORT.md). CDP is what the other browser suites already use.
export async function launchChrome({ args = [] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'sc-chrome-'));
  const child = spawn(chromePath(), ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--remote-allow-origins=*', '--user-data-dir=' + dir, ...args, 'about:blank'], { stdio: 'ignore' });
  let wsUrl = '';
  for (let i = 0; i < 200 && !wsUrl; i++) {
    try { const [port, path] = readFileSync(join(dir, 'DevToolsActivePort'), 'utf8').trim().split('\n'); if (port && path) wsUrl = `ws://127.0.0.1:${port}${path}`; } catch { /* not there yet */ }
    if (!wsUrl) await sleep(100);
  }
  if (!wsUrl) { child.kill('SIGKILL'); throw new Error('chrome did not expose a debugging port within 20s'); }
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve); ws.addEventListener('error', () => reject(new Error('CDP socket failed'))); });
  let seq = 0; const pending = new Map();
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++seq; const timer = setTimeout(() => { pending.delete(id); reject(new Error('CDP timeout: ' + method)); }, 20000);
    pending.set(id, m => { clearTimeout(timer); m.error ? reject(new Error(method + ': ' + m.error.message)) : resolve(m.result); });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });
  async function page(url, { width, height, deviceScaleFactor = 1, mobile = false } = {}) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const s = (m, p) => send(m, p, sessionId);
    await s('Page.enable'); await s('Runtime.enable');
    await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile });
    await s('Page.navigate', { url });
    for (let i = 0; i < 100; i++) { const r = await s('Runtime.evaluate', { expression: 'document.readyState', returnByValue: true }); if (r.result.value === 'complete') break; await sleep(100); }
    return {
      evaluate: async expression => { const r = await s('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description)); return r.result.value; },
      screenshot: async () => Buffer.from((await s('Page.captureScreenshot', { format: 'png' })).data, 'base64'),
      close: () => send('Target.closeTarget', { targetId }).catch(() => {}),
    };
  }
  async function close() { try { ws.close(); } catch { /* already closed */ } child.kill('SIGKILL'); await sleep(100); try { rmSync(dir, { recursive: true, force: true }); } catch { /* best effort */ } }
  return { page, close };
}

// Width and height from a PNG header (IHDR). Throws when the bytes are not a PNG.
export function pngSize(buf) {
  if (!buf || buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47 || buf.toString('ascii', 12, 16) !== 'IHDR') throw new Error('not a PNG');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function pngChunk(type, data) {
  const name = Buffer.from(type);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([len, name, data, crc]);
}

// Decode an 8-bit non-interlaced RGB or RGBA PNG with the built-in inflater. Chrome screenshots are this shape.
export function decodePng(buf) {
  const size = pngSize(buf);
  let off = 8, bitDepth = 0, colorType = -1, interlace = 1;
  const idat = [];
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') { bitDepth = data[8]; colorType = data[9]; interlace = data[12]; }
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (bitDepth !== 8 || interlace !== 0 || (colorType !== 2 && colorType !== 6)) throw new Error('unsupported PNG (need 8-bit RGB or RGBA, no interlace)');
  const bpp = colorType === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = size.width * bpp;
  if (raw.length < size.height * (stride + 1)) throw new Error('PNG image data is short');
  const rgba = Buffer.alloc(size.width * size.height * 4);
  let prev = Buffer.alloc(stride);
  let p = 0;
  for (let y = 0; y < size.height; y++) {
    const filter = raw[p++];
    const row = Buffer.from(raw.subarray(p, p + stride));
    p += stride;
    for (let i = 0; i < stride; i++) {
      const left = i >= bpp ? row[i - bpp] : 0;
      const up = prev[i];
      const ul = i >= bpp ? prev[i - bpp] : 0;
      let pred = 0;
      if (filter === 1) pred = left;
      else if (filter === 2) pred = up;
      else if (filter === 3) pred = (left + up) >> 1;
      else if (filter === 4) {
        const pa = left + up - ul;
        const da = Math.abs(pa - left), db = Math.abs(pa - up), dc = Math.abs(pa - ul);
        pred = da <= db && da <= dc ? left : db <= dc ? up : ul;
      } else if (filter !== 0) throw new Error('bad PNG filter ' + filter);
      row[i] = (row[i] + pred) & 255;
    }
    for (let x = 0; x < size.width; x++) {
      const s = x * bpp, d = (y * size.width + x) * 4;
      rgba[d] = row[s]; rgba[d + 1] = row[s + 1]; rgba[d + 2] = row[s + 2]; rgba[d + 3] = bpp === 4 ? row[s + 3] : 255;
    }
    prev = row;
  }
  return { width: size.width, height: size.height, rgba };
}

export function encodePng(width, height, rgba) {
  if (rgba.length !== width * height * 4) throw new Error('PNG buffer length does not match the dimensions');
  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0))]);
}

// Side-by-side contact sheet. Header band is the same dark colour the old PIL script used; each screenshot is pasted under it.
// A decoded pixel from every source must survive, so a blank or shuffled sheet fails.
export function composeContactSheet(pngs) {
  const ims = pngs.map(buf => decodePng(buf));
  if (!ims.length) throw new Error('contact sheet has no screenshots');
  for (const im of ims) if (im.width < 8 || im.height < 8) throw new Error('screenshot is too small to be a page capture');
  const width = ims.reduce((sum, im) => sum + im.width, 0);
  const height = Math.max(...ims.map(im => im.height)) + 28;
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < rgba.length; i += 4) { rgba[i] = 14; rgba[i + 1] = 26; rgba[i + 2] = 39; rgba[i + 3] = 255; }
  let x0 = 0;
  for (const im of ims) {
    for (let y = 0; y < im.height; y++) {
      for (let x = 0; x < im.width; x++) {
        const s = (y * im.width + x) * 4;
        const d = ((y + 28) * width + x0 + x) * 4;
        rgba[d] = im.rgba[s]; rgba[d + 1] = im.rgba[s + 1]; rgba[d + 2] = im.rgba[s + 2]; rgba[d + 3] = im.rgba[s + 3];
      }
    }
    x0 += im.width;
  }
  const out = encodePng(width, height, rgba);
  const back = decodePng(out);
  if (back.width !== width || back.height !== height) throw new Error('contact sheet decoded to the wrong size');
  x0 = 0;
  for (const im of ims) {
    const sx = Math.min(12, im.width - 1), sy = Math.min(12, im.height - 1);
    const s = (sy * im.width + sx) * 4;
    const d = ((sy + 28) * width + x0 + sx) * 4;
    for (let c = 0; c < 4; c++) if (back.rgba[d + c] !== im.rgba[s + c]) throw new Error('contact sheet dropped a screenshot pixel');
    x0 += im.width;
  }
  return out;
}

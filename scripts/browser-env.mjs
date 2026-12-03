// Shared, portable browser settings for the local test suites (Phase G, GAP-INT-CI).
// No box-only paths: the Chrome binary and the artifact folder are resolved at run time.
//   CHROME_PATH      override the Chrome/Chromium binary
//   SC_ARTIFACT_DIR  where screenshots and manifests are written (default: <tmp>/sc-test-artifacts)
import { existsSync, mkdirSync, mkdtempSync, accessSync, constants, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';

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

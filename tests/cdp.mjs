import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BROWSER_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
].filter(Boolean);

export function findBrowserExecutable() {
  for (const candidate of BROWSER_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function killTree(pid) {
  if (!pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    try { process.kill(pid, 'SIGKILL'); } catch {}
  }
}

export async function launchHeadlessBrowser() {
  const exe = findBrowserExecutable();
  if (!exe) {
    throw new Error('No headless Chromium/Chrome/Edge executable found on this machine.');
  }

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mashal-cdp-'));
  const args = [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-default-apps',
    'about:blank'
  ];

  const proc = spawn(exe, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  const wsUrl = await new Promise((resolve, reject) => {
    let stderr = '';
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for browser DevTools WebSocket.\nStderr:\n${stderr.slice(0, 800)}`));
    }, 12000);

    proc.stderr.on('data', chunk => {
      stderr += chunk.toString();
      const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });

    proc.once('exit', code => {
      clearTimeout(timer);
      reject(new Error(`Browser exited prematurely (${code}).\nStderr:\n${stderr.slice(0, 800)}`));
    });
  });

  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', err => reject(new Error(`CDP WebSocket error: ${err?.message || err}`)), { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  const listeners = new Set();

  ws.addEventListener('message', event => {
    const msg = JSON.parse(String(event.data));
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(`CDP error (${msg.error.code}): ${msg.error.message}`));
      else resolve(msg.result);
    } else if (msg.method) {
      for (const fn of listeners) fn(msg);
    }
  });

  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    const payload = sessionId ? { id, method, params, sessionId } : { id, method, params };
    ws.send(JSON.stringify(payload));
  });

  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });

  const cdp = (method, params = {}) => send(method, params, sessionId);
  const consoleErrors = [];
  const pageErrors = [];

  listeners.add(msg => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === 'Runtime.exceptionThrown') {
      const desc = msg.params?.exceptionDetails?.exception?.description
        || msg.params?.exceptionDetails?.text
        || 'Uncaught runtime exception';
      pageErrors.push(desc);
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
      const text = (msg.params.args || []).map(a => a.value ?? a.description ?? '').join(' ');
      consoleErrors.push(text || 'console.error');
    }
  });

  await cdp('Page.enable');
  await cdp('Runtime.enable');
  await cdp('DOM.enable');
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true });

  async function evaluate(expression) {
    const res = await cdp('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true
    });
    if (res.exceptionDetails) {
      const detail = res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Evaluation failed';
      throw new Error(`Browser eval error: ${detail}`);
    }
    return res.result?.value;
  }

  async function setViewport({ width, height, mobile = false }) {
    await cdp('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: mobile ? 2 : 1,
      mobile
    });
  }

  async function navigate(url) {
    const loaded = new Promise(resolve => {
      const onMsg = msg => {
        if (msg.sessionId === sessionId && msg.method === 'Page.loadEventFired') {
          listeners.delete(onMsg);
          resolve();
        }
      };
      listeners.add(onMsg);
      setTimeout(() => {
        listeners.delete(onMsg);
        resolve();
      }, 10000);
    });
    await cdp('Page.navigate', { url });
    await loaded;
  }

  async function waitFor(fnExpression, timeoutMs = 10000, pollMs = 100) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const ok = await evaluate(`Boolean((${fnExpression})())`);
      if (ok) return true;
      await new Promise(r => setTimeout(r, pollMs));
    }
    throw new Error(`Timed out after ${timeoutMs}ms waiting for: ${fnExpression}`);
  }

  async function screenshot(outPath) {
    const { data } = await cdp('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
  }

  async function close() {
    try { await send('Browser.close'); } catch {}
    try { ws.close(); } catch {}
    killTree(proc.pid);
    try { proc.stdout?.destroy(); } catch {}
    try { proc.stderr?.destroy(); } catch {}
    try { proc.unref(); } catch {}
    await new Promise(r => setTimeout(r, 250));
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }

  return {
    evaluate,
    setViewport,
    navigate,
    waitFor,
    screenshot,
    close,
    getErrors: () => ({ consoleErrors: [...consoleErrors], pageErrors: [...pageErrors] }),
    clearErrors: () => {
      consoleErrors.length = 0;
      pageErrors.length = 0;
    }
  };
}

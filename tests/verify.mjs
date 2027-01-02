import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launchHeadlessBrowser } from './cdp.mjs';
import { extractZipEntry, readZipEntries } from './zip.mjs';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const opts = { only: null, screenshots: null, skipExeLaunch: false };
  for (const arg of argv) {
    if (arg.startsWith('--only=')) {
      opts.only = new Set(arg.slice(7).split(',').map(s => s.trim().toLowerCase()).filter(Boolean));
    } else if (arg.startsWith('--screenshots=')) {
      opts.screenshots = path.resolve(arg.slice(14));
    } else if (arg === '--skip-exe-launch') {
      opts.skipExeLaunch = true;
    }
  }
  return opts;
}

const OPTS = parseArgs(process.argv.slice(2));
const shouldRun = suiteKey => !OPTS.only || OPTS.only.has(suiteKey);

const results = [];
let currentSuite = '';

function snapshotFile(filePath) {
  if (!fs.existsSync(filePath)) return null;
  const st = fs.statSync(filePath);
  return { size: st.size, mtimeMs: st.mtimeMs };
}

const PROTECTED_FILES = [
  path.join(ROOT, 'mashal-db.json'),
  path.join(ROOT, 'config.json')
];
const initialSnapshots = PROTECTED_FILES.map(f => ({ file: f, snap: snapshotFile(f) }));

async function runTest(name, fn) {
  const label = currentSuite ? `${currentSuite} > ${name}` : name;
  const started = Date.now();
  try {
    await fn();
    const ms = Date.now() - started;
    console.log(`  [PASS] ${name} (${ms}ms)`);
    results.push({ label, status: 'pass', ms });
  } catch (err) {
    const ms = Date.now() - started;
    console.error(`  [FAIL] ${name} (${ms}ms): ${err?.stack || err?.message || err}`);
    results.push({ label, status: 'fail', ms, error: err?.message || String(err) });
  }
}

async function runSuite(key, title, fn) {
  if (!shouldRun(key)) return;
  currentSuite = title;
  console.log(`\n=== ${title} ===`);
  await fn();
  currentSuite = '';
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function isPortInUse(port, host = '127.0.0.1') {
  return new Promise(resolve => {
    const sock = net.connect({ port, host });
    sock.once('connect', () => {
      sock.destroy();
      resolve(true);
    });
    sock.once('error', () => resolve(false));
  });
}

function killTree(pid) {
  if (!pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    try { process.kill(pid, 'SIGKILL'); } catch {}
  }
}

function makeTempDir(prefix = 'mashal-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function cleanupDir(dir) {
  if (!dir) return;
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
}

function walkFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

function createSeedDb() {
  const now = Date.now();
  return {
    prefs: {
      uiVersion: 2,
      theme: 'light',
      userName: 'Mashal Khan',
      model: 'anthropic/claude-3.5-sonnet',
      system: 'You are Mashal AI.',
      temperature: 0.7,
      maxTokens: 2048,
      baseUrl: 'https://openrouter.ai/api/v1'
    },
    memories: [{ id: 'mem-1', text: 'Prefers concise executive summaries.' }],
    folders: ['Personal', 'Work'],
    chats: [
      {
        id: 'chat-flavour',
        title: 'Which flavour to retire',
        createdAt: now - 180000,
        updatedAt: now - 60000,
        pinned: false,
        archived: false,
        folder: 'Work',
        messages: [
          {
            role: 'user',
            displayContent: 'Compare mint chip to last summer and tell me which flavour to retire before Q4.',
            content: 'Compare mint chip to last summer and tell me which flavour to retire before Q4.\n\n### Attached Document: `sales-velocity-2026-q2.csv`\nINTERNAL_RAW_DOC_MARKER_DO_NOT_SHOW_IN_BUBBLE',
            files: [
              { name: 'sales-velocity-2026-q2.csv', kind: 'document', size: 24576 },
              { name: 'flavour-review.pdf', kind: 'document', size: 1258291 }
            ],
            timestamp: now - 120000
          },
          {
            role: 'assistant',
            thoughtText: 'Comparing Q2 weekend sales velocity and per-scoop margins across classic flavours.',
            thoughtDurationMs: 4000,
            toolCalls: [
              {
                id: 'tc-sales',
                name: 'query_sales',
                summary: '3 summers',
                status: 'done',
                detail: 'Aggregated Q2 2024-2026 store velocity and gross margin'
              }
            ],
            content: [
              'Mint chip is up 12% on last summer, and the whole gain sits on weekends [1]. Rocky road is the one to retire — down 6% year on year, lowest margin per scoop of the classics, and it does not recover in any store [2].',
              '',
              '```js',
              "const flavours = ['mint-chip', 'rocky-road'];",
              'console.log(flavours[1]);',
              '```'
            ].join('\n'),
            sources: [
              {
                title: 'Q2 Sales Velocity Report',
                url: 'https://example.com/sales-velocity',
                snippet: 'Mint chip weekend sales +12% YoY across 14 shops.'
              },
              {
                title: 'Classic Flavour Margin Review',
                url: 'https://example.com/flavour-review',
                snippet: 'Rocky road down 6% YoY with lowest margin per scoop.'
              }
            ],
            followUps: [
              'Draft the retirement announcement',
              'What replaces rocky road?',
              'Show the margin per scoop'
            ],
            timestamp: now - 60000
          }
        ]
      },
      {
        id: 'chat-price',
        title: 'Stage the price change',
        createdAt: now - 3600000,
        updatedAt: now - 3600000,
        pinned: false,
        archived: false,
        folder: 'Work',
        messages: [
          { role: 'user', content: 'Stage the summer price change.', timestamp: now - 3600000 }
        ]
      },
      {
        id: 'chat-banner',
        title: 'Summer campaign banner',
        createdAt: now - 3 * 86400000,
        updatedAt: now - 3 * 86400000,
        pinned: false,
        archived: false,
        folder: 'Personal',
        messages: [
          { role: 'user', content: 'Plan the summer campaign banner copy.', timestamp: now - 3 * 86400000 }
        ]
      }
    ]
  };
}

// ---------------------------------------------------------------------------
// Suite 1: Build, Secret Scan, Unit & Backend HTTP Contract Checks
// ---------------------------------------------------------------------------
await runSuite('unit', 'Build, Secret Scan, Unit & HTTP Contracts', async () => {
  const distDir = path.join(ROOT, 'public', 'app');
  const indexHtmlPath = path.join(distDir, 'index.html');

  await runTest('Production Vite build exists and contains no secret API keys', async () => {
    assert.ok(fs.existsSync(indexHtmlPath), 'public/app/index.html is missing (run npm run build)');
    const html = fs.readFileSync(indexHtmlPath, 'utf8');
    assert.ok(html.includes('<div id="root">'), 'public/app/index.html missing React root mount');
    assert.match(html, /\.js/i, 'public/app/index.html missing built JS reference');
    assert.match(html, /\.css/i, 'public/app/index.html missing built CSS reference');

    const assetsDir = path.join(distDir, 'assets');
    assert.ok(fs.existsSync(assetsDir), 'public/app/assets directory is missing');
    const assetFiles = fs.readdirSync(assetsDir);
    assert.ok(assetFiles.some(f => f.endsWith('.js')), 'No built .js bundle found in public/app/assets');
    assert.ok(assetFiles.some(f => f.endsWith('.css')), 'No built .css bundle found in public/app/assets');

    // Collect any configured keys from local config.json (if plaintext) to ensure zero leakage into bundle
    const secretLiterals = [];
    const cfgPath = path.join(ROOT, 'config.json');
    if (fs.existsSync(cfgPath)) {
      try {
        const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
        for (const k of ['apiKey', 'searchApiKey']) {
          if (typeof cfg[k] === 'string' && cfg[k].trim().length >= 8) {
            secretLiterals.push(cfg[k].trim());
          }
        }
      } catch {}
    }

    const builtTextFiles = walkFiles(distDir).filter(f => /\.(html|js|css)$/i.test(f));
    for (const file of builtTextFiles) {
      const content = fs.readFileSync(file, 'utf8');
      assert.ok(!/sk-or-v1-[A-Za-z0-9]{12,}/.test(content), `Potential OpenRouter key leaked in ${path.relative(ROOT, file)}`);
      assert.ok(!/tvly-[A-Za-z0-9-]{12,}/.test(content), `Potential Tavily key leaked in ${path.relative(ROOT, file)}`);
      for (const secret of secretLiterals) {
        assert.ok(!content.includes(secret), `Configured secret key leaked in ${path.relative(ROOT, file)}`);
      }
    }
  });

  await runTest('src/data.js mergePrefs performs uiVersion 2 light migration cleanly', async () => {
    const dataMod = await import(pathToFileURL(path.join(ROOT, 'src', 'data.js')).href);
    assert.equal(dataMod.DEFAULT_PREFS.theme, 'light', 'DEFAULT_PREFS.theme should default to light');
    assert.equal(dataMod.DEFAULT_PREFS.uiVersion, 2, 'DEFAULT_PREFS.uiVersion should be 2');

    const fresh = dataMod.mergePrefs(null);
    assert.equal(fresh.theme, 'light');
    assert.equal(fresh.uiVersion, 2);

    // Existing v1 dark user gets migrated once to light while keeping userName
    const migrated = dataMod.mergePrefs({ theme: 'dark', userName: 'khan', model: 'openai/gpt-4o' });
    assert.equal(migrated.theme, 'light');
    assert.equal(migrated.uiVersion, 2);
    assert.equal(migrated.userName, 'khan');
    assert.equal(migrated.model, 'openai/gpt-4o');

    // Subsequent toggle to dark with uiVersion: 2 is preserved
    const toggledDark = dataMod.mergePrefs({ uiVersion: 2, theme: 'dark', userName: 'khan' });
    assert.equal(toggledDark.theme, 'dark');
    assert.equal(toggledDark.uiVersion, 2);
    assert.equal(toggledDark.userName, 'khan');
  });

  await runTest('src/utils.js token estimation, date grouping, model label, and follow-ups work', async () => {
    const utils = await import(pathToFileURL(path.join(ROOT, 'src', 'utils.js')).href);
    assert.equal(typeof utils.estimateTokens, 'function', 'estimateTokens export missing');
    assert.equal(typeof utils.estimateChatContext, 'function', 'estimateChatContext export missing');
    assert.equal(typeof utils.groupChatsByDate, 'function', 'groupChatsByDate export missing');
    assert.equal(typeof utils.formatShortModelName, 'function', 'formatShortModelName export missing');
    assert.equal(typeof utils.generateFollowUps, 'function', 'generateFollowUps export missing');

    assert.equal(utils.estimateTokens(''), 0);
    assert.equal(utils.estimateTokens('abcd'), 1);
    assert.equal(utils.estimateTokens('abcde'), 2);

    const ctx = utils.estimateChatContext([
      { role: 'user', content: 'A'.repeat(4000), images: [{ dataUrl: 'data:image/png;base64,AA==' }] },
      { role: 'assistant', content: 'B'.repeat(4000) }
    ], 'anthropic/claude-3.5-sonnet');
    assert.ok(ctx && typeof ctx === 'object', 'estimateChatContext must return an object');
    assert.ok(Number.isFinite(ctx.used) && ctx.used >= 2000, `Expected used >= 2000, got ${ctx.used}`);
    assert.ok(Number.isFinite(ctx.limit) && ctx.limit >= 100000, `Expected limit >= 100000, got ${ctx.limit}`);
    const label = ctx.label || ctx.text || '';
    assert.match(label, /^(?:<1|\d+(?:\.\d+)?)k\/\d+k$/, `Unexpected context label: "${label}"`);

    const now = Date.now();
    const groups = utils.groupChatsByDate([
      { id: '1', title: 'Pinned', pinned: true, updatedAt: now - 20 * 86400000 },
      { id: '2', title: 'Today', pinned: false, updatedAt: now - 1000 },
      { id: '3', title: 'Recent', pinned: false, updatedAt: now - 3 * 86400000 },
      { id: '4', title: 'Old', pinned: false, updatedAt: now - 20 * 86400000 }
    ], now);
    assert.ok(groups && typeof groups === 'object' && !Array.isArray(groups), 'groupChatsByDate should return { pinned, today, previous7Days, older }');
    assert.deepEqual(groups.pinned.map(c => c.id), ['1'], 'Expected pinned group to contain chat 1');
    assert.deepEqual(groups.today.map(c => c.id), ['2'], 'Expected today group to contain chat 2');
    assert.deepEqual(groups.previous7Days.map(c => c.id), ['3'], 'Expected previous7Days group to contain chat 3');
    assert.deepEqual(groups.older.map(c => c.id), ['4'], 'Expected older group to contain chat 4');

    const shortName = utils.formatShortModelName('anthropic/claude-3.5-sonnet');
    assert.ok(typeof shortName === 'string' && shortName.length > 0 && !shortName.includes('anthropic/'), `Unexpected short model name: ${shortName}`);

    const followUps = utils.generateFollowUps(
      'Compare mint chip to last summer and tell me which flavour to retire.',
      'Mint chip is up 12% and rocky road is down 6% year on year.'
    );
    assert.ok(Array.isArray(followUps) && followUps.length >= 2 && followUps.length <= 4, 'generateFollowUps should return 2-4 items');
    assert.ok(followUps.every(q => typeof q === 'string' && q.trim().length > 3), 'Every follow-up must be a non-empty string');
  });

  await runTest('server.js HTTP contracts (/api/db, /api/settings, /api/extract, /api/generate-file) run cleanly in isolated dir', async () => {
    const tmpDir = makeTempDir('mashal-http-');
    const existingDbPath = path.join(ROOT, 'mashal-db.json');
    if (fs.existsSync(existingDbPath)) {
      fs.copyFileSync(existingDbPath, path.join(tmpDir, 'mashal-db.json'));
    }

    const startServer = require(path.join(ROOT, 'server.js'));
    const srv = await startServer({ port: 0, dir: tmpDir });
    const base = `http://127.0.0.1:${srv.address().port}`;
    try {
      const homeRes = await fetch(`${base}/`);
      assert.equal(homeRes.status, 200);
      const homeHtml = await homeRes.text();
      assert.match(homeHtml, /Mashal AI/i);

      const dbRes = await fetch(`${base}/api/db`);
      assert.equal(dbRes.status, 200);
      const dbJson = await dbRes.json();
      assert.ok(Array.isArray(dbJson.chats), '/api/db should return chats array');
      assert.ok(Array.isArray(dbJson.memories), '/api/db should return memories array');
      assert.ok(Array.isArray(dbJson.folders), '/api/db should return folders array');

      const nextChats = [...dbJson.chats, { id: 'verify-chat-1', title: 'Verify Contract', messages: [], updatedAt: Date.now() }];
      const saveRes = await fetch(`${base}/api/db`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chats: nextChats })
      });
      assert.equal(saveRes.status, 200);
      assert.equal((await saveRes.json()).ok, true);

      const dbAfter = await (await fetch(`${base}/api/db`)).json();
      assert.ok(dbAfter.chats.some(c => c.id === 'verify-chat-1'), 'Saved chat should persist in /api/db');

      const settingsRes = await fetch(`${base}/api/settings`);
      assert.equal(settingsRes.status, 200);
      const settingsJson = await settingsRes.json();
      assert.equal(typeof settingsJson.baseUrl, 'string');
      assert.equal(typeof settingsJson.hasKey, 'boolean');
      assert.equal(typeof settingsJson.hasSearchKey, 'boolean');
      assert.equal('apiKey' in settingsJson, false, '/api/settings must never return apiKey');
      assert.equal('searchApiKey' in settingsJson, false, '/api/settings must never return searchApiKey');

      const badSettings = await fetch(`${base}/api/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ baseUrl: 'not-a-valid-url' })
      });
      assert.equal(badSettings.status, 400);

      const csvB64 = Buffer.from('flavour,delta\nmint-chip,+12%\nrocky-road,-6%\n', 'utf8').toString('base64');
      const extractRes = await fetch(`${base}/api/extract`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'sales.csv',
          type: 'text/csv',
          dataUrl: `data:text/csv;base64,${csvB64}`
        })
      });
      assert.equal(extractRes.status, 200);
      const extracted = await extractRes.json();
      assert.equal(extracted.kind, 'document');
      assert.match(extracted.text, /mint-chip/);

      const badExtract = await fetch(`${base}/api/extract`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'bad.exe', type: 'application/octet-stream', dataUrl: '' })
      });
      assert.equal(badExtract.status, 400);

      const genRes = await fetch(`${base}/api/generate-file`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          format: 'csv',
          filename: 'verify-report',
          content: 'flavour,margin\nmint-chip,42\n'
        })
      });
      assert.equal(genRes.status, 200);
      const genData = await genRes.json();
      assert.ok(genData.filename && genData.mime && genData.base64, '/api/generate-file should return filename, mime, and base64');
      assert.match(Buffer.from(genData.base64, 'base64').toString('utf8'), /mint-chip,42/);
    } finally {
      srv.closeAllConnections?.();
      await new Promise(resolve => srv.close(resolve));
      cleanupDir(tmpDir);
    }
  });

  await runTest('server.js MASHAL_ALLOW_LAN=1 supports OPTIONS CORS preflight and LAN Host headers', async () => {
    const tmpDir = makeTempDir('mashal-lan-');
    const port = await getFreePort();
    const serverScript = [
      `const start = require(${JSON.stringify(path.join(ROOT, 'server.js'))});`,
      `start({ port: ${port}, dir: ${JSON.stringify(tmpDir)} }).then(() => console.log('LAN_READY'));`
    ].join('\n');

    const child = spawn(process.execPath, ['-e', serverScript], {
      cwd: ROOT,
      env: { ...process.env, MASHAL_ALLOW_LAN: '1' },
      stdio: ['ignore', 'pipe', 'pipe']
    });

    try {
      await new Promise((resolve, reject) => {
        let out = '';
        let err = '';
        const timer = setTimeout(() => reject(new Error(`LAN server start timeout.\nOut:${out}\nErr:${err}`)), 8000);
        child.stdout.on('data', d => {
          out += d.toString();
          if (out.includes('LAN_READY')) {
            clearTimeout(timer);
            resolve();
          }
        });
        child.stderr.on('data', d => { err += d.toString(); });
        child.once('exit', code => {
          clearTimeout(timer);
          reject(new Error(`LAN server exited (${code}).\nErr:${err}`));
        });
      });

      const preflight = await fetch(`http://127.0.0.1:${port}/api/db`, {
        method: 'OPTIONS',
        headers: {
          Host: `192.168.1.50:${port}`,
          Origin: 'http://192.168.1.50',
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'Content-Type'
        }
      });
      assert.equal(preflight.status, 204, `Expected 204 on CORS OPTIONS preflight, got ${preflight.status}`);
      assert.ok(preflight.headers.get('access-control-allow-origin'), 'Missing Access-Control-Allow-Origin header on preflight');
      assert.match(preflight.headers.get('access-control-allow-methods') || '', /POST/i, 'Missing POST in Access-Control-Allow-Methods');

      const lanGet = await fetch(`http://127.0.0.1:${port}/api/settings`, {
        headers: {
          Host: `192.168.1.50:${port}`,
          Origin: 'http://localhost'
        }
      });
      assert.equal(lanGet.status, 200, `Expected 200 on LAN GET /api/settings, got ${lanGet.status}`);
      assert.ok(lanGet.headers.get('access-control-allow-origin'), 'Missing Access-Control-Allow-Origin on /api/settings');
    } finally {
      killTree(child.pid);
      cleanupDir(tmpDir);
    }
  });
});

// ---------------------------------------------------------------------------
// Suite 2: UI & Responsive Layout Verification (Desktop 1280x800 & Mobile 390x844)
// ---------------------------------------------------------------------------
await runSuite('ui', 'UI & Responsive Layout Verification (Desktop & Mobile)', async () => {
  const tmpDir = makeTempDir('mashal-ui-');
  fs.writeFileSync(path.join(tmpDir, 'mashal-db.json'), JSON.stringify(createSeedDb()), 'utf8');
  const startServer = require(path.join(ROOT, 'server.js'));
  const srv = await startServer({ port: 0, dir: tmpDir });
  const baseUrl = `http://127.0.0.1:${srv.address().port}`;
  let browser;

  try {
    browser = await launchHeadlessBrowser();

    await runTest('Desktop (1280x800) matches light template, sidebar, thread, citations, composer & existing views', async () => {
      browser.clearErrors();
      await browser.setViewport({ width: 1280, height: 800, mobile: false });
      await browser.navigate(baseUrl);
      await browser.waitFor(() =>
        document.body.innerText.includes('Which flavour to retire') &&
        document.body.innerText.includes('What can I help you with?')
      , 12000);

      // Open the seeded conversation from the sidebar
      await browser.evaluate(`(() => {
        const chatBtn = Array.from(document.querySelectorAll('aside button, .sidebar button')).find(b =>
          (b.textContent || '').includes('Which flavour to retire')
        );
        if (!chatBtn) throw new Error('Seeded chat button not found in desktop sidebar');
        chatBtn.click();
      })()`);

      await browser.waitFor(() =>
        document.body.innerText.includes('Thought for') &&
        document.body.innerText.includes('flavours[1]')
      , 12000);

      const desktopAudit = await browser.evaluate(`(() => {
        const parseRgb = str => {
          const m = String(str || '').match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/);
          if (!m) return null;
          return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
        };
        const lum = c => 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
        const effectiveBg = el => {
          let cur = el;
          while (cur) {
            const c = parseRgb(getComputedStyle(cur).backgroundColor);
            if (c && c.a > 0.05) return c;
            cur = cur.parentElement;
          }
          return { r: 255, g: 255, b: 255, a: 1 };
        };

        const theme = document.documentElement.getAttribute('data-theme');
        const sidebar = document.querySelector('aside, .sidebar');
        const main = document.querySelector('main, .main, .chat-pane');
        const sidebarRect = sidebar ? sidebar.getBoundingClientRect() : null;
        const mainRect = main ? main.getBoundingClientRect() : null;
        const mainBg = effectiveBg(main || document.body);
        const sidebarBg = sidebar ? effectiveBg(sidebar) : null;

        const bodyText = document.body.innerText;
        const newChatBtn = Array.from(document.querySelectorAll('button, a')).find(el => /new chat/i.test(el.textContent || ''));
        const searchInput = document.querySelector('input[placeholder*="Search" i]');

        // Topbar & Context Ring
        const topbar = document.querySelector('header, .topbar');
        const topbarText = topbar ? topbar.innerText : '';
        const hasContextCounter = /(?:<1|\\d+(?:\\.\\d+)?)k\\/\\d+k/.test(topbarText) || /(?:<1|\\d+(?:\\.\\d+)?)k\\/\\d+k/.test(bodyText);
        const hasContextRing = Boolean(topbar && topbar.querySelector('svg circle'));

        // User bubble check (displayContent shown, raw doc dump NOT shown, dark bubble, right-aligned)
        const promptSpan = Array.from(document.querySelectorAll('*')).find(el =>
          el.children.length === 0 && (el.textContent || '').includes('Compare mint chip to last summer')
        );
        let bubbleEl = promptSpan;
        while (bubbleEl && bubbleEl !== document.body) {
          const bg = parseRgb(getComputedStyle(bubbleEl).backgroundColor);
          if (bg && bg.a > 0.5 && lum(bg) < 70) break;
          bubbleEl = bubbleEl.parentElement;
        }
        const bubbleRect = bubbleEl && bubbleEl !== document.body ? bubbleEl.getBoundingClientRect() : null;
        const bubbleBg = bubbleEl && bubbleEl !== document.body ? parseRgb(getComputedStyle(bubbleEl).backgroundColor) : null;
        const bubbleText = bubbleEl ? bubbleEl.innerText : '';

        // Code block integrity vs citation pills
        const preText = Array.from(document.querySelectorAll('.code-block, pre, code')).map(el => el.textContent || '').join('\\n');
        const codeHasArrayIndex = preText.includes('flavours[1]');
        const codeHasCitationButton = Boolean(document.querySelector('.code-block .cite-pill, pre .cite-pill, code .cite-pill'));
        const citationPills = Array.from(document.querySelectorAll('button.cite-pill')).filter(el => {
          const t = (el.textContent || '').trim();
          return (t === '1' || t === '2') && !el.closest('.code-block, pre, code');
        });

        // Composer checks
        const textarea = document.querySelector('textarea');
        const paperclipBtn = Array.from(document.querySelectorAll('button')).find(b =>
          /attach|paperclip|file/i.test(b.getAttribute('aria-label') || b.getAttribute('title') || '')
        );
        const sendBtn = Array.from(document.querySelectorAll('button')).find(b =>
          /send/i.test(b.getAttribute('aria-label') || b.getAttribute('title') || '')
        );

        return {
          theme,
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
          sidebarWidth: sidebarRect ? sidebarRect.width : 0,
          sidebarBgLum: sidebarBg ? lum(sidebarBg) : 0,
          mainBgLum: lum(mainBg),
          hasBrand: bodyText.includes('Mashal'),
          hasNewChat: Boolean(newChatBtn),
          hasSearchInput: Boolean(searchInput),
          hasToday: /\\bTODAY\\b/i.test(bodyText),
          hasPrev7: /PREVIOUS 7 DAYS/i.test(bodyText),
          hasProfileName: bodyText.includes('Mashal Khan'),
          hasTopbarTitle: topbarText.includes('Which flavour to retire'),
          hasContextCounter,
          hasContextRing,
          bubbleRightAligned: Boolean(bubbleRect && mainRect && bubbleRect.left > mainRect.left + mainRect.width * 0.25),
          bubbleDarkLum: bubbleBg ? lum(bubbleBg) : 999,
          bubbleShowsDisplayContent: bubbleText.includes('Compare mint chip to last summer'),
          bubbleHidesRawDocDump: !bodyText.includes('INTERNAL_RAW_DOC_MARKER_DO_NOT_SHOW_IN_BUBBLE'),
          hasAttachments: bodyText.includes('sales-velocity-2026-q2.csv') && bodyText.includes('flavour-review.pdf'),
          hasThoughtLabel: /Thought for\\s+4\\.0s/i.test(bodyText),
          hasToolPill: bodyText.includes('query_sales') && bodyText.includes('3 summers'),
          hasSourcesLabel: bodyText.includes('Sources'),
          hasFollowUps: /FOLLOW-UPS/i.test(bodyText) && bodyText.includes('Draft the retirement announcement') && bodyText.includes('What replaces rocky road?') && bodyText.includes('Show the margin per scoop'),
          codeHasArrayIndex,
          codeHasCitationButton,
          citationPillCount: citationPills.length,
          hasComposer: Boolean(textarea && paperclipBtn && sendBtn)
        };
      })()`);

      assert.equal(desktopAudit.theme, 'light', `Expected data-theme="light", got "${desktopAudit.theme}"`);
      assert.ok(desktopAudit.mainBgLum > 235, `Expected white/light main background, got lum=${desktopAudit.mainBgLum}`);
      assert.ok(desktopAudit.sidebarBgLum > 230, `Expected light sidebar background, got lum=${desktopAudit.sidebarBgLum}`);
      assert.ok(desktopAudit.sidebarWidth >= 200, `Expected expanded desktop sidebar >= 200px, got ${desktopAudit.sidebarWidth}`);
      assert.ok(desktopAudit.scrollWidth <= desktopAudit.clientWidth, 'Desktop horizontal overflow detected');
      assert.ok(desktopAudit.hasBrand, 'Missing Mashal AI brand in sidebar');
      assert.ok(desktopAudit.hasNewChat, 'Missing + New chat button');
      assert.ok(desktopAudit.hasSearchInput, 'Missing Search chats input');
      assert.ok(desktopAudit.hasToday, 'Missing TODAY date group header');
      assert.ok(desktopAudit.hasPrev7, 'Missing PREVIOUS 7 DAYS date group header');
      assert.ok(desktopAudit.hasProfileName, 'Missing user profile name Mashal Khan');
      assert.ok(desktopAudit.hasTopbarTitle, 'Missing active chat title in topbar');
      assert.ok(desktopAudit.hasContextCounter && desktopAudit.hasContextRing, 'Missing Xk/200k context ring in topbar');
      assert.ok(desktopAudit.bubbleRightAligned && desktopAudit.bubbleDarkLum < 60, 'User bubble must be right-aligned and dark');
      assert.ok(desktopAudit.bubbleShowsDisplayContent && desktopAudit.bubbleHidesRawDocDump, 'User bubble should render displayContent without raw extracted doc text');
      assert.ok(desktopAudit.hasAttachments, 'Missing embedded attachment file chips in user bubble');
      assert.ok(desktopAudit.hasThoughtLabel, 'Missing Thought for 4.0s disclosure');
      assert.ok(desktopAudit.hasToolPill, 'Missing query_sales tool pill');
      assert.ok(desktopAudit.hasSourcesLabel, 'Missing Sources disclosure row');
      assert.ok(desktopAudit.hasFollowUps, 'Missing FOLLOW-UPS section and chips');
      assert.ok(desktopAudit.codeHasArrayIndex && !desktopAudit.codeHasCitationButton, 'Code block arr[1] / flavours[1] must not be converted into citation pill');
      assert.ok(desktopAudit.citationPillCount >= 2, `Expected >= 2 citation pills [1],[2], found ${desktopAudit.citationPillCount}`);
      assert.ok(desktopAudit.hasComposer, 'Missing bottom composer textarea/paperclip/send controls');

      // Test interactive Thought & Sources disclosure + Sidebar collapse/expand
      const interactiveCheck = await browser.evaluate(`(async () => {
        const thoughtBtn = Array.from(document.querySelectorAll('button')).find(b => /Thought for/i.test(b.textContent || ''));
        thoughtBtn?.click();
        await new Promise(r => setTimeout(r, 80));
        const thoughtExpanded = document.body.innerText.includes('Comparing Q2 weekend sales velocity');

        const sourcesBtn = Array.from(document.querySelectorAll('button')).find(b => /Sources/i.test(b.textContent || ''));
        sourcesBtn?.click();
        await new Promise(r => setTimeout(r, 80));
        const sourcesExpanded = document.body.innerText.includes('Q2 Sales Velocity Report');

        const collapseBtn = Array.from(document.querySelectorAll('aside button, .sidebar button')).find(b =>
          b.getBoundingClientRect().width > 0 &&
          /collapse|sidebar|toggle/i.test(b.getAttribute('aria-label') || b.getAttribute('title') || '')
        );
        collapseBtn?.click();
        await new Promise(r => setTimeout(r, 260));
        const sbAfterCollapse = document.querySelector('aside, .sidebar');
        const collapsedWidth = sbAfterCollapse ? sbAfterCollapse.getBoundingClientRect().width : 0;

        const expandBtn = Array.from(document.querySelectorAll('header button, .topbar button')).find(b =>
          b.getBoundingClientRect().width > 0 &&
          /sidebar|menu|expand|toggle/i.test(b.getAttribute('aria-label') || b.getAttribute('title') || '')
        );
        expandBtn?.click();
        await new Promise(r => setTimeout(r, 260));
        const sbAfterExpand = document.querySelector('aside, .sidebar');
        const expandedWidth = sbAfterExpand ? sbAfterExpand.getBoundingClientRect().width : 0;

        return { thoughtExpanded, sourcesExpanded, collapsedWidth, expandedWidth };
      })()`);

      assert.ok(interactiveCheck.thoughtExpanded, 'Clicking Thought for 4.0s should reveal reasoning trace');
      assert.ok(interactiveCheck.sourcesExpanded, 'Clicking Sources should reveal source links');
      assert.ok(interactiveCheck.collapsedWidth < 40, `Expected collapsed sidebar width < 40px, got ${interactiveCheck.collapsedWidth}`);
      assert.ok(interactiveCheck.expandedWidth >= 200, `Expected re-expanded sidebar width >= 200px, got ${interactiveCheck.expandedWidth}`);

      if (OPTS.screenshots) {
        await browser.screenshot(path.join(OPTS.screenshots, 'desktop-1280x800.png'));
      }

      // Sanity check existing views: Settings, Studio & Files, AI Tools (MODULES)
      const existingViewsCheck = await browser.evaluate(`(async () => {
        const isVisible = el => Boolean(el && el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0);
        const clickByTextOrLabel = re => {
          const btn = Array.from(document.querySelectorAll('button')).find(b =>
            isVisible(b) && (
              re.test(b.textContent || '') ||
              re.test(b.getAttribute('aria-label') || '') ||
              re.test(b.getAttribute('title') || '')
            )
          );
          btn?.click();
          return Boolean(btn);
        };
        const closeOverlay = async () => {
          const overlaySelector = '.modal-overlay, .settings-overlay, .studio-overlay';
          const closeBtn = Array.from(document.querySelectorAll('.modal-overlay button, .settings-overlay button, .studio-overlay button, .tools-modal-card button')).find(b =>
            isVisible(b) && (
              /close/i.test(b.getAttribute('aria-label') || b.getAttribute('title') || '') ||
              (b.textContent || '').trim() === 'Close'
            )
          );
          if (closeBtn) closeBtn.click();
          else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          const deadline = Date.now() + 1200;
          while (Date.now() < deadline && document.querySelector(overlaySelector)) {
            await new Promise(r => setTimeout(r, 40));
          }
          return !document.querySelector(overlaySelector);
        };

        const clickedSettings = clickByTextOrLabel(/settings/i);
        await new Promise(r => setTimeout(r, 200));
        const settingsOpened = /AI Providers|Appearance/i.test(document.body.innerText);
        const settingsClosed = await closeOverlay();

        const clickedStudio = clickByTextOrLabel(/studio/i);
        await new Promise(r => setTimeout(r, 350));
        const studioOpened = /Preview|File Creator|Image/i.test(document.body.innerText);
        const studioClosed = await closeOverlay();

        const clickedTools = clickByTextOrLabel(/ai tools/i);
        await new Promise(r => setTimeout(r, 250));
        const toolsOpened = /Python/i.test(document.body.innerText) && /Web Research/i.test(document.body.innerText);
        const toolsClosed = await closeOverlay();

        return {
          clickedSettings, settingsOpened, settingsClosed,
          clickedStudio, studioOpened, studioClosed,
          clickedTools, toolsOpened, toolsClosed
        };
      })()`);

      assert.ok(existingViewsCheck.clickedSettings && existingViewsCheck.settingsOpened && existingViewsCheck.settingsClosed, 'Settings failed to open or close cleanly');
      assert.ok(existingViewsCheck.clickedStudio && existingViewsCheck.studioOpened && existingViewsCheck.studioClosed, 'Artifacts Studio failed to open or close cleanly');
      assert.ok(existingViewsCheck.clickedTools && existingViewsCheck.toolsOpened && existingViewsCheck.toolsClosed, 'AI Tools (MODULES) failed to open or close cleanly');

      const { consoleErrors, pageErrors } = browser.getErrors();
      assert.deepEqual(pageErrors, [], `Uncaught page errors on desktop: ${pageErrors.join(' | ')}`);
      assert.deepEqual(consoleErrors, [], `Console errors on desktop: ${consoleErrors.join(' | ')}`);
    });

    await runTest('Mobile (390x844) renders template layout cleanly without overflow and toggles drawer', async () => {
      browser.clearErrors();
      await browser.setViewport({ width: 390, height: 844, mobile: true });
      await browser.navigate(baseUrl);
      await browser.waitFor(() => document.body.innerText.includes('What can I help you with?'), 12000);
      await new Promise(r => setTimeout(r, 200));

      // Verify sidebar is off-canvas by default on mobile, then open drawer and select the seeded chat
      const mobileInitial = await browser.evaluate(`(() => {
        const sb = document.querySelector('aside, .sidebar');
        const sbRect = sb ? sb.getBoundingClientRect() : null;
        return {
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
          sidebarOffCanvas: !sbRect || sbRect.right <= 2 || sbRect.width === 0 || getComputedStyle(sb).display === 'none'
        };
      })()`);
      assert.ok(
        mobileInitial.scrollWidth <= mobileInitial.clientWidth,
        `Mobile initial horizontal overflow: scrollWidth=${mobileInitial.scrollWidth} > clientWidth=${mobileInitial.clientWidth}`
      );
      assert.ok(mobileInitial.sidebarOffCanvas, 'Mobile sidebar should be hidden off-canvas by default');

      const drawerCheck = await browser.evaluate(`(async () => {
        const toggleBtn = Array.from(document.querySelectorAll('header button, .topbar button')).find(b =>
          b.getBoundingClientRect().width > 0 &&
          /sidebar|menu|drawer|toggle/i.test(b.getAttribute('aria-label') || b.getAttribute('title') || '')
        );
        toggleBtn?.click();
        await new Promise(r => setTimeout(r, 260));
        const sb = document.querySelector('aside, .sidebar');
        const openedRect = sb ? sb.getBoundingClientRect() : null;
        const chatBtn = Array.from(document.querySelectorAll('aside button, .sidebar button')).find(b =>
          (b.textContent || '').includes('Which flavour to retire')
        );
        const opened = Boolean(openedRect && openedRect.right > 150 && openedRect.left >= -2);
        chatBtn?.click();
        return { clicked: Boolean(toggleBtn), opened, chatFound: Boolean(chatBtn) };
      })()`);
      assert.ok(drawerCheck.clicked && drawerCheck.opened, 'Mobile drawer toggle failed to open sidebar');
      assert.ok(drawerCheck.chatFound, 'Seeded chat not found inside mobile sidebar drawer');

      await browser.waitFor(() =>
        document.body.innerText.includes('Thought for') &&
        document.body.innerText.includes('Show the margin per scoop')
      , 12000);
      await new Promise(r => setTimeout(r, 250));

      const mobileAudit = await browser.evaluate(`(() => {
        const sb = document.querySelector('aside, .sidebar');
        const sbRect = sb ? sb.getBoundingClientRect() : null;
        const sidebarOffCanvas = !sbRect || sbRect.right <= 2 || sbRect.width === 0 || getComputedStyle(sb).display === 'none';
        const bodyText = document.body.innerText;
        const textarea = document.querySelector('textarea');
        const taRect = textarea ? textarea.getBoundingClientRect() : null;
        return {
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
          sidebarOffCanvas,
          hasTitle: bodyText.includes('Which flavour to retire'),
          hasContext: /(?:<1|\\d+(?:\\.\\d+)?)k\\/\\d+k/.test(bodyText),
          hasAttachments: bodyText.includes('sales-velocity-2026-q2.csv'),
          hasThought: /Thought for\\s+4\\.0s/i.test(bodyText),
          hasTool: bodyText.includes('query_sales'),
          hasSources: bodyText.includes('Sources'),
          hasFollowUps: /FOLLOW-UPS/i.test(bodyText) && bodyText.includes('Show the margin per scoop'),
          composerInsideViewport: Boolean(taRect && taRect.bottom <= 844 && taRect.right <= 390)
        };
      })()`);

      assert.ok(
        mobileAudit.scrollWidth <= mobileAudit.clientWidth,
        `Mobile horizontal overflow: scrollWidth=${mobileAudit.scrollWidth} > clientWidth=${mobileAudit.clientWidth}`
      );
      assert.ok(mobileAudit.sidebarOffCanvas, 'Mobile sidebar drawer should close after selecting a chat');
      assert.ok(mobileAudit.hasTitle && mobileAudit.hasContext, 'Mobile topbar missing title or context ring');
      assert.ok(mobileAudit.hasAttachments && mobileAudit.hasThought && mobileAudit.hasTool && mobileAudit.hasSources && mobileAudit.hasFollowUps, 'Mobile thread missing template elements');
      assert.ok(mobileAudit.composerInsideViewport, 'Mobile composer does not fit inside 390x844 viewport');

      if (OPTS.screenshots) {
        await browser.screenshot(path.join(OPTS.screenshots, 'mobile-390x844.png'));
      }

      const { consoleErrors, pageErrors } = browser.getErrors();
      assert.deepEqual(pageErrors, [], `Uncaught page errors on mobile: ${pageErrors.join(' | ')}`);
      assert.deepEqual(consoleErrors, [], `Console errors on mobile: ${consoleErrors.join(' | ')}`);
    });
  } finally {
    if (browser) await browser.close();
    srv.closeAllConnections?.();
    await new Promise(resolve => srv.close(resolve));
    cleanupDir(tmpDir);
  }
});

// ---------------------------------------------------------------------------
// Suite 3: Windows run.bat & .exe Verification
// ---------------------------------------------------------------------------
await runSuite('win', 'Windows Launcher (run.bat) & Executable (.exe)', async () => {
  await runTest('run.bat and ran.bat exist and launch server non-interactively on isolated PORT', async () => {
    const runBat = path.join(ROOT, 'run.bat');
    const ranBat = path.join(ROOT, 'ran.bat');
    assert.ok(fs.existsSync(runBat), 'run.bat is missing');
    assert.ok(fs.existsSync(ranBat), 'ran.bat is missing');

    const port = await getFreePort();
    const proc = spawn('cmd.exe', ['/c', 'run.bat'], {
      cwd: ROOT,
      env: {
        ...process.env,
        PORT: String(port),
        MASHAL_NONINTERACTIVE: '1',
        MASHAL_NO_BROWSER: '1',
        MASHAL_SKIP_BUILD: '1'
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });

    let logs = '';
    proc.stdout.on('data', d => { logs += d.toString(); });
    proc.stderr.on('data', d => { logs += d.toString(); });

    try {
      const deadline = Date.now() + 20000;
      let ok = false;
      while (Date.now() < deadline) {
        if (proc.exitCode !== null) {
          throw new Error(`run.bat exited prematurely with code ${proc.exitCode}.\nLogs:\n${logs.slice(-1000)}`);
        }
        try {
          const res = await fetch(`http://127.0.0.1:${port}/api/settings`);
          if (res.status === 200) {
            const homeRes = await fetch(`http://127.0.0.1:${port}/`);
            if (homeRes.status === 200) {
              ok = true;
              break;
            }
          }
        } catch {}
        await new Promise(r => setTimeout(r, 250));
      }
      assert.ok(ok, `run.bat did not serve HTTP 200 on port ${port} within 20s.\nLogs:\n${logs.slice(-1000)}`);
    } finally {
      killTree(proc.pid);
    }
  });

  await runTest('Electron shell (electron/main.js) is valid and Windows .exe artifacts are built & up-to-date', async () => {
    const mainJs = path.join(ROOT, 'electron', 'main.js');
    const preloadJs = path.join(ROOT, 'electron', 'preload.js');
    const electronExe = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
    assert.ok(fs.existsSync(mainJs), 'electron/main.js is missing');
    assert.ok(fs.existsSync(preloadJs), 'electron/preload.js is missing');
    assert.ok(fs.existsSync(electronExe), 'node_modules/electron/dist/electron.exe is missing');
    const mainCheck = spawnSync(process.execPath, ['--check', mainJs], { encoding: 'utf8' });
    assert.equal(mainCheck.status, 0, `electron/main.js syntax error: ${mainCheck.stderr}`);

    const setupExe = path.join(ROOT, 'dist', 'Mashal-AI-Setup.exe');
    const portableExe = path.join(ROOT, 'dist', 'Mashal-AI-Portable.exe');
    const unpackedExe = path.join(ROOT, 'dist', 'win-unpacked', 'Mashal AI.exe');
    const builtIndex = path.join(ROOT, 'public', 'app', 'index.html');

    assert.ok(fs.existsSync(setupExe), 'dist/Mashal-AI-Setup.exe is missing');
    assert.ok(fs.existsSync(portableExe), 'dist/Mashal-AI-Portable.exe is missing');
    const setupStat = fs.statSync(setupExe);
    const portableStat = fs.statSync(portableExe);
    assert.ok(setupStat.size > 10 * 1024 * 1024, 'Mashal-AI-Setup.exe is unexpectedly small');
    assert.ok(portableStat.size > 10 * 1024 * 1024, 'Mashal-AI-Portable.exe is unexpectedly small');

    const builtMtime = fs.statSync(builtIndex).mtimeMs;
    assert.ok(
      setupStat.mtimeMs >= builtMtime,
      `dist/Mashal-AI-Setup.exe (${new Date(setupStat.mtimeMs).toISOString()}) is older than public/app/index.html (${new Date(builtMtime).toISOString()}); re-run npm run dist`
    );
    assert.ok(
      portableStat.mtimeMs >= builtMtime,
      `dist/Mashal-AI-Portable.exe (${new Date(portableStat.mtimeMs).toISOString()}) is older than public/app/index.html (${new Date(builtMtime).toISOString()}); re-run npm run dist`
    );

    if (OPTS.skipExeLaunch) return;

    const targetExe = fs.existsSync(unpackedExe) ? unpackedExe : portableExe;
    const portBusy = await isPortInUse(47615);
    const proc = spawn(targetExe, [], {
      cwd: path.dirname(targetExe),
      stdio: 'ignore',
      detached: false
    });

    try {
      const startedAt = Date.now();
      const deadline = startedAt + 10000;
      let aliveLongEnough = false;
      let serverUp = false;
      while (Date.now() < deadline) {
        if (proc.exitCode !== null) {
          throw new Error(`${path.basename(targetExe)} exited immediately with code ${proc.exitCode}`);
        }
        if (!portBusy) {
          try {
            const res = await fetch('http://127.0.0.1:47615/api/settings');
            if (res.status === 200) {
              serverUp = true;
              break;
            }
          } catch {}
        }
        if (Date.now() - startedAt >= 2500) {
          aliveLongEnough = true;
          if (portBusy) break;
        }
        await new Promise(r => setTimeout(r, 300));
      }
      assert.ok(serverUp || aliveLongEnough, `${path.basename(targetExe)} failed smoke launch`);
    } finally {
      killTree(proc.pid);
    }
  });
});

// ---------------------------------------------------------------------------
// Suite 4: Android .apk Verification
// ---------------------------------------------------------------------------
await runSuite('apk', 'Android Capacitor Sync & APK Build', async () => {
  const capPublicDir = path.join(ROOT, 'android', 'app', 'src', 'main', 'assets', 'public');
  const debugApk = path.join(ROOT, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
  const distApk = path.join(ROOT, 'dist', 'Mashal-AI.apk');

  await runTest('Capacitor Android assets match latest public/app build', async () => {
    const capIndex = path.join(capPublicDir, 'index.html');
    assert.ok(fs.existsSync(capIndex), 'android/app/src/main/assets/public/index.html is missing (run npx cap sync android)');
    const builtHtml = fs.readFileSync(path.join(ROOT, 'public', 'app', 'index.html'), 'utf8');
    const syncedHtml = fs.readFileSync(capIndex, 'utf8');
    assert.equal(syncedHtml, builtHtml, 'android/app/src/main/assets/public/index.html does not match public/app/index.html');

    const capAssets = path.join(capPublicDir, 'assets');
    assert.ok(fs.existsSync(capAssets), 'android/app/src/main/assets/public/assets is missing');
    const files = fs.readdirSync(capAssets);
    assert.ok(files.some(f => f.endsWith('.js')), 'Capacitor Android assets missing built JS chunks');
    assert.ok(files.some(f => f.endsWith('.css')), 'Capacitor Android assets missing built CSS chunks');
  });

  await runTest('Android debug APK exists, is a valid ZIP/APK, and packages updated public/app assets', async () => {
    assert.ok(fs.existsSync(debugApk), 'android/app/build/outputs/apk/debug/app-debug.apk is missing');
    const stat = fs.statSync(debugApk);
    assert.ok(stat.size > 1024 * 1024, `app-debug.apk is too small (${stat.size} bytes)`);

    const zip = readZipEntries(debugApk);
    assert.ok(zip.entries.has('AndroidManifest.xml'), 'APK missing AndroidManifest.xml');
    assert.ok(zip.entries.has('classes.dex'), 'APK missing classes.dex');
    assert.ok(zip.entries.has('resources.arsc'), 'APK missing resources.arsc');
    assert.ok(zip.entries.has('assets/public/index.html'), 'APK missing assets/public/index.html (run npx cap sync android)');

    const names = Array.from(zip.entries.keys());
    assert.ok(names.some(n => /^assets\/public\/assets\/.+\.js$/i.test(n)), 'APK missing built JS chunks under assets/public/assets/');
    assert.ok(names.some(n => /^assets\/public\/assets\/.+\.css$/i.test(n)), 'APK missing built CSS chunks under assets/public/assets/');

    const packagedHtml = extractZipEntry(zip, 'assets/public/index.html').toString('utf8');
    const builtHtml = fs.readFileSync(path.join(ROOT, 'public', 'app', 'index.html'), 'utf8');
    assert.equal(packagedHtml, builtHtml, 'APK assets/public/index.html does not match public/app/index.html (re-run npx cap sync android and assembleDebug)');

    if (fs.existsSync(distApk)) {
      const distZip = readZipEntries(distApk);
      assert.ok(distZip.entries.has('assets/public/index.html'), 'dist/Mashal-AI.apk missing assets/public/index.html');
      const distHtml = extractZipEntry(distZip, 'assets/public/index.html').toString('utf8');
      assert.equal(distHtml, builtHtml, 'dist/Mashal-AI.apk is out of sync with public/app/index.html');
    }
  });
});

// ---------------------------------------------------------------------------
// Workspace Integrity & Summary
// ---------------------------------------------------------------------------
for (const { file, snap } of initialSnapshots) {
  const after = snapshotFile(file);
  if (JSON.stringify(snap) !== JSON.stringify(after)) {
    results.push({
      label: `Workspace integrity > ${path.basename(file)} unchanged`,
      status: 'fail',
      ms: 0,
      error: `${path.basename(file)} was modified during verification`
    });
  }
}

const passed = results.filter(r => r.status === 'pass').length;
const failed = results.filter(r => r.status === 'fail');
console.log(`\nSummary: ${passed}/${results.length} passed, ${failed.length} failed.`);
if (failed.length > 0) {
  for (const f of failed) {
    console.error(`  - ${f.label}: ${f.error}`);
  }
}
process.exit(failed.length > 0 ? 1 : 0);

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launchHeadlessBrowser } from './cdp.mjs';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const results = [];
let currentSuite = '';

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

async function runSuite(title, fn) {
  currentSuite = title;
  console.log(`\n=== ${title} ===`);
  await fn();
  currentSuite = '';
}

function makeTempDir(prefix = 'mashal-reg-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function cleanupDir(dir) {
  if (!dir) return;
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
}

function rawHttpGet(port, reqPath, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: reqPath, method: 'GET', headers }, res => {
      let body = '';
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

// ---------------------------------------------------------------------------
// Suite 1: server.js Edge Cases (Host/Origin, LAN CORS, Limits, Persistence)
// ---------------------------------------------------------------------------
await runSuite('server.js Edge Cases & Security Boundaries', async () => {
  const tmpDir = makeTempDir('mashal-reg-srv-');
  fs.writeFileSync(path.join(tmpDir, 'config.json'), JSON.stringify({ apiKey: 'TEST_SECRET_DO_NOT_LEAK' }), 'utf8');
  const startServer = require(path.join(ROOT, 'server.js'));
  const srv = await startServer({ port: 0, dir: tmpDir, allowLan: false });
  const port = srv.address().port;
  const base = `http://127.0.0.1:${port}`;

  try {
    await runTest('Default mode binds 127.0.0.1 and rejects non-local Host headers with 403', async () => {
      assert.equal(srv.address().address, '127.0.0.1');
      for (const badHost of ['evil.com', `192.168.1.50:${port}`, 'localhost bad']) {
        const res = await new Promise((resolve, reject) => {
          const sock = net.connect(port, '127.0.0.1', () => {
            sock.write(`GET /api/settings HTTP/1.1\r\nHost: ${badHost}\r\nConnection: close\r\n\r\n`);
          });
          let raw = '';
          sock.on('data', d => { raw += d.toString(); });
          sock.on('end', () => resolve(raw));
          sock.on('error', reject);
        });
        assert.match(res, /^HTTP\/1\.1 403 /, `Expected 403 for Host "${badHost}"`);
      }
    });

    await runTest('Default mode rejects cross-origin POST and OPTIONS with 403', async () => {
      for (const origin of ['https://evil.com', 'http://192.168.1.50:3000', 'capacitor://localhost']) {
        const postRes = await fetch(`${base}/api/db`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: origin },
          body: '{}'
        });
        assert.equal(postRes.status, 403, `POST Origin ${origin} must return 403`);
        await postRes.body?.cancel();

        const optRes = await fetch(`${base}/api/db`, {
          method: 'OPTIONS',
          headers: { Origin: origin }
        });
        assert.equal(optRes.status, 403, `OPTIONS Origin ${origin} must return 403`);
        await optRes.body?.cancel();
      }
    });

    await runTest('Rejects non-JSON Content-Type (400) and malformed JSON (400)', async () => {
      const badCt = await fetch(`${base}/api/db`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: '{}'
      });
      assert.equal(badCt.status, 400);
      await badCt.body?.cancel();

      const badJson = await fetch(`${base}/api/db`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{invalid'
      });
      assert.equal(badJson.status, 400);
      await badJson.body?.cancel();
    });

    await runTest('Static file server blocks path traversal and never leaks config.json', async () => {
      for (const reqPath of ['/../config.json', '/%2e%2e/config.json', '/%2e%2e%2fserver.js', '/%00']) {
        const res = await rawHttpGet(port, reqPath);
        assert.ok(!res.body.includes('TEST_SECRET_DO_NOT_LEAK'), `Path ${reqPath} leaked config.json`);
        assert.ok(!res.body.includes('createDb('), `Path ${reqPath} leaked server.js`);
      }
    });

    await runTest('/api/db persists displayContent, thoughtText, thoughtDurationMs, toolCalls, sources, followUps', async () => {
      const chat = {
        id: 'reg-persist',
        title: 'Persistence',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        messages: [
          {
            role: 'user',
            displayContent: 'Short user prompt',
            content: 'Short user prompt\n\n### Attached Document\nExtracted content',
            files: [{ name: 'data.csv', kind: 'document', size: 1024 }],
            timestamp: Date.now()
          },
          {
            role: 'assistant',
            content: 'Result [1]',
            thoughtText: 'Reasoning trace',
            thoughtDurationMs: 4000,
            toolCalls: [{ id: 'tc1', name: 'query_sales', summary: '3 summers', status: 'done', detail: 'Details' }],
            sources: [{ title: 'Report', url: 'https://example.com/r', snippet: 'Snippet' }],
            followUps: ['Follow 1', 'Follow 2'],
            timestamp: Date.now()
          }
        ]
      };
      const saveRes = await fetch(`${base}/api/db`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chats: [chat] })
      });
      assert.equal(saveRes.status, 200);

      const loaded = await (await fetch(`${base}/api/db`)).json();
      const got = loaded.chats.find(c => c.id === 'reg-persist');
      assert.ok(got);
      assert.equal(got.messages[0].displayContent, 'Short user prompt');
      assert.equal(got.messages[1].thoughtText, 'Reasoning trace');
      assert.equal(got.messages[1].thoughtDurationMs, 4000);
      assert.deepEqual(got.messages[1].toolCalls, chat.messages[1].toolCalls);
      assert.deepEqual(got.messages[1].sources, chat.messages[1].sources);
      assert.deepEqual(got.messages[1].followUps, chat.messages[1].followUps);
    });

    await runTest('Rejects >25MB payload with 413 and closes/recovers connection cleanly for subsequent requests', async () => {
      const huge = `{"baseUrl":"https://openrouter.ai/api/v1","pad":"${'a'.repeat(26 * 1024 * 1024)}"}`;
      const bigRes = await fetch(`${base}/api/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: huge
      });
      assert.equal(bigRes.status, 413);
      await bigRes.text();
      await new Promise(r => setTimeout(r, 20));
      const followUp = await fetch(`${base}/api/settings`);
      assert.equal(followUp.status, 200);
    });
  } finally {
    await new Promise(resolve => srv.close(resolve));
    cleanupDir(tmpDir);
  }
});

await runSuite('server.js MASHAL_ALLOW_LAN=1 CORS & CORP', async () => {
  const tmpDir = makeTempDir('mashal-reg-lan-');
  const startServer = require(path.join(ROOT, 'server.js'));
  const srv = await startServer({ port: 0, dir: tmpDir, allowLan: true });
  const port = srv.address().port;
  const base = `http://127.0.0.1:${port}`;

  try {
    await runTest('LAN mode binds 0.0.0.0 and emits ACAO + CORP: cross-origin on OPTIONS and /api/*', async () => {
      assert.equal(srv.address().address, '0.0.0.0');

      const opt = await fetch(`${base}/api/db`, {
        method: 'OPTIONS',
        headers: {
          Host: `192.168.1.25:${port}`,
          Origin: 'capacitor://localhost',
          'Access-Control-Request-Method': 'POST'
        }
      });
      assert.equal(opt.status, 204);
      assert.equal(opt.headers.get('access-control-allow-origin'), 'capacitor://localhost');
      assert.equal(opt.headers.get('cross-origin-resource-policy'), 'cross-origin');
      assert.match(opt.headers.get('access-control-allow-methods') || '', /GET, POST, OPTIONS/);
      assert.match(opt.headers.get('access-control-allow-headers') || '', /Content-Type, Authorization/);

      const post = await fetch(`${base}/api/db`, {
        method: 'POST',
        headers: {
          Host: `192.168.1.25:${port}`,
          Origin: 'http://192.168.1.99',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ chats: [] })
      });
      assert.equal(post.status, 200);
      assert.equal(post.headers.get('access-control-allow-origin'), 'http://192.168.1.99');
      assert.equal(post.headers.get('cross-origin-resource-policy'), 'cross-origin');
    });
  } finally {
    await new Promise(resolve => srv.close(resolve));
    cleanupDir(tmpDir);
  }
});

// ---------------------------------------------------------------------------
// Suite 2: src/utils.js & src/data.js Edge Cases
// ---------------------------------------------------------------------------
await runSuite('src/utils.js & src/data.js Boundary Cases', async () => {
  const utils = await import(pathToFileURL(path.join(ROOT, 'src', 'utils.js')).href);
  const data = await import(pathToFileURL(path.join(ROOT, 'src', 'data.js')).href);

  await runTest('createThinkStreamParser handles split <think>, reasoningDelta, unclosed <think>, and empty reasoning', async () => {
    const parser = utils.createThinkStreamParser();
    for (const chunk of ['<th', 'ink>', 'Step 1. ', 'Step 2.', '</th', 'ink>Final answer']) {
      parser.push({ contentDelta: chunk });
    }
    const done = parser.finish();
    assert.equal(done.thoughtText, 'Step 1. Step 2.');
    assert.equal(done.content, 'Final answer');

    const rParser = utils.createThinkStreamParser();
    const mid = rParser.push({ reasoningDelta: 'Delta reason' });
    assert.equal(mid.isThinking, true);
    rParser.push({ contentDelta: 'Visible output' });
    const rDone = rParser.finish();
    assert.equal(rDone.thoughtText, 'Delta reason');
    assert.equal(rDone.content, 'Visible output');

    const unclosed = utils.parseThinkingChunks('<think>Still thinking...');
    assert.equal(unclosed.isThinking, true);
    assert.equal(unclosed.thoughtText, 'Still thinking...');
    assert.equal(unclosed.visibleText, '');

    const emptyThought = utils.parseThinkingChunks('<think>  \n\t </think>Clean answer');
    assert.equal(emptyThought.isThinking, false);
    assert.equal(emptyThought.thoughtText, '');
    assert.equal(emptyThought.visibleText, 'Clean answer');
  });

  await runTest('mergePrefs migrates uiVersion: 1 dark to light and preserves uiVersion: 2 dark', async () => {
    const migrated = data.mergePrefs({ uiVersion: 1, theme: 'dark', userName: 'khan' });
    assert.equal(migrated.theme, 'light');
    assert.equal(migrated.uiVersion, 2);
    assert.equal(migrated.userName, 'khan');

    const keptDark = data.mergePrefs({ uiVersion: 2, theme: 'dark', userName: 'khan' });
    assert.equal(keptDark.theme, 'dark');
    assert.equal(keptDark.uiVersion, 2);
  });

  await runTest('groupChatsByDate handles local midnight, 7-day boundary, pinned, archived, and sort order', async () => {
    const now = new Date(2026, 11, 27, 15, 30, 0, 0).getTime();
    const startOfToday = new Date(2026, 11, 27, 0, 0, 0, 0).getTime();
    const sevenDaysAgo = startOfToday - 7 * 24 * 60 * 60 * 1000;

    const grouped = utils.groupChatsByDate([
      { id: 'archived', archived: true, updatedAt: now },
      { id: 'pinned-old', pinned: true, updatedAt: sevenDaysAgo - 10000 },
      { id: 'today-start', updatedAt: startOfToday },
      { id: 'today-now', updatedAt: now },
      { id: 'prev-before-midnight', updatedAt: startOfToday - 1 },
      { id: 'prev-7d-exact', updatedAt: sevenDaysAgo },
      { id: 'older-1ms', updatedAt: sevenDaysAgo - 1 }
    ], now);

    assert.deepEqual(grouped.pinned.map(c => c.id), ['pinned-old']);
    assert.deepEqual(grouped.today.map(c => c.id), ['today-now', 'today-start']);
    assert.deepEqual(grouped.previous7Days.map(c => c.id), ['prev-before-midnight', 'prev-7d-exact']);
    assert.deepEqual(grouped.older.map(c => c.id), ['older-1ms']);
  });

  await runTest('estimateChatContext handles empty, small, large (>limit), multimodal, and model limits', async () => {
    const empty = utils.estimateChatContext([], 'anthropic/claude-3.5-sonnet');
    assert.equal(empty.used, 0);
    assert.equal(empty.percent, 0);
    assert.equal(empty.label, '0k/200k');

    const small = utils.estimateChatContext([{ role: 'user', content: 'hi' }], 'openai/gpt-4o-mini');
    assert.equal(small.limit, 128000);
    assert.equal(small.label, '<1k/128k');

    const largeMsgs = Array.from({ length: 50 }, () => ({
      role: 'assistant',
      content: 'x'.repeat(20000),
      thoughtText: 't'.repeat(4000),
      images: [{ dataUrl: 'data:image/png;base64,AA==' }]
    }));
    const large = utils.estimateChatContext(largeMsgs, 'anthropic/claude-3.5-sonnet');
    assert.ok(large.used > 200000);
    assert.equal(large.percent, 100);

    const gemini = utils.estimateChatContext([{ role: 'user', content: 'hi' }], 'google/gemini-2.0-flash-001');
    assert.equal(gemini.limit, 1000000);
    assert.equal(gemini.label, '<1k/1000k');
  });
});

// ---------------------------------------------------------------------------
// Suite 3: Empirical Headless Chrome UI Regressions (Desktop & Mobile)
// ---------------------------------------------------------------------------
await runSuite('Headless UI Behavioral & Responsive Regressions', async () => {
  const tmpDir = makeTempDir('mashal-reg-ui-');
  const now = Date.now();
  const seedDb = {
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
    memories: [{ id: 'm1', text: 'Prefer concise tables.' }],
    folders: ['Personal', 'Work'],
    chats: [
      {
        id: 'chat-with-thought',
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
            content: 'Compare mint chip to last summer and tell me which flavour to retire before Q4.\n\n### Attached Document: `sales-velocity-2026-q2.csv`\nRAW_DOC_MARKER_DO_NOT_LOAD_ON_EDIT',
            files: [
              { name: 'sales-velocity-2026-q2.csv', kind: 'document', size: 24576 },
              { name: 'flavour-review.pdf', kind: 'document', size: 1258291 }
            ],
            timestamp: now - 120000
          },
          {
            role: 'assistant',
            thoughtText: 'Comparing Q2 weekend sales velocity and per-scoop margins.',
            thoughtDurationMs: 4000,
            toolCalls: [
              { id: 'tc1', name: 'query_sales', summary: '3 summers', status: 'done', detail: 'Aggregated Q2 data' }
            ],
            content: [
              'Mint chip is up 12% on last summer [1]. Rocky road is down 6% [2].',
              '',
              'Inline code `arr[1]` and out-of-range [9] stay plain text.',
              '',
              '```js',
              'const arr = ["mint", "rocky"];',
              'console.log(arr[1]);',
              '```'
            ].join('\n'),
            sources: [
              { title: 'Q2 Sales Velocity Report', url: 'https://example.com/sales-velocity' },
              { title: 'Classic Flavour Margin Review', url: 'https://example.com/flavour-review' }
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
        id: 'chat-no-thought',
        title: 'Standard non-reasoning chat',
        createdAt: now - 300000,
        updatedAt: now - 300000,
        pinned: false,
        archived: false,
        messages: [
          { role: 'user', displayContent: 'Hello', content: 'Hello', timestamp: now - 300000 },
          { role: 'assistant', thoughtText: '', thoughtDurationMs: 900, content: 'Hi there!', timestamp: now - 299000 }
        ]
      }
    ]
  };

  fs.writeFileSync(path.join(tmpDir, 'mashal-db.json'), JSON.stringify(seedDb), 'utf8');
  const startServer = require(path.join(ROOT, 'server.js'));
  const srv = await startServer({ port: 0, dir: tmpDir });
  const baseUrl = `http://127.0.0.1:${srv.address().port}`;
  let browser;

  try {
    browser = await launchHeadlessBrowser();

    await runTest('Citation pills skip inline/fenced code arr[1] and clicking [1] expands & highlights Sources', async () => {
      await browser.setViewport({ width: 1280, height: 800, mobile: false });
      await browser.navigate(baseUrl);
      await browser.waitFor(() => document.body.innerText.includes('Which flavour to retire'), 10000);
      await browser.evaluate(`Array.from(document.querySelectorAll('.chat-main')).find(b => b.textContent.includes('Which flavour to retire')).click()`);
      await browser.waitFor(() => document.body.innerText.includes('arr[1]') && document.querySelectorAll('button.cite-pill').length >= 2, 10000);

      const res = await browser.evaluate(`(async () => {
        const pills = Array.from(document.querySelectorAll('button.cite-pill')).map(p => p.textContent.trim());
        const pillInsideCode = Boolean(document.querySelector('pre .cite-pill, code .cite-pill'));
        const inlineCodes = Array.from(document.querySelectorAll('code')).map(c => c.textContent);
        document.querySelector('button.cite-pill').click();
        await new Promise(r => setTimeout(r, 100));
        const highlighted = document.querySelector('.source-card.highlighted')?.innerText || '';
        return {
          pills,
          pillInsideCode,
          inlineHasArr1: inlineCodes.some(t => t.includes('arr[1]')),
          hasOutOfRange9: document.body.innerText.includes('[9]'),
          highlighted
        };
      })()`);

      assert.deepEqual(res.pills, ['1', '2']);
      assert.equal(res.pillInsideCode, false);
      assert.ok(res.inlineHasArr1);
      assert.ok(res.hasOutOfRange9);
      assert.ok(res.highlighted.includes('Q2 Sales Velocity Report'));
    });

    await runTest('Thought for Xs chevron is gated on non-empty thoughtText', async () => {
      await browser.navigate(baseUrl);
      await browser.waitFor(() => document.body.innerText.includes('Standard non-reasoning chat'), 10000);
      await browser.evaluate(`Array.from(document.querySelectorAll('.chat-main')).find(b => b.textContent.includes('Standard non-reasoning chat')).click()`);
      await browser.waitFor(() => document.body.innerText.includes('Hi there!'), 10000);

      const noThoughtState = await browser.evaluate(`(() => ({
        toggleCount: document.querySelectorAll('button.thought-toggle').length,
        labelText: document.querySelector('.assistant-thought-row .thought-label')?.textContent || '',
        labelHasSvg: Boolean(document.querySelector('.assistant-thought-row .thought-label svg'))
      }))()`);
      assert.equal(noThoughtState.toggleCount, 0);
      assert.match(noThoughtState.labelText, /Thought for 0\.9s/);
      assert.equal(noThoughtState.labelHasSvg, false);
    });

    await runTest('Sidebar search filter, Settings Server URL, Dark/Light toggle, FOLLOW-UPS click, and editMessage displayContent', async () => {
      await browser.navigate(baseUrl);
      await browser.waitFor(() => document.body.innerText.includes('Which flavour to retire'), 10000);

      // Search filter
      const filtered = await browser.evaluate(`(async () => {
        const inp = document.querySelector('.search-field input');
        const setVal = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setVal.call(inp, 'non-reasoning');
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise(r => setTimeout(r, 80));
        const matched = Array.from(document.querySelectorAll('.chat-main span')).map(s => s.textContent);
        setVal.call(inp, '');
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise(r => setTimeout(r, 80));
        return matched;
      })()`);
      assert.deepEqual(filtered, ['Standard non-reasoning chat']);

      // Settings Server URL & Dark/Light toggle
      const settingsCheck = await browser.evaluate(`(async () => {
        document.querySelector('.settings-gear').click();
        await new Promise(r => setTimeout(r, 200));
        Array.from(document.querySelectorAll('.settings-layout nav button')).find(b => b.textContent.includes('AI Providers')).click();
        await new Promise(r => setTimeout(r, 80));
        const hasServerUrl = Boolean(Array.from(document.querySelectorAll('.settings-content label')).find(l => l.textContent.includes('Mashal Server URL') && l.querySelector('input')));

        Array.from(document.querySelectorAll('.settings-layout nav button')).find(b => b.textContent.includes('Appearance')).click();
        await new Promise(r => setTimeout(r, 80));
        Array.from(document.querySelectorAll('.theme-options button')).find(b => b.textContent.includes('Midnight Dark')).click();
        await new Promise(r => setTimeout(r, 80));
        const dark = document.documentElement.getAttribute('data-theme');
        Array.from(document.querySelectorAll('.theme-options button')).find(b => b.textContent.includes('Clean Light')).click();
        await new Promise(r => setTimeout(r, 80));
        const light = document.documentElement.getAttribute('data-theme');

        document.querySelector('button[aria-label="Close settings"]').click();
        await new Promise(r => setTimeout(r, 180));
        return { hasServerUrl, dark, light };
      })()`);
      assert.ok(settingsCheck.hasServerUrl);
      assert.equal(settingsCheck.dark, 'dark');
      assert.equal(settingsCheck.light, 'light');

      // Open chat-with-thought -> click Follow-Up -> verify send -> test editMessage
      await browser.evaluate(`Array.from(document.querySelectorAll('.chat-main')).find(b => b.textContent.includes('Which flavour to retire')).click()`);
      await browser.waitFor(() => document.querySelectorAll('.followup-chip').length >= 3, 10000);

      const fu = await browser.evaluate(`(async () => {
        Array.from(document.querySelectorAll('.followup-chip')).find(c => c.textContent.includes('What replaces rocky road?')).click();
        await new Promise(r => setTimeout(r, 300));
        const userTexts = Array.from(document.querySelectorAll('.message.user .user-text')).map(el => el.textContent);

        const editBtns = document.querySelectorAll('.message.user button[title="Edit"]');
        editBtns[0].click();
        await new Promise(r => setTimeout(r, 100));
        const composerVal = document.querySelector('.composer-card textarea').value;
        return { userTexts, composerVal };
      })()`);
      assert.ok(fu.userTexts.includes('What replaces rocky road?'));
      assert.equal(fu.composerVal, 'Compare mint chip to last summer and tell me which flavour to retire before Q4.');
      assert.ok(!fu.composerVal.includes('RAW_DOC_MARKER_DO_NOT_LOAD_ON_EDIT'));
    });

    await runTest('Mobile (390x844) assistant content spans full width under orb (grid-column: 1 / -1)', async () => {
      await browser.setViewport({ width: 390, height: 844, mobile: true });
      await browser.navigate('about:blank');
      await browser.navigate(baseUrl);
      await browser.waitFor(() => document.body.innerText.includes('Which flavour to retire'), 10000);
      await browser.evaluate(`(async () => {
        document.querySelector('.mobile-menu').click();
        await new Promise(r => setTimeout(r, 250));
        Array.from(document.querySelectorAll('.chat-main')).find(b => b.textContent.includes('Which flavour to retire')).click();
      })()`);
      await browser.waitFor(() => document.body.innerText.includes('Thought for 4.0s'), 10000);
      await new Promise(r => setTimeout(r, 200));

      const geo = await browser.evaluate(`(() => {
        const orb = document.querySelector('.assistant-orb-cell').getBoundingClientRect();
        const thought = document.querySelector('.assistant-thought-row').getBoundingClientRect();
        const stack = document.querySelector('.assistant-stack').getBoundingClientRect();
        return {
          orbLeft: orb.left,
          thoughtLeft: thought.left,
          stackLeft: stack.left,
          sameRow: Math.abs(orb.top - thought.top) < 12
        };
      })()`);
      assert.ok(geo.sameRow, 'Orb and Thought header must be on the same row on mobile');
      assert.ok(
        Math.abs(geo.stackLeft - geo.orbLeft) <= 2,
        `Mobile .assistant-stack left=${geo.stackLeft}px is indented instead of spanning full width aligned with orb left=${geo.orbLeft}px (expected grid-column: 1 / -1 per SPEC.md §3.3.D & chat-template-mobile.avif)`
      );
    });
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => srv.close(resolve));
    cleanupDir(tmpDir);
  }
});

const passed = results.filter(r => r.status === 'pass').length;
const failed = results.filter(r => r.status === 'fail');
console.log(`\nRegression Summary: ${passed}/${results.length} passed, ${failed.length} failed.`);
if (failed.length > 0) {
  for (const f of failed) {
    console.error(`  - ${f.label}: ${f.error}`);
  }
  process.exit(1);
}

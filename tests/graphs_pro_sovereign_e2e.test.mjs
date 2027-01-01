import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import net from 'node:net';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const docsDir = path.join(root, 'docs');

const EXCLUDED_RE = /росица.*велкова|велкова-желева|поля.*занева|занева-димитрова/i;
const FORBIDDEN_REF_RE = /Вх\.\s*№|20\.Д-72|94-00-322/i;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

function findBrowserBinary() {
  const candidates = [
    process.env.CHROME_BIN,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/microsoft-edge',
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function findRamVerifierBinary() {
  const candidates = [
    process.env.AETERNA_RAM_VERIFIER,
    'c:\\Users\\papic\\Desktop\\AETERNA-MILLENNIUM-SINGULARITY\\.cargo_shared_target\\release\\aeterna-ram-verifier.exe',
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function startStaticDocsServer() {
  const server404s = [];
  const server = http.createServer((req, res) => {
    const rawUrl = (req.url || '/').split('?')[0];
    let relPath = decodeURIComponent(rawUrl);
    if (relPath === '/' || relPath === '') relPath = '/index.html';
    else if (relPath.endsWith('/')) relPath += 'index.html';

    const safeRel = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
    const filePath = path.join(docsDir, safeRel);
    if (!filePath.startsWith(docsDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      server404s.push(rawUrl);
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': mime,
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(filePath).pipe(res);
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port, server404s });
    });
  });
}

function httpGetJson(url) {
  return new Promise((resolve, reject) => {
    http
      .get(url, (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(body));
          } catch (err) {
            reject(new Error(`Invalid JSON from ${url}: ${err.message}`));
          }
        });
      })
      .on('error', reject);
  });
}

class RawCdpClient {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 1;
    this.pending = new Map();
    this.buffer = Buffer.alloc(0);
    this.fragChunks = [];
    this.fragOpcode = 0;
    this.consoleErrors = [];
    this.jsExceptions = [];
    this.networkErrors = [];
    this.closed = false;

    socket.on('data', (chunk) => this._onData(chunk));
    socket.on('close', () => {
      this.closed = true;
      for (const [, p] of this.pending) {
        p.reject(new Error('CDP WebSocket closed'));
      }
      this.pending.clear();
    });
    socket.on('error', (err) => {
      for (const [, p] of this.pending) {
        p.reject(err);
      }
      this.pending.clear();
    });
  }

  static connect(port, wsPath) {
    return new Promise((resolve, reject) => {
      const socket = net.connect(port, '127.0.0.1');
      const wsKey = crypto.randomBytes(16).toString('base64');
      let headerBuf = Buffer.alloc(0);
      let handshakeDone = false;

      const onErr = (err) => reject(err);
      socket.once('error', onErr);

      socket.on('connect', () => {
        const req =
          `GET ${wsPath} HTTP/1.1\r\n` +
          `Host: 127.0.0.1:${port}\r\n` +
          `Upgrade: websocket\r\n` +
          `Connection: Upgrade\r\n` +
          `Sec-WebSocket-Key: ${wsKey}\r\n` +
          `Sec-WebSocket-Version: 13\r\n\r\n`;
        socket.write(req);
      });

      const onHandshake = (chunk) => {
        if (handshakeDone) return;
        headerBuf = Buffer.concat([headerBuf, chunk]);
        const endIdx = headerBuf.indexOf('\r\n\r\n');
        if (endIdx === -1) return;

        handshakeDone = true;
        socket.removeListener('data', onHandshake);
        socket.removeListener('error', onErr);

        const hdrStr = headerBuf.subarray(0, endIdx).toString('utf8');
        if (!hdrStr.includes('101')) {
          socket.destroy();
          reject(new Error(`WebSocket upgrade failed: ${hdrStr}`));
          return;
        }
        const client = new RawCdpClient(socket);
        const leftover = headerBuf.subarray(endIdx + 4);
        if (leftover.length > 0) client._onData(leftover);
        resolve(client);
      };

      socket.on('data', onHandshake);
    });
  }

  _sendFrame(opcode, payloadBuf) {
    const len = payloadBuf.length;
    let headerLen = 2;
    if (len > 125 && len <= 65535) headerLen = 4;
    else if (len > 65535) headerLen = 10;

    const frame = Buffer.allocUnsafe(headerLen + 4 + len);
    frame[0] = 0x80 | (opcode & 0x0f);
    if (len <= 125) {
      frame[1] = 0x80 | len;
    } else if (len <= 65535) {
      frame[1] = 0x80 | 126;
      frame.writeUInt16BE(len, 2);
    } else {
      frame[1] = 0x80 | 127;
      frame.writeBigUInt64BE(BigInt(len), 2);
    }
    const mask = crypto.randomBytes(4);
    mask.copy(frame, headerLen);
    for (let i = 0; i < len; i++) {
      frame[headerLen + 4 + i] = payloadBuf[i] ^ mask[i & 3];
    }
    this.socket.write(frame);
  }

  _onData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (this.buffer.length >= 2) {
      const b0 = this.buffer[0];
      const b1 = this.buffer[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (this.buffer.length < 4) return;
        payloadLen = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (this.buffer.length < 10) return;
        payloadLen = Number(this.buffer.readBigUInt64BE(2));
        offset = 10;
      }

      const maskLen = masked ? 4 : 0;
      if (this.buffer.length < offset + maskLen + payloadLen) return;

      const maskKey = masked ? this.buffer.subarray(offset, offset + 4) : null;
      const rawPayload = Buffer.from(this.buffer.subarray(offset + maskLen, offset + maskLen + payloadLen));
      this.buffer = this.buffer.subarray(offset + maskLen + payloadLen);

      if (maskKey) {
        for (let i = 0; i < rawPayload.length; i++) {
          rawPayload[i] ^= maskKey[i & 3];
        }
      }

      if (opcode === 0x9) {
        this._sendFrame(0x0a, rawPayload);
        continue;
      }
      if (opcode === 0x0a) continue;
      if (opcode === 0x8) {
        this.close();
        return;
      }

      if (opcode === 0x1 || opcode === 0x2) {
        this.fragOpcode = opcode;
        this.fragChunks = [rawPayload];
      } else if (opcode === 0x0) {
        this.fragChunks.push(rawPayload);
      } else {
        continue;
      }

      if (fin) {
        const full = Buffer.concat(this.fragChunks);
        this.fragChunks = [];
        if (this.fragOpcode === 0x1) {
          this._handleMessage(full.toString('utf8'));
        }
      }
    }
  }

  _handleMessage(text) {
    let msg;
    try {
      msg = JSON.parse(text);
    } catch {
      return;
    }

    if (msg.id !== undefined) {
      const p = this.pending.get(msg.id);
      if (p) {
        this.pending.delete(msg.id);
        clearTimeout(p.timer);
        if (msg.error) {
          p.reject(new Error(`CDP ${p.method} error: ${msg.error.message || JSON.stringify(msg.error)}`));
        } else {
          p.resolve(msg.result || {});
        }
      }
      return;
    }

    const method = msg.method;
    const params = msg.params || {};
    if (method === 'Runtime.consoleAPICalled' && params.type === 'error') {
      const arg0 = (params.args && params.args[0]) || {};
      const errText = String(arg0.value || arg0.description || 'console.error');
      this.consoleErrors.push(errText);
    } else if (method === 'Runtime.exceptionThrown') {
      const det = params.exceptionDetails || {};
      const desc = (det.exception && (det.exception.description || det.exception.value)) || det.text || 'JS Exception';
      this.jsExceptions.push(String(desc));
    } else if (method === 'Network.responseReceived') {
      const resp = params.response || {};
      const url = String(resp.url || '');
      if (resp.status >= 400 && url.startsWith('http://127.0.0.1')) {
        this.networkErrors.push(`${resp.status} ${url}`);
      }
    }
  }

  call(method, params = {}, timeoutMs = 15000) {
    if (this.closed) return Promise.reject(new Error(`CDP closed before ${method}`));
    const id = this.nextId++;
    const payload = JSON.stringify({ id, method, params });
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout (${timeoutMs}ms) on ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer, method });
      this._sendFrame(0x1, Buffer.from(payload, 'utf8'));
    });
  }

  async evaluate(expression, awaitPromise = false) {
    const res = await this.call('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise,
    });
    if (res.exceptionDetails) {
      const d = res.exceptionDetails;
      throw new Error(`Eval error: ${(d.exception && d.exception.description) || d.text || 'unknown'}`);
    }
    return res.result ? res.result.value : undefined;
  }

  async waitFor(expression, timeoutMs = 15000, label = expression) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const val = await this.evaluate(expression);
      if (val) return val;
      await sleep(100);
    }
    throw new Error(`Timed out waiting for: ${label}`);
  }

  async clickPoint(x, y) {
    const px = Math.round(x);
    const py = Math.round(y);
    await this.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px, y: py, button: 'none' });
    await this.call('Input.dispatchMouseEvent', { type: 'mousePressed', x: px, y: py, button: 'left', clickCount: 1 });
    await this.call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: px, y: py, button: 'left', clickCount: 1 });
  }

  async clickSelector(selector) {
    await this.evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (el) el.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'center' });
    })()`);
    await sleep(60);
    const box = await this.evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { w: r.width, h: r.height, x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    assert.ok(box && box.w > 0 && box.h > 0, `Selector not clickable/visible: ${selector}`);
    await this.clickPoint(box.x, box.y);
    return box;
  }

  async typeInto(selector, text) {
    await this.clickSelector(selector);
    await this.evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (el) { el.value = ''; el.focus(); }
    })()`);
    await this.call('Input.insertText', { text });
  }

  async pressKey(key, code, windowsVirtualKeyCode) {
    await this.call('Input.dispatchKeyEvent', {
      type: 'rawKeyDown',
      key,
      code,
      windowsVirtualKeyCode,
      nativeVirtualKeyCode: windowsVirtualKeyCode,
    });
    await this.call('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key,
      code,
      windowsVirtualKeyCode,
      nativeVirtualKeyCode: windowsVirtualKeyCode,
    });
  }

  clearErrors() {
    this.consoleErrors.length = 0;
    this.jsExceptions.length = 0;
    this.networkErrors.length = 0;
  }

  assertNoErrors(pageLabel) {
    assert.deepEqual(this.consoleErrors, [], `${pageLabel} console errors`);
    assert.deepEqual(this.jsExceptions, [], `${pageLabel} JS exceptions`);
    assert.deepEqual(this.networkErrors, [], `${pageLabel} local HTTP >=400 errors`);
  }

  close() {
    if (!this.closed) {
      this.closed = true;
      try {
        this.socket.destroy();
      } catch {}
    }
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function launchHeadlessBrowser(browserBin) {
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nasvetlo-cdp-'));
  const args = [
    '--headless=new',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-sync',
    '--disable-default-apps',
    '--no-first-run',
    '--mute-audio',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--window-size=1440,960',
    '--remote-debugging-port=0',
    `--user-data-dir=${profileDir}`,
    'about:blank',
  ];
  if (process.platform === 'linux') {
    args.unshift('--no-sandbox', '--disable-dev-shm-usage');
  }

  const child = spawn(browserBin, args, {
    stdio: ['ignore', 'ignore', 'pipe'],
  });

  let stderrBuf = '';
  let cdpPort = 0;
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    stderrBuf += chunk;
    const m = stderrBuf.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/);
    if (m) cdpPort = Number(m[1]);
  });

  const activePortFile = path.join(profileDir, 'DevToolsActivePort');
  const deadline = Date.now() + 12000;
  while (!cdpPort && Date.now() < deadline) {
    if (fs.existsSync(activePortFile)) {
      const firstLine = fs.readFileSync(activePortFile, 'utf8').split(/\r?\n/)[0].trim();
      if (/^\d+$/.test(firstLine)) cdpPort = Number(firstLine);
    }
    if (!cdpPort) await sleep(60);
  }
  if (!cdpPort) {
    try {
      child.kill();
    } catch {}
    fs.rmSync(profileDir, { recursive: true, force: true });
    throw new Error(`Browser failed to expose CDP port. stderr=${stderrBuf}`);
  }

  let wsPath = '';
  const listDeadline = Date.now() + 8000;
  while (!wsPath && Date.now() < listDeadline) {
    try {
      const targets = await httpGetJson(`http://127.0.0.1:${cdpPort}/json/list`);
      const pageTarget = Array.isArray(targets) && targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (pageTarget) {
        const idx = pageTarget.webSocketDebuggerUrl.indexOf('/devtools/');
        if (idx !== -1) wsPath = pageTarget.webSocketDebuggerUrl.slice(idx);
      }
    } catch {}
    if (!wsPath) await sleep(60);
  }
  if (!wsPath) {
    try {
      child.kill();
    } catch {}
    fs.rmSync(profileDir, { recursive: true, force: true });
    throw new Error('Timed out waiting for CDP page target');
  }

  const cdp = await RawCdpClient.connect(cdpPort, wsPath);
  const cleanup = () => {
    cdp.close();
    try {
      child.kill();
    } catch {}
    try {
      fs.rmSync(profileDir, { recursive: true, force: true });
    } catch {}
  };

  return { cdp, cleanup };
}

test('Sovereign Static & RAM-Contract Verification (Zero-Playwright)', async () => {
  const requiredFiles = [
    'docs/index.html',
    'docs/ot-mrak-kam-svetlina.html',
    'docs/sigma3/nasvetlo_graph_pro.js',
    'docs/sigma3/ot_mrak_kam_svetlina.js',
    'docs/sigma3/sigma3_modules.js',
    'docs/sigma3/styles.css',
    'docs/sigma3/nasvetlo_verifier.wasm',
    'docs/data/svetlina_runtime_payload.json',
  ];
  for (const rel of requiredFiles) {
    assert.ok(fs.existsSync(path.join(root, rel)), `Missing required built asset: ${rel}`);
  }

  const svetHtml = fs.readFileSync(path.join(root, 'docs', 'ot-mrak-kam-svetlina.html'), 'utf8');
  assert.match(
    svetHtml,
    /id="svetAllRedCount"[^>]*>Показани:\s*50\s+от\s+1460\s+RED\s+флага</,
    'Pre-hydration SSR #svetAllRedCount must be "Показани: 50 от 1460 RED флага"'
  );

  const payloadRaw = fs.readFileSync(path.join(root, 'docs', 'data', 'svetlina_runtime_payload.json'), 'utf8');
  const payload = JSON.parse(payloadRaw);
  const nd = payload.networkData || {};
  for (const key of ['liveCommercialCases', 'liveVasKzkCases', 'liveAdfiKandCases']) {
    assert.ok(Array.isArray(nd[key]) && nd[key].length > 0, `networkData.${key} must be populated`);
    const s = JSON.stringify(nd[key]);
    assert.equal(EXCLUDED_RE.test(s), false, `EXCLUDED_RE leak in ${key}`);
    assert.equal(FORBIDDEN_REF_RE.test(s), false, `Forbidden reference leak in ${key}`);
    assert.equal(/\b\d{10}\b/.test(s), false, `10-digit EGN leak in ${key}`);
  }

  const wasmBytes = fs.readFileSync(path.join(root, 'docs', 'sigma3', 'nasvetlo_verifier.wasm'));
  const { instance } = await WebAssembly.instantiate(wasmBytes, {});
  for (const fn of ['alloc', 'dealloc', 'sha256_hash', 'scan_egn_count', 'binomial_upper_tail']) {
    assert.equal(typeof instance.exports[fn], 'function', `WASM export missing: ${fn}`);
  }
});

test('AETERNA RAM-VERIFIER v1.0 In-RAM Audit + GPU/WASM Gate on docs/', (t) => {
  const verifier = findRamVerifierBinary();
  if (!verifier) {
    if (process.env.SOVEREIGN_REQUIRE_CDP === '1') {
      assert.fail('SOVEREIGN_REQUIRE_CDP=1 but aeterna-ram-verifier.exe is missing');
    }
    t.skip('aeterna-ram-verifier.exe not present on this runner');
    return;
  }

  const stdout = execFileSync(
    verifier,
    [
      '--dist',
      'docs',
      '--gpu',
      '--wait-js',
      'Boolean(window.NASVETLO_GRAPH_PRO && window.SIGMA3 && window.SIGMA3_MOD)',
      '--eval-json',
      '({ hasPro: Boolean(window.NASVETLO_GRAPH_PRO), hasSigma3: Boolean(window.SIGMA3), hasMod: Boolean(window.SIGMA3_MOD) })',
    ],
    { cwd: root, encoding: 'utf8', timeout: 60000 }
  );

  const report = JSON.parse(stdout);
  assert.equal(report.status, 'PASS', `RAM-VERIFIER failed: ${stdout}`);
  assert.deepEqual(report.missing_local_refs, [], 'RAM-VERIFIER found missing local refs');
  assert.deepEqual(report.server_http_404s, [], 'RAM-VERIFIER recorded HTTP 404s');
  assert.ok(report.gpu_report, 'RAM-VERIFIER must produce gpu_report');
  assert.deepEqual(report.gpu_report.console_errors, [], 'RAM-VERIFIER recorded console errors');
  assert.deepEqual(report.gpu_report.js_exceptions, [], 'RAM-VERIFIER recorded JS exceptions');
  assert.deepEqual(report.gpu_report.network_errors, [], 'RAM-VERIFIER recorded network errors');
  assert.equal(report.gpu_report.eval_result.hasPro, true);
  assert.equal(report.gpu_report.eval_result.hasSigma3, true);
  assert.equal(report.gpu_report.eval_result.hasMod, true);
});

test('Sovereign Raw WebSocket CDP E2E: 9-Node Graph (index.html) & Judicial Graph v3.0 (ot-mrak-kam-svetlina.html)', async (t) => {
  const browserBin = findBrowserBinary();
  if (!browserBin) {
    if (process.env.SOVEREIGN_REQUIRE_CDP === '1') {
      assert.fail('SOVEREIGN_REQUIRE_CDP=1 but Chrome/Edge binary is missing');
    }
    t.skip('Chrome/Edge binary not found on this runner');
    return;
  }

  const { server, port, server404s } = await startStaticDocsServer();
  const { cdp, cleanup } = await launchHeadlessBrowser(browserBin);

  try {
    await cdp.call('Page.enable');
    await cdp.call('Runtime.enable');
    await cdp.call('Network.enable');
    await cdp.call('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 960,
      deviceScaleFactor: 1,
      mobile: false,
    });

    // =========================================================================
    // PAGE 1: docs/index.html (#tab-graph / #networkCanvas)
    // =========================================================================
    cdp.clearErrors();
    await cdp.call('Page.navigate', { url: `http://127.0.0.1:${port}/index.html` });
    await cdp.waitFor(
      'Boolean(document.querySelector(".tab-btn[data-tab=\\"graph\\"]") && window.NASVETLO_GRAPH_PRO && window.SIGMA3 && window.SIGMA3.state && window.SIGMA3.state.meta)',
      20000,
      'index.html hydration'
    );

    await cdp.clickSelector('.tab-btn[data-tab="graph"]');
    await cdp.waitFor(
      `(() => {
        const sec = document.getElementById('tab-graph');
        const c = document.getElementById('networkCanvas');
        const g = window.SIGMA3 && window.SIGMA3.state && window.SIGMA3.state.graph;
        return Boolean(sec && !sec.hidden && c && c.getBoundingClientRect().width >= 600 && g && g.nodes && g.nodes.length > 0);
      })()`,
      15000,
      'tab-graph canvas activation'
    );
    await sleep(450);

    const homeInit = await cdp.evaluate(`(() => {
      const c = document.getElementById('networkCanvas');
      const r = c.getBoundingClientRect();
      const ctx = c.getContext('2d');
      const px = ctx.getImageData(Math.round(c.width / 2), Math.round(c.height / 2), 1, 1).data;
      const hudBtns = document.querySelectorAll('#tab-graph .graph-pro-hud button').length;
      const stats = (document.getElementById('graphStatsBox') || {}).textContent || '';
      return { w: r.width, h: r.height, centerAlpha: px[3], hudBtns, stats };
    })()`);
    assert.equal(homeInit.hudBtns, 10, `Expected 10 HUD buttons on #tab-graph, got ${homeInit.hudBtns}`);
    assert.ok(homeInit.stats.includes('възли') && homeInit.stats.includes('връзки'), `Missing stats: ${homeInit.stats}`);
    assert.ok(homeInit.w >= 650 && homeInit.h >= 600, `Unexpected #networkCanvas size: ${JSON.stringify(homeInit)}`);
    assert.equal(homeInit.centerAlpha, 255, 'Homepage #networkCanvas must not be blank/transparent');

    // All 4 layouts: stratified, radial, matrix, cluster
    for (const mode of ['stratified', 'radial', 'matrix', 'cluster']) {
      await cdp.clickSelector(`#tab-graph .graph-pro-hud [data-pro-layout="${mode}"]`);
      await sleep(450);
      const layoutState = await cdp.evaluate(`(() => ({
        active: document.querySelector('#tab-graph .graph-pro-hud [data-pro-layout="${mode}"]')?.classList.contains('is-active'),
        mode: window.SIGMA3.state.graph.layoutMode,
        boxes: (window.SIGMA3.state.graph.matrixBoxes || []).length
      }))()`);
      assert.equal(layoutState.active, true, `Layout button ${mode} must be active on index.html`);
      assert.equal(layoutState.mode, mode, `state.graph.layoutMode must be ${mode}`);
      if (mode === 'matrix') {
        assert.ok(layoutState.boxes > 0, 'Matrix layout must produce matrixBoxes on index.html');
      }
    }

    // Multi-hop cycle (onHopDepth via [data-pro-action="ego"])
    const hopSequence = [];
    for (let i = 0; i < 5; i++) {
      await cdp.clickSelector('#tab-graph .graph-pro-hud [data-pro-action="ego"]');
      await sleep(120);
      const depth = await cdp.evaluate('Number(window.SIGMA3.state.graph.hopDepth || 0)');
      hopSequence.push(depth);
    }
    assert.deepEqual(hopSequence, [1, 2, 3, 99, 0], `Expected multi-hop cycle [1,2,3,99,0], got ${JSON.stringify(hopSequence)}`);

    // Light / Dark canvas theme toggle
    await cdp.clickSelector('#tab-graph .graph-pro-hud [data-pro-action="theme"]');
    await sleep(120);
    assert.equal(await cdp.evaluate('Boolean(document.querySelector("#tab-graph .graph-canvas-wrap.is-pro-light"))'), true);
    await cdp.clickSelector('#tab-graph .graph-pro-hud [data-pro-action="theme"]');
    await sleep(120);
    assert.equal(await cdp.evaluate('Boolean(document.querySelector("#tab-graph .graph-canvas-wrap.is-pro-dark"))'), true);

    // Minimap click-to-pan (ensure canvas is scrolled into 1440x960 viewport first)
    await cdp.evaluate('document.getElementById("networkCanvas")?.scrollIntoView({ behavior: "instant", block: "center", inline: "center" })');
    await sleep(100);
    const beforePan = await cdp.evaluate(`(() => {
      const c = document.getElementById('networkCanvas');
      const r = c.getBoundingClientRect();
      const g = window.SIGMA3.state.graph;
      const mm = g.minimapMeta;
      return { panX: g.panX, panY: g.panY, mm, left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    })()`);
    const clickXHome = beforePan.mm ? beforePan.left + beforePan.mm.x + 24 : beforePan.right - 140;
    const clickYHome = beforePan.mm ? beforePan.top + beforePan.mm.y + 28 : beforePan.bottom - 80;
    await cdp.clickPoint(clickXHome, clickYHome);
    await sleep(180);
    const afterPan = await cdp.evaluate('({ panX: window.SIGMA3.state.graph.panX, panY: window.SIGMA3.state.graph.panY })');
    assert.ok(
      Math.abs(afterPan.panX - beforePan.panX) > 1 || Math.abs(afterPan.panY - beforePan.panY) > 1,
      `Minimap click-to-pan did not change camera on index.html: before=${JSON.stringify(beforePan)}, after=${JSON.stringify(afterPan)}`
    );

    // Fullscreen toggle via HUD + Esc overlay guard + F shortcut
    await cdp.clickSelector('#tab-graph .graph-pro-hud [data-pro-action="fullscreen"]');
    await sleep(200);
    const fsHome = await cdp.evaluate(`(() => {
      const sh = document.getElementById('graphShell');
      const r = sh.getBoundingClientRect();
      return {
        isFs: sh.classList.contains('is-fullscreen'),
        bodyHas: document.body.classList.contains('has-graph-fullscreen'),
        w: r.width,
        h: r.height,
      };
    })()`);
    assert.equal(fsHome.isFs, true, '#graphShell must enter .is-fullscreen');
    assert.equal(fsHome.bodyHas, true, 'body must gain .has-graph-fullscreen');
    assert.ok(fsHome.w >= 1400 && fsHome.h >= 900, `Fullscreen #graphShell size mismatch: ${JSON.stringify(fsHome)}`);

    // Overlay guard: open #dossierDrawer while fullscreen, press Esc -> drawer closes, fullscreen stays
    const hasListSlug = await cdp.evaluate('Boolean(document.querySelector("#graphNodeList li[data-open-slug]"))');
    if (hasListSlug) {
      await cdp.clickSelector('#graphNodeList li[data-open-slug]');
      await cdp.waitFor('Boolean(document.getElementById("dossierDrawer")?.classList.contains("open"))', 5000, 'dossierDrawer open');
      await cdp.pressKey('Escape', 'Escape', 27);
      await sleep(150);
      const afterEscOverlay = await cdp.evaluate(`({
        drawerOpen: document.getElementById('dossierDrawer')?.classList.contains('open'),
        isFs: document.getElementById('graphShell')?.classList.contains('is-fullscreen'),
      })`);
      assert.equal(afterEscOverlay.drawerOpen, false, 'Esc should close #dossierDrawer');
      assert.equal(afterEscOverlay.isFs, true, 'Esc must NOT close #graphShell fullscreen while #dossierDrawer was open');
    }

    // Now press Esc with no overlays -> fullscreen exits
    await cdp.pressKey('Escape', 'Escape', 27);
    await sleep(150);
    assert.equal(await cdp.evaluate('Boolean(document.getElementById("graphShell")?.classList.contains("is-fullscreen"))'), false);

    // F shortcut toggles fullscreen
    await cdp.evaluate('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
    await cdp.pressKey('f', 'KeyF', 70);
    await sleep(150);
    assert.equal(await cdp.evaluate('Boolean(document.getElementById("graphShell")?.classList.contains("is-fullscreen"))'), true);
    await cdp.pressKey('Escape', 'Escape', 27);
    await sleep(150);
    assert.equal(await cdp.evaluate('Boolean(document.getElementById("graphShell")?.classList.contains("is-fullscreen"))'), false);

    cdp.assertNoErrors('docs/index.html');

    // =========================================================================
    // PAGE 2: docs/ot-mrak-kam-svetlina.html (#svetGraphPanel / #svetNetworkCanvas)
    // =========================================================================
    cdp.clearErrors();
    await cdp.call('Page.navigate', { url: `http://127.0.0.1:${port}/ot-mrak-kam-svetlina.html` });
    await cdp.waitFor(
      `Boolean(
        window.NASVETLO_GRAPH_PRO &&
        document.querySelector('[data-svet-viz="graph"]') &&
        document.getElementById('svetAllRedCount') &&
        (document.getElementById('svetlinaSearchStatus')?.textContent || '').includes('Показани')
      )`,
      20000,
      'ot-mrak-kam-svetlina.html hydration'
    );

    const preHydrationCountText = await cdp.evaluate('(document.getElementById("svetAllRedCount")?.textContent || "").trim()');
    assert.equal(
      preHydrationCountText,
      'Показани: 50 от 1460 RED флага',
      `Expected pre-hydration #svetAllRedCount === "Показани: 50 от 1460 RED флага", got "${preHydrationCountText}"`
    );

    // Verify Judicial Graph is immediately visible on initial load (no hidden tab hunting!)
    await cdp.waitFor(
      `(() => {
        const panel = document.getElementById('svetGraphPanel');
        const c = document.getElementById('svetNetworkCanvas');
        const mm = document.getElementById('svetMinimapCanvas');
        return Boolean(panel && !panel.hidden && c && mm && c.getBoundingClientRect().width >= 650 && c.width > 0);
      })()`,
      15000,
      'svetGraphPanel visible by default on boot'
    );
    await sleep(450);

    const svetInit = await cdp.evaluate(`(() => {
      const c = document.getElementById('svetNetworkCanvas');
      const r = c.getBoundingClientRect();
      const ctx = c.getContext('2d');
      const px = ctx.getImageData(Math.round(c.width / 2), Math.round(c.height / 2), 1, 1).data;
      const proControls = document.querySelectorAll('#svetGraphPanel [data-pro-layout], #svetGraphPanel [data-pro-action]').length;
      const tableRows = document.querySelectorAll('#svetGraphMasterTbody tr').length;
      const stats = (document.getElementById('svetGraphStatsBox') || {}).textContent || '';
      const preset = (document.getElementById('svetGraphPresetSelect') || {}).value || '';
      const hasHeroBtn = Boolean(document.getElementById('svetOpenGraphQuickBtn'));
      return { w: r.width, h: r.height, centerAlpha: px[3], proControls, tableRows, stats, preset, hasHeroBtn };
    })()`);
    assert.equal(svetInit.preset, 'judicial_omni', `Expected default preset judicial_omni, got ${svetInit.preset}`);
    assert.equal(svetInit.proControls, 10, `Expected 10 core pro layout/action controls on #svetGraphPanel, got ${svetInit.proControls}`);
    assert.equal(svetInit.hasHeroBtn, true, 'Expected #svetOpenGraphQuickBtn in top Hero banner');
    assert.ok(svetInit.tableRows >= 20, `Expected >= 20 rows in #svetGraphMasterTable, got ${svetInit.tableRows}`);
    assert.ok(svetInit.stats.includes('възли') && svetInit.stats.includes('връзки'), `Missing judicial stats: ${svetInit.stats}`);
    assert.ok(svetInit.w >= 650 && svetInit.h >= 600, `Unexpected #svetNetworkCanvas size: ${JSON.stringify(svetInit)}`);
    assert.equal(svetInit.centerAlpha, 255, 'Judicial #svetNetworkCanvas must not be blank');

    // Switch to live_court_cases preset & verify eiss_case nodes + type filter chips
    await cdp.evaluate(`(() => {
      const sel = document.getElementById('svetGraphPresetSelect');
      sel.value = 'live_court_cases';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await sleep(350);
    const liveStatsAll = await cdp.evaluate('(document.getElementById("svetGraphStatsBox")?.textContent || "")');
    assert.ok(liveStatsAll.includes('възли'), `live_court_cases failed to render: ${liveStatsAll}`);

    // Toggle eiss_case chip off -> visible node count must drop (proving eiss_case nodes exist)
    await cdp.clickSelector('#svetGraphTypeFilters .svet-type-chip[data-svet-node-type="eiss_case"]');
    await sleep(200);
    const liveStatsFiltered = await cdp.evaluate('(document.getElementById("svetGraphStatsBox")?.textContent || "")');
    assert.notEqual(liveStatsFiltered, liveStatsAll, 'Toggling eiss_case filter chip must alter visible node count in live_court_cases');

    // Restore all node types and return to judicial_omni
    await cdp.clickSelector('#svetGraphTypeFilters .svet-type-chip[data-svet-node-type="ALL"]');
    await sleep(150);
    await cdp.evaluate(`(() => {
      const sel = document.getElementById('svetGraphPresetSelect');
      sel.value = 'judicial_omni';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await sleep(350);

    // All 4 layouts: stratified, radial, matrix, cluster
    for (const mode of ['stratified', 'radial', 'matrix', 'cluster']) {
      await cdp.clickSelector(`#svetGraphPanel [data-pro-layout="${mode}"]`);
      await sleep(420);
      const isAct = await cdp.evaluate(`Boolean(document.querySelector('#svetGraphPanel [data-pro-layout="${mode}"]')?.classList.contains('is-active'))`);
      assert.equal(isAct, true, `Judicial layout ${mode} button must become active`);
    }

    // Hop pills (.svet-hop-pill) + Connectivity Box on node selection
    await cdp.clickSelector('.svet-hop-pill[data-svet-hop="2"]');
    await sleep(150);
    assert.equal(await cdp.evaluate('Boolean(document.querySelector(".svet-hop-pill[data-svet-hop=\\"2\\"]")?.classList.contains("is-active"))'), true);
    await cdp.clickSelector('.svet-hop-pill[data-svet-hop="0"]');
    await sleep(150);

    await cdp.clickSelector('#svetGraphMasterTbody tr[data-svet-table-focus]');
    await cdp.waitFor(
      `(() => {
        const insp = document.getElementById('svetGraphInspector');
        const cb = document.getElementById('svetConnectivityBox');
        const layers = document.querySelectorAll('#svetGraphInspector .mrezha-four-layers .mrezha-layer-box').length;
        return Boolean(insp && insp.classList.contains('is-open') && layers === 4 && cb && !cb.hidden && cb.textContent.trim().length > 20);
      })()`,
      5000,
      'Mrezhata 4-layer judicial inspector + svetConnectivityBox populated'
    );

    // Autocomplete + 8-hop BFS preset chain + Clear Path
    await cdp.typeInto('#svetPathFromInput', 'Маринова');
    await cdp.waitFor('!document.getElementById("svetPathFromAc").hidden && document.querySelectorAll("#svetPathFromAc .svet-ac-item").length > 0', 4000, 'svetPathFromAc autocomplete');

    await cdp.typeInto('#svetPathToInput', 'Бошов');
    await cdp.waitFor('!document.getElementById("svetPathToAc").hidden && document.querySelectorAll("#svetPathToAc .svet-ac-item").length > 0', 4000, 'svetPathToAc autocomplete');

    await cdp.clickSelector('.svet-chain-preset-chip');
    await cdp.waitFor(
      `(() => {
        const box = document.getElementById('svetPathResultBox');
        const clr = document.getElementById('svetBtnClearPath');
        return Boolean(box && getComputedStyle(box).display !== 'none' && box.textContent.includes('Открита верига') && clr && !clr.hidden);
      })()`,
      5000,
      'BFS shortest path result'
    );

    await cdp.clickSelector('#svetBtnClearPath');
    await sleep(250);
    assert.equal(await cdp.evaluate('Boolean(document.getElementById("svetBtnClearPath").hidden)'), true, '#svetBtnClearPath must hide after clearing path');

    // Drawer-to-graph jump while #svetGraphPanel is hidden
    await cdp.clickSelector('[data-svet-viz="map"]');
    await cdp.waitFor('Boolean(document.getElementById("svetGraphPanel").hidden)', 4000, 'svetGraphPanel hidden in map view');
    await cdp.clickSelector('.svet-ob-flag-btn[data-svet-open-judge]');
    await cdp.waitFor('Boolean(document.getElementById("svetDrawer")?.classList.contains("open") && document.querySelector("#svetDrawer [data-svet-jump-graph]"))', 5000, 'drawer open with jump-graph button');
    await cdp.clickSelector('#svetDrawer [data-svet-jump-graph]');
    await cdp.waitFor(
      `(() => {
        const p = document.getElementById('svetGraphPanel');
        const d = document.getElementById('svetDrawer');
        const cb = document.getElementById('svetConnectivityBox');
        const c = document.getElementById('svetNetworkCanvas');
        return Boolean(p && !p.hidden && d && !d.classList.contains('open') && cb && !cb.hidden && c && c.getBoundingClientRect().width >= 600);
      })()`,
      8000,
      'drawer-to-graph jump activation'
    );
    await sleep(500);

    // Fullscreen (#svetBtnFullscreen / F / Esc) + Drawer z-index > fullscreen panel z-index
    await cdp.clickSelector('#svetBtnFullscreen');
    await sleep(200);
    const svetFs = await cdp.evaluate(`(() => {
      const p = document.getElementById('svetGraphPanel');
      const d = document.getElementById('svetDrawer');
      const r = p.getBoundingClientRect();
      return {
        isFs: p.classList.contains('is-fullscreen'),
        w: r.width,
        h: r.height,
        panelZ: parseInt(getComputedStyle(p).zIndex, 10) || 0,
        drawerZ: parseInt(getComputedStyle(d).zIndex, 10) || 0,
      };
    })()`);
    assert.equal(svetFs.isFs, true, '#svetGraphPanel must enter .is-fullscreen');
    assert.ok(svetFs.w >= 1400 && svetFs.h >= 900, `Fullscreen #svetGraphPanel size mismatch: ${JSON.stringify(svetFs)}`);
    assert.ok(svetFs.drawerZ > svetFs.panelZ, `Drawer z-index (${svetFs.drawerZ}) must exceed fullscreen panel z-index (${svetFs.panelZ})`);

    // Escape guard regression: open #svetDrawer while #svetGraphPanel is fullscreen;
    // 1st Escape must close #svetDrawer while keeping fullscreen active; 2nd Escape exits fullscreen.
    const drawerTriggerSel = '#svetGraphNodeList .svet-mini-dossier-btn, #svetConnectivityBox [data-svet-open-judge], #svetConnectivityBox [data-svet-open-company], #svetConnectivityBox [data-svet-open-official], #svetConnectivityBox [data-svet-open-record], #svetConnectivityBox [data-svet-open-oblast]';
    const hasDrawerTrigger = await cdp.evaluate(`Boolean(document.querySelector(${JSON.stringify(drawerTriggerSel)}))`);
    assert.equal(hasDrawerTrigger, true, 'Expected dossier trigger button inside fullscreen #svetGraphPanel');
    await cdp.clickSelector(drawerTriggerSel);
    await cdp.waitFor('Boolean(document.getElementById("svetDrawer")?.classList.contains("open"))', 5000, 'svetDrawer open in fullscreen');
    await cdp.pressKey('Escape', 'Escape', 27);
    await sleep(150);
    const afterSvetEscOverlay = await cdp.evaluate(`({
      drawerOpen: Boolean(document.getElementById('svetDrawer')?.classList.contains('open')),
      isFs: Boolean(document.getElementById('svetGraphPanel')?.classList.contains('is-fullscreen')),
    })`);
    assert.equal(afterSvetEscOverlay.drawerOpen, false, '1st Escape must close #svetDrawer');
    assert.equal(afterSvetEscOverlay.isFs, true, '1st Escape must NOT exit #svetGraphPanel fullscreen while #svetDrawer was open');

    await cdp.pressKey('Escape', 'Escape', 27);
    await sleep(150);
    assert.equal(await cdp.evaluate('Boolean(document.getElementById("svetGraphPanel").classList.contains("is-fullscreen"))'), false, '2nd Escape must exit #svetGraphPanel fullscreen');

    await cdp.evaluate('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
    await cdp.pressKey('f', 'KeyF', 70);
    await sleep(150);
    assert.equal(await cdp.evaluate('Boolean(document.getElementById("svetGraphPanel").classList.contains("is-fullscreen"))'), true);
    await cdp.pressKey('Escape', 'Escape', 27);
    await sleep(150);
    assert.equal(await cdp.evaluate('Boolean(document.getElementById("svetGraphPanel").classList.contains("is-fullscreen"))'), false);

    // Dedicated Mrezhata Radar Minimap (#svetMinimapCanvas) click-to-pan
    await cdp.evaluate('document.getElementById("svetMinimapCanvas")?.scrollIntoView({ behavior: "instant", block: "center", inline: "center" })');
    await sleep(100);
    const mmBefore = await cdp.evaluate(`(() => {
      const c = document.getElementById('svetNetworkCanvas');
      const mm = document.getElementById('svetMinimapCanvas');
      const mr = mm.getBoundingClientRect();
      const ctx = c.getContext('2d');
      const d = ctx.getImageData(Math.round(c.width * 0.2), Math.round(c.height * 0.2), 180, 180).data;
      let sig = 0;
      for (let i = 0; i < d.length; i += 4) sig = (sig * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7) >>> 0;
      return { sig, clickX: mr.left + 32, clickY: mr.top + 24 };
    })()`);
    await cdp.clickPoint(mmBefore.clickX, mmBefore.clickY);
    await sleep(220);
    const mmAfter = await cdp.evaluate(`(() => {
      const c = document.getElementById('svetNetworkCanvas');
      const ctx = c.getContext('2d');
      const d = ctx.getImageData(Math.round(c.width * 0.2), Math.round(c.height * 0.2), 180, 180).data;
      let sig = 0;
      for (let i = 0; i < d.length; i += 4) sig = (sig * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7) >>> 0;
      const center = ctx.getImageData(Math.round(c.width / 2), Math.round(c.height / 2), 1, 1).data;
      return { sig, centerAlpha: center[3] };
    })()`);
    assert.equal(mmAfter.centerAlpha, 255, 'Canvas must remain non-blank after minimap click-to-pan');
    assert.notEqual(mmAfter.sig, mmBefore.sig, 'Minimap click-to-pan on #svetMinimapCanvas must pan the judicial graph viewport');

    // PNG & JSON Export handlers + privacy sanitization check
    await cdp.evaluate(`(() => {
      window.__svetDownloads = [];
      window.__svetBlobs = new Map();
      const origCreateObj = URL.createObjectURL.bind(URL);
      URL.createObjectURL = function (blob) {
        const u = origCreateObj(blob);
        window.__svetBlobs.set(u, blob);
        return u;
      };
      const origClick = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        if (this.download) {
          const entry = { download: this.download, href: this.href || '', text: null };
          const b = window.__svetBlobs.get(entry.href);
          if (b && b.text) {
            entry._promise = b.text().then((txt) => { entry.text = txt; });
          }
          window.__svetDownloads.push(entry);
          return;
        }
        return origClick.apply(this, arguments);
      };
    })()`);

    await cdp.clickSelector('#svetBtnExportPng');
    await sleep(250);
    await cdp.clickSelector('#svetBtnExportJson');
    await sleep(250);

    const exportsRes = await cdp.evaluate(`(async () => {
      for (const d of window.__svetDownloads) {
        if (d._promise) await d._promise;
      }
      return window.__svetDownloads.map((d) => ({ download: d.download, href: d.href, text: d.text }));
    })()`, true);

    const pngDl = exportsRes.find((d) => /\.png$/i.test(d.download));
    const jsonDl = exportsRes.find((d) => /\.json$/i.test(d.download));
    assert.ok(pngDl, 'Expected PNG download from #svetBtnExportPng');
    assert.ok(pngDl.href.startsWith('data:image/png;base64,') && pngDl.href.length > 5000, 'Exported PNG data URL must be non-empty');

    assert.ok(jsonDl && jsonDl.text, 'Expected JSON download from #svetBtnExportJson');
    const exportedJson = JSON.parse(jsonDl.text);
    assert.ok(Array.isArray(exportedJson.nodes) && exportedJson.nodes.length > 0, 'Exported JSON must include nodes');
    assert.ok(Array.isArray(exportedJson.edges), 'Exported JSON must include edges');
    assert.equal(EXCLUDED_RE.test(jsonDl.text), false, 'Exported JSON must contain 0 EXCLUDED_RE matches');
    assert.equal(FORBIDDEN_REF_RE.test(jsonDl.text), false, 'Exported JSON must contain 0 Вх. № leaks');
    const sanitizedExportText = jsonDl.text.replace(/"(?:procEur|wonEur|spentEur|amountEur|totalEur)":\d+/g, '"amt":0');
    assert.equal(/\b\d{10}\b/.test(sanitizedExportText), false, 'Exported JSON must contain 0 standalone 10-digit EGNs');

    cdp.assertNoErrors('docs/ot-mrak-kam-svetlina.html');
    assert.deepEqual(server404s, [], `Local HTTP server recorded 404s: ${JSON.stringify(server404s)}`);
  } finally {
    cleanup();
    server.close();
  }
});

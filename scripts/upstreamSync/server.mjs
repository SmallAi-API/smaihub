import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import nodePath from 'node:path';
import { fileURLToPath } from 'node:url';

import { createSync } from './sync.mjs';

export function createPanel(sync) {
  const token = randomUUID();
  const assets = new Map(
    [
      ['/', 'index.html'],
      ['/panel.css', 'panel.css'],
      ['/panel.js', 'panel.js'],
    ].map(([route, name]) => [
      route,
      readFileSync(new URL(name, import.meta.url), 'utf8').replace('SESSION_TOKEN', token),
    ]),
  );
  let running = false;
  let plan;
  function run(action) {
    running = true;
    function next() {
      if (!running) return;
      if (sync.step(action)) {
        action = 'pick';
        setImmediate(next);
      } else running = false;
    }
    setImmediate(next);
  }
  async function api({ action, id, index, ...input }) {
    const b = sync.state.batch;
    if (action !== 'status') {
      if (sync.status().checking) throw new Error('全仓类型检查进行中。');
      if (b && (b.id !== id || (action !== 'pause' && index !== b.index)))
        throw new Error('进度已变化，请刷新页面。');
      if (running && action !== 'pause') throw new Error('正在执行，请先暂停。');
      if (action === 'fetch') plan = sync.refresh();
      else if (action === 'start') {
        sync.start(input);
        plan = null;
        run('pick');
      } else if (action === 'pause') running = false;
      else if (b && ['continue', 'empty', 'duplicate', 'skip'].includes(action)) run(action);
      else if (b && action === 'confirmResolved') sync.confirmResolved(input.source, input.target);
      else if (b && action === 'excludeLegacy') sync.excludeLegacy();
      else if (b && ['cancel', 'finish'].includes(action)) {
        await sync.finish(action === 'cancel', input.target);
        plan = null;
      } else throw new Error('操作不可用，请刷新页面。');
    }
    if (!sync.state.batch && !plan) plan = sync.preview();
    return { ...sync.status(), plan, running };
  }
  return createServer(async (req, res) => {
    const host = '127.0.0.1:' + req.socket.localPort;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    );
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.headers.host !== host) return res.writeHead(403).end();
    if (req.method === 'GET' && assets.has(req.url)) {
      const type = req.url === '/' ? 'html' : req.url.endsWith('.css') ? 'css' : 'javascript';
      return res
        .writeHead(200, { 'Content-Type': 'text/' + type + '; charset=utf-8' })
        .end(assets.get(req.url));
    }
    if (
      req.method !== 'POST' ||
      req.url !== '/api' ||
      req.headers.origin !== 'http://' + host ||
      req.headers['x-sync-token'] !== token
    )
      return res.writeHead(403).end();
    res.setHeader('Content-Type', 'application/json');
    try {
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 256 * 1024) throw new Error('请求过长');
      }
      res.end(JSON.stringify(await api(JSON.parse(body))));
    } catch (error) {
      res.writeHead(400).end(JSON.stringify({ error: error.message }));
    }
  });
}

if (process.argv[1] && nodePath.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const panel = createPanel(createSync(fileURLToPath(new URL('../../', import.meta.url))));
  const url = 'http://127.0.0.1:47831/';
  panel.on('error', (error) => {
    process.stderr.write(
      error.code === 'EADDRINUSE' ? '端口已占用，请检查已打开的同步面板。' : error.message,
    );
    process.exitCode = 1;
  });
  panel.listen(47831, '127.0.0.1', () => {
    process.stdout.write('SMAIHUB  ' + url + '  请保留此窗口，暂停同步后可按 Ctrl+C 退出。\n');
    if (process.platform === 'win32' && process.argv.includes('--open'))
      execFile('explorer.exe', [url], { windowsHide: true });
  });
}

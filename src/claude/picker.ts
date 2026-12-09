// One picker run: a localhost web page backed by the shared picker session, open until the user
// sends picks, closes the page, or Claude cancels.

import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import * as path from 'node:path';
import { findAdb } from '../core/adb';
import { FromWebview, PickerMessages } from '../core/protocol';
import { createSession } from '../core/session';
import { findSources } from '../core/sourceMap';
import { webPage } from './bridge';
import { nodeWorkspace } from './workspace';

export type PickerResult = { png: Buffer; text: string } | { closed: true };

export interface PickerOptions {
  /** The folder searched for source locations. */
  root: string;
  helper: string;
  signal: AbortSignal;
  onUrl(url: string): void;
  log(line: string): void;
  /** How long the page may be gone (closed, or reloading) before the run ends. */
  closeGraceMs?: number;
}

const MAX_BODY = 30 * 1024 * 1024;

/** Where the last used device is remembered, if Claude Code gave the plugin a data folder. */
function deviceStore() {
  const dir = process.env.CLAUDE_PLUGIN_DATA;
  const file = dir ? path.join(dir, 'last-device') : undefined;
  return {
    get(): string | undefined {
      try {
        return file ? readFileSync(file, 'utf8') : undefined;
      } catch {
        return undefined;
      }
    },
    set(serial: string) {
      if (!dir || !file) return;
      mkdirSync(dir, { recursive: true });
      writeFileSync(file, serial);
    },
  };
}

export function openUrl(url: string, log: (line: string) => void) {
  execFile(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], (err) => err && log(`Couldn't open the browser: ${err.message}`));
}

export function runPicker(options: PickerOptions): Promise<PickerResult> {
  const token = randomBytes(16).toString('hex');
  const page = webPage();
  const clients = new Set<ServerResponse>();
  const store = deviceStore();
  const workspace = nodeWorkspace(options.root);

  return new Promise((resolve, reject) => {
    let closeTimer: NodeJS.Timeout | undefined;
    let finished = false;

    const session = createSession({
      ui: new PickerMessages((msg) => {
        for (const res of clients) res.write(`data: ${JSON.stringify(msg)}\n\n`);
      }),
      helper: options.helper,
      adbPath: () => process.env.AGENTSEE_ADB || findAdb(),
      adbHint: 'set the <code>AGENTSEE_ADB</code> environment variable',
      permissionApp: 'the app running Claude Code',
      findSources: (node, platform, ancestors) => findSources(workspace, node, platform, ancestors),
      lastDevice: store.get,
      rememberDevice: store.set,
      openSource: async () => {},
      deliver: async (png, text) => finish({ png, text }),
      log: options.log,
    });

    const server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://localhost');
      // The token keeps other web pages from reading the screen or posting picks.
      if (url.searchParams.get('t') !== token) return void res.writeHead(403).end();
      const route = `${req.method} ${url.pathname}`;
      if (route === 'GET /') return void res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(page);
      if (route === 'GET /alive') return void res.writeHead(204).end();
      if (route === 'GET /events') {
        clearTimeout(closeTimer);
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
        res.write(':ok\n\n');
        clients.add(res);
        res.on('close', () => {
          clients.delete(res);
          if (!clients.size && !finished) closeTimer = setTimeout(() => finish({ closed: true }), options.closeGraceMs ?? 10_000);
        });
        return;
      }
      if (route !== 'POST /message') return void res.writeHead(404).end();
      const chunks: Buffer[] = [];
      let size = 0;
      req.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_BODY) req.destroy();
        else chunks.push(chunk);
      });
      req.on('end', () => {
        let msg: FromWebview;
        try {
          msg = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        } catch {
          return void res.writeHead(400).end();
        }
        res.writeHead(204).end();
        void session.handle(msg);
      });
    });

    function shutDown() {
      finished = true;
      clearTimeout(closeTimer);
      session.reset();
      // Give the page its last message before the connection goes.
      setImmediate(() => {
        for (const res of clients) res.end();
        server.close();
        server.closeIdleConnections();
      });
    }

    function finish(result: PickerResult) {
      if (finished) return;
      shutDown();
      resolve(result);
    }

    options.signal.addEventListener('abort', () => {
      if (finished) return;
      shutDown();
      reject(new Error('cancelled'));
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => options.onUrl(`http://127.0.0.1:${(server.address() as AddressInfo).port}/?t=${token}`));
  });
}

// Renders dev/video/index.html to docs/agentsee.mp4 and docs/agentsee.gif.
// Needs Google Chrome and ffmpeg; no npm packages.
//   node dev/video/render.mjs                 full video
//   node dev/video/render.mjs --stills 3,12   PNG frames at those seconds, into dev/video/stills/
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const docs = path.join(here, '..', '..', 'docs');
const chromePath = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const FPS = 30;
const DURATION = 30;

const profile = mkdtempSync(path.join(tmpdir(), 'agentsee-video-'));
const chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--hide-scrollbars',
  '--window-size=1920,1080', '--force-device-scale-factor=1', '--no-first-run', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });

const port = await new Promise((resolve, reject) => {
  let log = '';
  chrome.stderr.on('data', (d) => {
    log += d;
    const m = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(log);
    if (m) resolve(m[1]);
  });
  chrome.on('exit', () => reject(new Error(`Chrome exited early:\n${log}`)));
});

const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let seq = 0;
const pending = new Map();
const waiting = new Map();
ws.onmessage = ({ data }) => {
  const msg = JSON.parse(data);
  if (msg.id) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result);
  } else waiting.get(msg.method)?.();
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  pending.set(++seq, { resolve, reject });
  ws.send(JSON.stringify({ id: seq, method, params }));
});
const run = async (expression) => {
  const res = await send('Runtime.evaluate', { expression, awaitPromise: true });
  if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description ?? res.exceptionDetails.text);
};

async function ffmpeg(args, feed) {
  const p = spawn('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: [feed ? 'pipe' : 'ignore', 'inherit', 'inherit'] });
  const closed = once(p, 'close');
  if (feed) {
    await feed(p.stdin);
    p.stdin.end();
  }
  const [code] = await closed;
  if (code !== 0) throw new Error(`ffmpeg exited with ${code}`);
}

try {
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  const loaded = new Promise((resolve) => waiting.set('Page.loadEventFired', resolve));
  await send('Page.navigate', { url: pathToFileURL(path.join(here, 'index.html')).href + '?render' });
  await loaded;
  await run('document.fonts.ready');

  const frame = async (t, params) => {
    await run(`render(${t})`);
    return Buffer.from((await send('Page.captureScreenshot', params)).data, 'base64');
  };

  const stills = process.argv.indexOf('--stills');
  if (stills !== -1) {
    const dir = path.join(here, 'stills');
    mkdirSync(dir, { recursive: true });
    for (const t of process.argv[stills + 1].split(',').map(Number)) {
      writeFileSync(path.join(dir, `${t}.png`), await frame(t, { format: 'png' }));
    }
    console.log(`Stills in ${dir}`);
  } else {
    mkdirSync(docs, { recursive: true });
    const mp4 = path.join(docs, 'agentsee.mp4');
    const gif = path.join(docs, 'agentsee.gif');
    await ffmpeg(['-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18',
      '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4], async (stdin) => {
      for (let i = 0; i < FPS * DURATION; i++) {
        const png = await frame(i / FPS, { format: 'png' });
        if (!stdin.write(png)) await once(stdin, 'drain');
        if (i % (FPS * 5) === 0) console.log(`${i / FPS}s / ${DURATION}s`);
      }
    });
    await ffmpeg(['-i', mp4, '-filter_complex',
      'fps=12,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
      '-loop', '0', gif]);
    console.log(`Wrote ${mp4}\nWrote ${gif}`);
  }
} finally {
  ws.close();
  const exited = once(chrome, 'exit');
  chrome.kill();
  await exited;
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}

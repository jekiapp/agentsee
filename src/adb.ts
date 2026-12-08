import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

export interface AdbOptions {
  adbPath: string;
  serial?: string;
}

const MAX_BUFFER = 64 * 1024 * 1024;

function run(opts: AdbOptions, args: string[], encoding: 'buffer'): Promise<Buffer>;
function run(opts: AdbOptions, args: string[], encoding: 'utf8'): Promise<string>;
function run(opts: AdbOptions, args: string[], encoding: 'buffer' | 'utf8'): Promise<Buffer | string> {
  const fullArgs = opts.serial ? ['-s', opts.serial, ...args] : args;
  return new Promise((resolve, reject) => {
    execFile(
      opts.adbPath,
      fullArgs,
      { encoding: encoding === 'buffer' ? 'buffer' : 'utf8', maxBuffer: MAX_BUFFER, timeout: 30_000 },
      (err, stdout, stderr) => {
        if (err) {
          const msg = (Buffer.isBuffer(stderr) ? stderr.toString('utf8') : stderr) || err.message;
          reject(new Error(`adb ${fullArgs.join(' ')} failed: ${msg.trim()}`));
          return;
        }
        resolve(stdout);
      },
    );
  });
}

/** PNG bytes of the current screen. */
export async function screenshot(opts: AdbOptions): Promise<Buffer> {
  const png = await run(opts, ['exec-out', 'screencap', '-p'], 'buffer');
  if (png.length < 8 || png.readUInt32BE(0) !== 0x89504e47) {
    throw new Error('screencap did not return a PNG. Is the device unlocked and awake?');
  }
  return png;
}

/** The current window hierarchy as uiautomator XML. */
export async function dumpHierarchy(opts: AdbOptions): Promise<string> {
  // Fast path: stream the dump straight to stdout.
  try {
    const out = await run(opts, ['exec-out', 'uiautomator', 'dump', '/dev/tty'], 'utf8');
    const xml = extractXml(out);
    if (xml) return xml;
  } catch {
    // Fall through to the file-based dump, which works on more devices.
  }
  const remote = '/sdcard/window_dump.xml';
  await run(opts, ['shell', 'uiautomator', 'dump', remote], 'utf8');
  const out = await run(opts, ['exec-out', 'cat', remote], 'utf8');
  const xml = extractXml(out);
  if (!xml) {
    throw new Error('uiautomator dump returned no hierarchy. The screen may be animating; try again.');
  }
  return xml;
}

/** `uiautomator dump /dev/tty` appends "UI hierchary dumped to: /dev/tty"; keep only the XML. */
export function extractXml(out: string): string | undefined {
  const start = out.indexOf('<?xml');
  const end = out.lastIndexOf('</hierarchy>');
  if (start === -1 || end === -1) return undefined;
  return out.slice(start, end + '</hierarchy>'.length);
}

/** The focused activity, e.g. "com.example.app/.MainActivity", or undefined if it cannot be read. */
export async function currentActivity(opts: AdbOptions): Promise<string | undefined> {
  try {
    const out = await run(opts, ['shell', 'dumpsys', 'window'], 'utf8');
    const m =
      out.match(/mCurrentFocus=Window\{[^}]*\s(\S+\/\S+)\}/) ??
      out.match(/mFocusedApp=.*?\s(\S+\/\S+)[\s}]/);
    return m?.[1];
  } catch {
    return undefined;
  }
}

export interface Device {
  serial: string;
  /** e.g. "Pixel 8 (emulator)" or "SM S921B". */
  label: string;
  emulator: boolean;
  /** Set when the device is listed but can't be used, e.g. unauthorized. */
  disabledReason?: string;
  /** Android unless set. */
  platform?: 'android' | 'ios';
  /** iOS Simulators: the simulator's name, which is also Device Hub's window title. */
  name?: string;
}

/** Every device adb knows about, including ones that can't be used yet (shown disabled). */
export async function listDevices(opts: AdbOptions): Promise<Device[]> {
  const out = await run({ adbPath: opts.adbPath }, ['devices', '-l'], 'utf8');
  const devices = parseDevices(out);
  // Every emulator reports a generic model (e.g. sdk_gphone64_arm64), so name emulators by their AVD.
  await Promise.all(
    devices
      .filter((d) => d.emulator && !d.disabledReason)
      .map(async (d) => {
        const avd = await avdName({ adbPath: opts.adbPath, serial: d.serial });
        if (avd) d.label = `${avd.replace(/_/g, ' ')} (emulator)`;
      }),
  );
  return devices;
}

async function avdName(opts: AdbOptions): Promise<string | undefined> {
  try {
    return (await run(opts, ['shell', 'getprop', 'ro.boot.qemu.avd_name'], 'utf8')).trim() || undefined;
  } catch {
    return undefined;
  }
}

export function parseDevices(out: string): Device[] {
  const devices: Device[] = [];
  for (const line of out.split('\n').slice(1)) {
    const m = /^(\S+)\s+(\S+)(.*)$/.exec(line.trim());
    if (!m) continue;
    const [, serial, state, rest] = m;
    const model = /model:(\S+)/.exec(rest)?.[1]?.replace(/_/g, ' ');
    const emulator = serial.startsWith('emulator-');
    const name = model ?? serial;
    devices.push({
      serial,
      emulator,
      label: emulator ? `${name} (emulator)` : name,
      disabledReason:
        state === 'device'
          ? undefined
          : state === 'unauthorized'
            ? 'unauthorized: accept the USB debugging prompt on the device'
            : state,
    });
  }
  return devices;
}

/**
 * Where adb lives. Cursor launched from the Dock has no shell PATH, so look in the usual
 * SDK locations before falling back to plain "adb".
 */
export function findAdb(env: NodeJS.ProcessEnv = process.env, home = os.homedir()): string {
  const roots = [env.ANDROID_HOME, env.ANDROID_SDK_ROOT, path.join(home, 'Library', 'Android', 'sdk'), path.join(home, 'Android', 'Sdk')];
  for (const root of roots) {
    if (!root) continue;
    const p = path.join(root, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
    if (existsSync(p)) return p;
  }
  return 'adb';
}

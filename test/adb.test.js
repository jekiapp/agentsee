// Runs the adb layer against a fake `adb` script that imitates a real device's output.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, writeFileSync, chmodSync, rmSync, readFileSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const adb = require('../dist/adb.js');

const fixture = path.join(__dirname, 'fixtures', 'login.xml');
let dir;
let fakeAdb;

before(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'fake-adb-'));
  // A 1x1 PNG.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  writeFileSync(path.join(dir, 'shot.png'), png);
  fakeAdb = path.join(dir, 'adb');
  writeFileSync(
    fakeAdb,
    `#!/bin/sh
# Drop "-s SERIAL".
if [ "$1" = "-s" ]; then echo "$2" > "${dir}/serial"; shift 2; fi
case "$*" in
  "devices -l") printf 'List of devices attached\\nemulator-5554          device product:sdk_gphone64 model:Pixel_8 device:emu64a transport_id:1\\nR58M123                unauthorized usb:1-1 transport_id:2\\n\\n' ;;
  "shell getprop ro.boot.qemu.avd_name") echo "Galaxy_S21_FE" ;;
  "exec-out screencap -p") cat "${dir}/shot.png" ;;
  "exec-out uiautomator dump /dev/tty")
    if [ -f "${dir}/tty-broken" ]; then echo "ERROR: could not get idle state."; exit 1; fi
    cat "${fixture}"; printf 'UI hierchary dumped to: /dev/tty\\n' ;;
  "shell uiautomator dump /sdcard/window_dump.xml") echo "UI hierchary dumped to: /sdcard/window_dump.xml" ;;
  "exec-out cat /sdcard/window_dump.xml") cat "${fixture}" ;;
  "shell dumpsys window") printf '  mCurrentFocus=Window{a1b2c3 u0 com.example.app/com.example.app.LoginActivity}\\n  mFocusedApp=ActivityRecord{x u0 com.example.app/.LoginActivity t12}\\n' ;;
  *) echo "unexpected: $*" >&2; exit 1 ;;
esac
`,
  );
  chmodSync(fakeAdb, 0o755);
});

after(() => rmSync(dir, { recursive: true, force: true }));

test('lists devices by AVD or model name, unauthorized ones disabled', async () => {
  assert.deepEqual(await adb.listDevices({ adbPath: fakeAdb }), [
    { serial: 'emulator-5554', emulator: true, label: 'Galaxy S21 FE (emulator)', disabledReason: undefined },
    { serial: 'R58M123', emulator: false, label: 'R58M123', disabledReason: 'unauthorized: accept the USB debugging prompt on the device' },
  ]);
});

test('finds adb in the SDK when it is not on PATH', () => {
  const sdk = path.join(dir, 'sdk');
  require('node:fs').mkdirSync(path.join(sdk, 'platform-tools'), { recursive: true });
  writeFileSync(path.join(sdk, 'platform-tools', 'adb'), '');
  assert.equal(adb.findAdb({ ANDROID_HOME: sdk }, path.join(dir, 'nohome')), path.join(sdk, 'platform-tools', 'adb'));
  assert.equal(adb.findAdb({}, path.join(dir, 'nohome')), 'adb');
});

test('dumps the hierarchy and strips the trailer', async () => {
  const xml = await adb.dumpHierarchy({ adbPath: fakeAdb, serial: 'emulator-5554' });
  assert.ok(xml.startsWith('<?xml'));
  assert.ok(xml.endsWith('</hierarchy>'));
  assert.equal(readFileSync(path.join(dir, 'serial'), 'utf8').trim(), 'emulator-5554');
});

test('falls back to the file dump when /dev/tty fails', async () => {
  writeFileSync(path.join(dir, 'tty-broken'), '');
  try {
    const xml = await adb.dumpHierarchy({ adbPath: fakeAdb });
    assert.ok(xml.includes('login_button'));
  } finally {
    rmSync(path.join(dir, 'tty-broken'));
  }
});

test('screenshot returns PNG bytes', async () => {
  const png = await adb.screenshot({ adbPath: fakeAdb });
  assert.equal(png.readUInt32BE(0), 0x89504e47);
});

test('reads the focused activity', async () => {
  assert.equal(await adb.currentActivity({ adbPath: fakeAdb }), 'com.example.app/com.example.app.LoginActivity');
});

test('reports a missing adb clearly', async () => {
  await assert.rejects(adb.listDevices({ adbPath: path.join(dir, 'nope') }), /ENOENT|failed/);
});

test('extractXml', () => {
  assert.equal(adb.extractXml('junk<?xml x?><hierarchy></hierarchy>\nUI hierchary dumped'), '<?xml x?><hierarchy></hierarchy>');
  assert.equal(adb.extractXml('ERROR: null root node'), undefined);
});

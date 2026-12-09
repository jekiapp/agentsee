import * as esbuild from 'esbuild';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';

const watch = process.argv.includes('--watch');

const common = {
  bundle: true,
  platform: 'node',
  target: 'node18',
  format: 'cjs',
  sourcemap: true,
  logLevel: 'info',
};

const builds = [
  // The extension itself. `vscode` is provided by the editor at runtime.
  { ...common, entryPoints: ['src/cursor/extension.ts'], outfile: 'dist/extension.js', external: ['vscode'] },
  // Pure logic, built separately so the tests can run without an editor.
  { ...common, entryPoints: ['src/core/hierarchy.ts'], outfile: 'dist/hierarchy.js' },
  { ...common, entryPoints: ['src/core/adb.ts'], outfile: 'dist/adb.js' },
  { ...common, entryPoints: ['src/core/context.ts'], outfile: 'dist/context.js' },
  { ...common, entryPoints: ['src/core/ios.ts'], outfile: 'dist/ios.js' },
  // The Claude Code plugin's server. Installing a plugin runs no build, so this output is committed.
  { ...common, entryPoints: ['src/claude/server.ts'], outfile: 'plugin/dist/server.js', sourcemap: false },
];

/**
 * The iOS Simulator helper: a universal (Apple silicon + Intel) macOS binary that reads the
 * simulator's accessibility tree. Built only on macOS, and only when the source changed.
 */
function buildNative() {
  const src = 'native/axdump.swift';
  const out = 'dist/agentsee-ax';
  if (process.platform !== 'darwin') return;
  if (existsSync(out) && statSync(out).mtimeMs > statSync(src).mtimeMs) return copyToPlugin(out);
  const archs = ['arm64', 'x86_64'];
  try {
    for (const a of archs) execFileSync('xcrun', ['swiftc', '-O', '-target', `${a}-apple-macos12`, src, '-o', `${out}-${a}`], { stdio: 'inherit' });
    execFileSync('lipo', ['-create', ...archs.map((a) => `${out}-${a}`), '-output', out], { stdio: 'inherit' });
    for (const a of archs) execFileSync('rm', ['-f', `${out}-${a}`]);
    console.log(`  ${out}  (universal)`);
    copyToPlugin(out);
  } catch (err) {
    console.warn(`Could not build ${out}; iOS Simulator support will be unavailable. ${err.message}`);
  }
}

function copyToPlugin(helper) {
  const to = 'plugin/dist/agentsee-ax';
  // Only when it changed, so a rebuild doesn't touch the committed binary.
  if (existsSync(to) && readFileSync(to).equals(readFileSync(helper))) return;
  mkdirSync('plugin/dist', { recursive: true });
  copyFileSync(helper, to);
}

if (watch) {
  for (const b of builds) (await esbuild.context(b)).watch();
} else {
  await Promise.all(builds.map((b) => esbuild.build(b)));
}
buildNative();

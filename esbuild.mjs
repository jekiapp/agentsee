import * as esbuild from 'esbuild';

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
  { ...common, entryPoints: ['src/extension.ts'], outfile: 'dist/extension.js', external: ['vscode'] },
  // Pure logic, built separately so the tests can run without an editor.
  { ...common, entryPoints: ['src/hierarchy.ts'], outfile: 'dist/hierarchy.js' },
  { ...common, entryPoints: ['src/adb.ts'], outfile: 'dist/adb.js' },
  { ...common, entryPoints: ['src/context.ts'], outfile: 'dist/context.js' },
];

if (watch) {
  for (const b of builds) (await esbuild.context(b)).watch();
} else {
  await Promise.all(builds.map((b) => esbuild.build(b)));
}

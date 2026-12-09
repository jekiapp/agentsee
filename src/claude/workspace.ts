import { promises as fs } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { EXCLUDE_DIRS, MAX_FILES, SourceFile, Workspace } from '../core/sourceMap';

const SOURCE = /\.(xml|kt|java|swift|m|dart|strings|arb)$/;
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_DEPTH = 20;

/** "**\/*.{kt,java}" -> a regex over "/"-separated relative paths. */
export function globToRegExp(glob: string): RegExp {
  const body = glob.replace(/\*\*\/|\*\*|\*|\{[^}]*\}|[.+?^$()|[\]\\]/g, (t) => {
    if (t === '**/') return '(?:.*/)?';
    if (t === '**') return '.*';
    if (t === '*') return '[^/]*';
    if (t[0] === '{') return `(?:${t.slice(1, -1).split(',').join('|')})`;
    return `\\${t}`;
  });
  return new RegExp(`^${body}$`);
}

/** The project folder on disk, read once per picker. */
export function nodeWorkspace(root: string): Workspace {
  let listing: Promise<string[]> | undefined;
  const cache = new Map<string, Promise<SourceFile>>();

  async function list(): Promise<string[]> {
    // Searching a whole home folder or disk would take minutes and read unrelated files.
    const resolved = path.resolve(root);
    if (resolved === os.homedir() || resolved === path.parse(resolved).root) return [];
    const found: string[] = [];
    const walk = async (dir: string, depth: number): Promise<void> => {
      const entries = await fs.readdir(path.join(root, dir), { withFileTypes: true }).catch(() => []);
      for (const e of entries) {
        if (found.length >= MAX_FILES) return;
        const rel = dir ? `${dir}/${e.name}` : e.name;
        if (e.isDirectory()) {
          if (depth < MAX_DEPTH && !EXCLUDE_DIRS.includes(e.name)) await walk(rel, depth + 1);
        } else if (e.isFile() && SOURCE.test(e.name)) {
          found.push(rel);
        }
      }
    };
    await walk('', 0);
    return found.sort();
  }

  const read = (file: string) => {
    let f = cache.get(file);
    if (!f) {
      const full = path.join(root, file);
      f = fs
        .stat(full)
        .then(async (s) => ({ file, text: s.size > MAX_BYTES ? '' : await fs.readFile(full, 'utf8') }))
        .catch(() => ({ file, text: '' }));
      cache.set(file, f);
    }
    return f;
  };

  return {
    async files(glob) {
      const re = globToRegExp(glob);
      const names = (await (listing ??= list())).filter((f) => re.test(f));
      return Promise.all(names.map(read));
    },
  };
}

#!/usr/bin/env node
/**
 * Live byte check: every published file of this commit is fetched from the public site and its SHA-256 compared with the
 * file on disk. Exits 1 on any difference, so a release is never called verified from local bytes.
 *
 *   node scripts/verify-live.mjs [--base https://montri-th.github.io/landexpropriation/]
 */
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join, resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const base = opt('--base', 'https://montri-th.github.io/landexpropriation/');
const files = execFileSync('git', ['ls-files'], {cwd: root, encoding: 'utf8'}).trim().split('\n').filter(p => !/^(tests|scripts)\//.test(p) && !p.startsWith('.') && p !== 'package.json');
const sha = b => createHash('sha256').update(b).digest('hex');
let failed = 0;
for (let i = 0; i < files.length; i += 8) {
  await Promise.all(files.slice(i, i + 8).map(async p => {
    try {
      const r = await fetch(new URL(p, base).href + `?attest=${Date.now()}`, {cache: 'no-store'});
      const live = sha(Buffer.from(await r.arrayBuffer()));
      if (!r.ok || live !== sha(readFileSync(join(root, p)))) { failed++; console.log(`MISMATCH ${p} (${r.status})`); }
    } catch (e) { failed++; console.log(`MISMATCH ${p} (${e.message})`); }
  }));
}
console.log(`live bytes: ${files.length - failed} of ${files.length} equal at ${base}`);
process.exit(failed ? 1 : 0);

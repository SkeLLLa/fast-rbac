// Normalizes generated API docs: LF line endings, no trailing whitespace and
// a single trailing newline, so `git diff --check` stays clean.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

for (const dir of process.argv.slice(2)) {
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.md')) {
      continue;
    }
    const path = join(dir, file);
    const text = readFileSync(path, 'utf8');
    const normalized = `${text
      .replaceAll('\r\n', '\n')
      .replaceAll(/[ \t]+$/gm, '')
      .trimEnd()}\n`;
    if (normalized !== text) {
      writeFileSync(path, normalized);
    }
  }
}

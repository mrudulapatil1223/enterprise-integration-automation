import { readdir, stat } from 'node:fs/promises';
import { resolve } from 'node:path';

const directories = (await readdir('reports', { withFileTypes: true })).filter((entry) =>
  entry.isDirectory(),
);
for (const entry of directories.sort((a, b) => b.name.localeCompare(a.name))) {
  const html = resolve('reports', entry.name, 'index.html');
  const excel = resolve('reports', entry.name, 'results.xlsx');
  if (
    (await stat(html).catch(() => null))?.isFile() &&
    (await stat(excel).catch(() => null))?.isFile()
  ) {
    console.log(html + '\n' + excel);
    process.exit(0);
  }
}
console.error('No completed report. Run a Playwright suite first.');
process.exitCode = 1;

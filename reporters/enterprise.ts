import type { FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import ExcelJS from 'exceljs';

const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[character]!,
  );
const style = `
  *{box-sizing:border-box}body{margin:0;background:#f3f6fc;color:#162943;font:15px system-ui}
  main{max-width:1100px;margin:auto;padding:32px 16px}header{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
  button,a{background:#1b4b92;color:white;border:0;border-radius:8px;padding:10px 14px;font:inherit;text-decoration:none;cursor:pointer}
  .cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:14px}.card,section{background:white;border:1px solid #dce5f2;border-radius:14px;padding:16px}
  .card strong{display:block;font-size:1.25em;margin-top:8px}section{margin-top:18px;overflow:auto}h2{margin-top:0}table{border-collapse:collapse;width:100%;text-align:left}
  td,th{padding:10px;border-bottom:1px solid #dfe7f0}th{background:#edf3fb}.PASS{color:#116044}.FAIL,.TIMED-OUT{color:#9c1430}.SKIPPED{color:#48566a}
  pre{white-space:pre-wrap;overflow-wrap:anywhere}img{max-width:100%}article{break-inside:avoid;margin-bottom:1em}button:focus-visible,a:focus-visible{outline:3px solid #ea9b27}
  @media print{header div{display:none}main{padding:0}body{background:white}thead{display:table-header-group}tr{break-inside:avoid}}
`;
export default class EnterpriseReporter implements Reporter {
  private results = new Map<TestCase, TestResult>();
  onTestEnd(test: TestCase, result: TestResult) {
    this.results.set(test, result);
  }
  async onEnd(result: FullResult) {
    const stamp = result.startTime.toISOString().replaceAll(':', '-');
    const directory = join('reports', stamp + '-' + randomUUID().slice(0, 8));
    await mkdir(directory, { recursive: true });
    const summary = [
      ['Execution Result', result.status.toUpperCase()],
      ['Total Duration', result.duration + ' ms'],
      [
        'Execution Time in IST',
        new Intl.DateTimeFormat('en-IN', {
          timeZone: 'Asia/Kolkata',
          dateStyle: 'medium',
          timeStyle: 'medium',
        }).format(result.startTime) + ' IST',
      ],
    ];
    const workbook = new ExcelJS.Workbook();
    const summarySheet = workbook.addWorksheet('Summary');
    const testsSheet = workbook.addWorksheet('Test Results', {
      views: [{ state: 'frozen', ySplit: 1 }],
    });
    const failedSheet = workbook.addWorksheet('Failed Test Evidence', {
      views: [{ state: 'frozen', ySplit: 1 }],
    });
    summarySheet.addRow(['Metric', 'Value']);
    for (const row of summary) summarySheet.addRow(row);
    testsSheet.addRow(['Stable Test ID', 'Test Name', 'Status', 'Duration (ms)']);
    failedSheet.addRow(['Test ID', 'Test name', 'Error message', 'Screenshots']);
    const rows: string[] = [];
    const evidence: string[] = [];
    const ordered = [...this.results.entries()].sort(([a], [b]) =>
      a.titlePath().join('/').localeCompare(b.titlePath().join('/')),
    );
    for (const [test, attempt] of ordered) {
      const match = /^\[([^\]]+)\] (.*)$/.exec(test.title);
      const project = test.parent.project()?.name ?? 'unknown';
      const id = match?.[1] ?? 'AUTH-' + test.title.split(' ').at(-1)?.toUpperCase();
      const name = (match?.[2] ?? test.title) + ' (' + project + ')';
      const status = {
        passed: 'PASS',
        failed: 'FAIL',
        skipped: 'SKIPPED',
        timedOut: 'TIMED OUT',
        interrupted: 'FAIL',
      }[attempt.status];
      testsSheet.addRow([id, name, status, attempt.duration]);
      rows.push(
        `<tr><td>${escape(id)}</td><td>${escape(name)}</td><td class="${status.replace(' ', '-')}">${status}</td><td>${attempt.duration} ms</td></tr>`,
      );
      if (status !== 'FAIL' && status !== 'TIMED OUT') continue;
      const error = attempt.errors
        .map((item) => item.message ?? item.value ?? 'Unknown error')
        .join('\n')
        .replace(/\u001b\[[0-9;]*m/g, '');
      const screenshots: { buffer: Buffer; extension: 'png' | 'jpeg' }[] = [];
      for (const attachment of attempt.attachments) {
        if (!['image/png', 'image/jpeg'].includes(attachment.contentType)) continue;
        const buffer =
          attachment.body ??
          (attachment.path ? await readFile(attachment.path).catch(() => undefined) : undefined);
        if (buffer)
          screenshots.push({
            buffer,
            extension: attachment.contentType === 'image/png' ? 'png' : 'jpeg',
          });
      }
      const excelRow = failedSheet.addRow([id, name, error, screenshots.length || 'None']);
      if (screenshots.length) excelRow.height = 120 * screenshots.length;
      for (const [index, screenshot] of screenshots.entries()) {
        const imageId = workbook.addImage({
          base64: screenshot.buffer.toString('base64'),
          extension: screenshot.extension,
        });
        failedSheet.addImage(imageId, {
          tl: { col: 3, row: excelRow.number - 1 + index / screenshots.length },
          ext: { width: 240, height: 135 },
        });
      }
      evidence.push(
        `<article><h3>${escape(id)} · ${escape(name)}</h3><pre>${escape(error)}</pre>${screenshots
          .map(
            ({ buffer, extension }) =>
              `<img alt="Failure screenshot for ${escape(id)}" src="data:image/${extension};base64,${buffer.toString('base64')}">`,
          )
          .join('')}</article>`,
      );
    }
    for (const [sheet, widths] of [
      [summarySheet, [30, 34]],
      [testsSheet, [22, 70, 18, 18]],
      [failedSheet, [22, 52, 75, 38]],
    ] as const) {
      widths.forEach((width, index) => {
        sheet.getColumn(index + 1).width = width;
      });
      sheet.getRow(1).eachCell((cell) => {
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B4B92' } };
      });
    }
    await workbook.xlsx.writeFile(join(directory, 'results.xlsx'));
    await writeFile(
      join(directory, 'index.html'),
      `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>IntegrateFlow test report</title><style>${style}</style>
    <main><header><h1>IntegrateFlow test report</h1><div><button type="button" onclick="window.print()">Print / Save PDF</button> <a href="results.xlsx" download>Download Excel</a></div></header>
    <div class="cards">${summary.map(([label, value]) => `<div class="card">${label}<strong>${escape(value)}</strong></div>`).join('')}</div>
    <section><h2>Test Results</h2><table><thead><tr><th>Stable Test ID</th><th>Test Name</th><th>Status</th><th>Duration</th></tr></thead><tbody>${rows.join('')}</tbody></table></section>
    ${evidence.length ? `<section><h2>Failed Test Evidence</h2>${evidence.join('')}</section>` : ''}</main></html>`,
    );
    console.log('Enterprise report: ' + directory);
  }
}

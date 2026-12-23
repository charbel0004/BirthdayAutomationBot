const test = require('node:test');
const assert = require('node:assert/strict');
const XLSX = require('xlsx');
const { PDFDocument } = require('pdf-lib');
const { workbook, pdf } = require('../src/presentation-exports');
const report = { selectedYear: 2026, generatedAt: '2026-10-25', rankings: [{ presenter: 'Test Recruit', username: 'recruit', topic: 'Communication', slot: null, attempt1Score: 0, attempt2Score: null, allowSecondAttempt: false, totalScore: 0, attempt1Breakdown: [{ evaluator: 'Evaluator', score: 0 }] }] };
test('Presentation workbook preserves zero grades and exports evaluator details', () => {
  const book = XLSX.read(workbook(report), { type: 'buffer' });
  assert.deepEqual(book.SheetNames, ['Results', 'Evaluations', 'Summary']);
  const row = XLSX.utils.sheet_to_json(book.Sheets.Results)[0];
  assert.equal(row['Selected result /100'], 0);
  assert.equal(row['Attempt 2 /100'], 'Not enabled');
  assert.equal(XLSX.utils.sheet_to_json(book.Sheets.Evaluations)[0]['Score /100'], 0);
});
test('Presentation PDF paginates long reports and supports empty results', async () => {
  assert.equal((await PDFDocument.load(await pdf({ ...report, rankings: [] }))).getPageCount(), 1);
  const content = await pdf({ ...report, rankings: Array.from({ length: 18 }, (_, i) => ({ ...report.rankings[0], presenter: `Recruit ${i}`, topic: 'Long topic '.repeat(40) })) });
  assert.ok((await PDFDocument.load(content)).getPageCount() >= 19);
  if (process.env.PRESENTATION_EXPORT_PREVIEW) await require('node:fs/promises').writeFile('/tmp/presentation-export-preview.pdf', await pdf(report));
});

const XLSX = require('xlsx');
const { PDFDocument, rgb } = require('pdf-lib');
const fontkit = require('@pdf-lib/fontkit');
const fs = require('node:fs/promises');
const path = require('node:path');

function workbook(report) {
  const book = XLSX.utils.book_new();
  const sheets = {
    Results: report.rankings.map((row) => ({ Presenter: row.presenter, Username: row.username, Topic: row.topic, 'Scheduled at': row.slot || 'Not booked', 'Attempt 1 /100': row.attempt1Score ?? 'Pending', 'Attempt 2 /100': row.allowSecondAttempt ? row.attempt2Score ?? 'Pending' : 'Not enabled', 'Selected result /100': row.totalScore ?? 'Pending' })),
    Evaluations: report.rankings.flatMap((row) => [1, 2].flatMap((attempt) => (row[`attempt${attempt}Breakdown`] || []).map((entry) => ({ Presenter: row.presenter, Username: row.username, Attempt: attempt, Evaluator: entry.evaluator, 'Score /100': entry.score })))),
    Summary: [{ Year: report.selectedYear, 'Generated at': report.generatedAt, Presenters: report.rankings.length, Scored: report.rankings.filter((row) => row.totalScore !== null).length, Method: 'Weighted presentation average; enabled second attempt replaces first when scored. Inactive recruits excluded.' }]
  };
  for (const [name, rows] of Object.entries(sheets)) {
    const sheet = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Information: 'No results available.' }]);
    sheet['!cols'] = Object.keys(rows[0] || { Information: '' }).map((key) => ({ wch: Math.min(65, Math.max(18, key.length + 4)) }));
    sheet['!autofilter'] = { ref: sheet['!ref'] };
    XLSX.utils.book_append_sheet(book, sheet, name);
  }
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' });
}

async function pdf(report) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const fonts = path.join(__dirname, '../assets/certificate-generator/Fonts');
  const regular = await doc.embedFont(await fs.readFile(path.join(fonts, 'OpenSans-Regular.ttf')), { subset: true });
  const bold = await doc.embedFont(await fs.readFile(path.join(fonts, 'OpenSans-Bold.ttf')), { subset: true });
  const ink = rgb(.12, .19, .27), muted = rgb(.38, .44, .51), accent = rgb(.73, .12, .18);
  let page, y;
  function newPage() {
    page = doc.addPage([595.28, 841.89]); y = 748;
    page.drawRectangle({ x: 40, y: 788, width: 515, height: 4, color: accent });
    page.drawText(`PRESENTATION RESULTS  /  ${report.selectedYear}`, { x: 40, y: 767, size: 10, font: bold, color: ink });
  }
  function line(text, size = 10, strong = false, color = ink) {
    const font = strong ? bold : regular;
    // Wrap by measured glyph width, including long unbroken topics and names.
    let current = '';
    for (const char of String(text).replace(/[\r\n\t]/g, ' ')) {
      if (font.widthOfTextAtSize(current + char, size) > 510) {
        if (y < 65) newPage();
        page.drawText(current, { x: 40, y, size, font, color }); y -= size + 7; current = '';
      }
      current += char;
    }
    if (y < 65) newPage();
    page.drawText(current, { x: 40, y, size, font, color }); y -= size + 7;
  }
  newPage(); y -= 20;
  line('Presentation assessment report', 23, true);
  line(`Generated: ${report.generatedAt}`, 9, false, muted); y -= 15;
  const scored = report.rankings.filter((row) => row.totalScore !== null);
  line(`${report.rankings.length} presenters     ${scored.length} scored     ${report.rankings.length - scored.length} pending`, 12, true);
  line('Scores are normalized to 100 and weighted by evaluator role.', 10, false, muted);
  line('A scored, enabled second attempt replaces the first attempt.', 10, false, muted);
  line('Active recruits only. Administrative report; download does not publish grades.', 9, false, muted); y -= 18;
  line('RESULTS OVERVIEW', 12, true);
  if (!report.rankings.length) line('No presentation results are available for this year.');
  for (const row of report.rankings) {
    line(`${row.presenter} (@${row.username})`, 11, true);
    line(`Selected result: ${row.totalScore ?? 'Pending'}${row.totalScore === null ? '' : ' /100'}    |    Attempt 1: ${row.attempt1Score ?? 'Pending'}    |    Attempt 2: ${row.allowSecondAttempt ? row.attempt2Score ?? 'Pending' : 'Not enabled'}`, 9);
    y -= 8;
  }
  for (const row of report.rankings) {
    newPage(); y -= 20;
    line(row.presenter, 21, true); line(`@${row.username}`, 10, false, muted);
    line(`Topic: ${row.topic}`); line(`Scheduled: ${row.slot || 'Not booked'}`); y -= 12;
    line(`Selected presentation result: ${row.totalScore ?? 'Pending'}${row.totalScore === null ? '' : ' /100'}`, 15, true); y -= 10;
    for (const attempt of [1, 2]) {
      if (attempt === 2 && !row.allowSecondAttempt) continue;
      line(`ATTEMPT ${attempt}  /  ${row[`attempt${attempt}Score`] ?? 'Pending'}`, 12, true);
      const entries = row[`attempt${attempt}Breakdown`] || [];
      if (!entries.length) line('No evaluations recorded.', 10, false, muted);
      for (const entry of entries) line(`${entry.evaluator}: ${entry.score} /100`);
      y -= 15;
    }
  }
  const pages = doc.getPages();
  pages.forEach((item, index) => item.drawText(`INTERNAL ASSESSMENT REPORT                                      ${index + 1} / ${pages.length}`, { x: 40, y: 30, size: 8, font: regular, color: muted }));
  doc.setTitle(`Presentation results ${report.selectedYear}`);
  return Buffer.from(await doc.save());
}
module.exports = { workbook, pdf };

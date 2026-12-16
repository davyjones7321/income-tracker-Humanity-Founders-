import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { toDateString } from '../src/utils/period.js';

const escapePdfText = (value) =>
  value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

const monthDay = (day) => {
  const today = new Date();
  return toDateString(new Date(today.getFullYear(), today.getMonth(), Math.min(day, today.getDate())));
};

const ROWS = [
  [1, 'ACME STUDIO PAYROLL', '6,200.00', 'CR'],
  [2, 'CITY POWER & LIGHT', '128.40', ''],
  [3, 'WHOLE FOODS MARKET', '142.36', ''],
  [3, 'NETFLIX.COM', '15.99', ''],
  [4, 'SHELL OIL', '62.00', ''],
  [6, "TRADER JOE'S", '96.80', ''],
  [7, 'COMCAST INTERNET', '74.99', ''],
  [8, 'UNIQLO', '189.99', ''],
  [10, 'SPOTIFY USA', '11.99', ''],
  [12, 'CVS PHARMACY', '28.75', ''],
  [14, 'UBER TRIP', '24.60', ''],
  [16, 'AMAZON MARKETPLACE', '54.25', ''],
];

export function statementLines() {
  const [start, end] = [monthDay(1), monthDay(30)];
  return [
    'NORTHWIND BANK - EVERYDAY CHECKING',
    `Statement period ${start} to ${end}`,
    '',
    'DATE        DESCRIPTION                    AMOUNT',
    '------------------------------------------------',
    ...ROWS.map(([day, description, amount, marker]) => {
      const line = `${monthDay(day)}  ${description.padEnd(30)} ${amount}${marker ? ` ${marker}` : ''}`;
      return line.trimEnd();
    }),
    '',
    'Thank you for banking with Northwind.',
  ];
}

export function buildStatementPdf(lines = statementLines()) {
  const content = [
    'BT',
    '/F1 9 Tf',
    '40 760 Td',
    '13 TL',
    ...lines.map((line) => `(${escapePdfText(line)}) Tj T*`),
    'ET',
  ].join('\n');

  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((body, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });

  const startxref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${startxref}\n%%EOF\n`;

  return Buffer.from(pdf, 'latin1');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const target = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../data/sample-statement.pdf');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, buildStatementPdf());
  console.log(`Wrote ${target}`);
}

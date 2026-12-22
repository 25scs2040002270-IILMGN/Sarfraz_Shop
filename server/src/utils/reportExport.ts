import PDFDocument from 'pdfkit';

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvBuffer(
  headers: string[],
  rows: Array<Array<string | number>>
): Buffer {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  return Buffer.from('\uFEFF' + lines.join('\r\n'), 'utf8');
}

export interface ReportPdfOptions {
  shopName: string;
  shopAddress: string;
  title: string;
  dateRangeLabel: string;
  summary: Array<{ label: string; value: string }>;
  headers: string[];
  rows: Array<Array<string | number>>;
  note?: string;
}

export function buildReportPdfBuffer(opts: ReportPdfOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const isWide = opts.headers.length >= 6;
    const doc = new PDFDocument({
      size: 'A4',
      layout: isWide ? 'landscape' : 'portrait',
      margin: 36,
      info: {
        Title: `${opts.title} - ${opts.shopName}`,
        Author: opts.shopName,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const leftX = 36;
    const pageWidth = doc.page.width - 72;
    let y = 36;

    doc.font('Helvetica-Bold').fontSize(14).fillColor('#0f172a');
    doc.text(opts.shopName, leftX, y, { width: pageWidth });
    y = doc.y + 2;

    doc.font('Helvetica').fontSize(8.5).fillColor('#64748b');
    doc.text(opts.shopAddress, leftX, y, { width: pageWidth });
    y = doc.y + 10;

    doc.moveTo(leftX, y).lineTo(leftX + pageWidth, y).lineWidth(1).strokeColor('#cbd5e1').stroke();
    y += 10;

    doc.font('Helvetica-Bold').fontSize(13).fillColor('#b45309');
    doc.text(opts.title, leftX, y);
    doc.font('Helvetica').fontSize(9).fillColor('#334155');
    doc.text(
      `${opts.dateRangeLabel}   |   Generated: ${new Date().toLocaleString('en-IN')}`,
      leftX,
      doc.y + 2
    );
    y = doc.y + 12;

    // Summary metrics box
    if (opts.summary.length > 0) {
      const boxHeight = Math.ceil(opts.summary.length / 3) * 26 + 12;
      doc.roundedRect(leftX, y, pageWidth, boxHeight, 4).fillAndStroke('#f8fafc', '#e2e8f0');
      const colW = pageWidth / Math.min(3, opts.summary.length);
      opts.summary.forEach((item, idx) => {
        const colIdx = idx % 3;
        const rowIdx = Math.floor(idx / 3);
        const sx = leftX + 10 + colIdx * colW;
        const sy = y + 8 + rowIdx * 26;
        doc.font('Helvetica').fontSize(7.5).fillColor('#64748b').text(item.label, sx, sy, {
          width: colW - 14,
        });
        doc.font('Helvetica-Bold').fontSize(9).fillColor('#0f172a').text(item.value, sx, sy + 10, {
          width: colW - 14,
        });
      });
      y += boxHeight + 14;
    }

    // Table Header
    const colCount = Math.max(1, opts.headers.length);
    const colWidth = pageWidth / colCount;

    const drawTableHeader = () => {
      doc.rect(leftX, y, pageWidth, 22).fill('#0f172a');
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#ffffff');
      opts.headers.forEach((h, i) => {
        doc.text(h, leftX + i * colWidth + 5, y + 7, {
          width: colWidth - 10,
          ellipsis: true,
        });
      });
      y += 23;
    };

    if (opts.rows.length === 0) {
      doc.font('Helvetica').fontSize(9.5).fillColor('#64748b');
      doc.text('No records found for this report and date range.', leftX, y + 8);
      y += 28;
    } else {
      drawTableHeader();
      opts.rows.forEach((row, rIdx) => {
        if (y > doc.page.height - 70) {
          doc.addPage();
          y = 36;
          drawTableHeader();
        }
        if (rIdx % 2 === 1) {
          doc.rect(leftX, y, pageWidth, 20).fill('#f8fafc');
        }
        doc.font('Helvetica').fontSize(8).fillColor('#0f172a');
        row.forEach((cell, cIdx) => {
          doc.text(String(cell ?? ''), leftX + cIdx * colWidth + 5, y + 6, {
            width: colWidth - 10,
            ellipsis: true,
          });
        });
        y += 20;
        doc
          .moveTo(leftX, y)
          .lineTo(leftX + pageWidth, y)
          .lineWidth(0.4)
          .strokeColor('#e2e8f0')
          .stroke();
      });
    }

    if (opts.note) {
      y += 14;
      if (y > doc.page.height - 60) {
        doc.addPage();
        y = 36;
      }
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#475569').text('Note:', leftX, y);
      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor('#64748b')
        .text(opts.note, leftX, doc.y + 2, { width: pageWidth });
    }

    doc.end();
  });
}

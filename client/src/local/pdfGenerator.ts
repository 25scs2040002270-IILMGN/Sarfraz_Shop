import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { FullInvoiceRecord, ReportPreviewResponse } from '../types';

interface LoadedImageInfo {
  dataUrl: string;
  width: number;
  height: number;
}

const imageCache = new Map<string, LoadedImageInfo>();

async function loadImageInfo(src: string): Promise<LoadedImageInfo | null> {
  if (imageCache.has(src)) {
    return imageCache.get(src)!;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width || 200;
        const h = img.naturalHeight || img.height || 100;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        const pngUrl = canvas.toDataURL('image/png');
        const info = { dataUrl: pngUrl, width: w, height: h };
        imageCache.set(src, info);
        resolve(info);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function fmtRs(amount: number): string {
  return `Rs. ${new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0)}`;
}

function fmtQty(q: number): string {
  return Number.isInteger(q) ? String(q) : q.toFixed(2);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function generateInvoicePdfBlob(
  invoice: FullInvoiceRecord,
  forcedDocType?: 'receipt' | 'bill'
): Promise<{ blob: Blob; filename: string }> {
  const isReceipt = (forcedDocType ?? invoice.recordType) === 'receipt';
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth(); // 210
  const leftX = 14;
  const rightX = pageWidth - 14; // 196
  const contentWidth = rightX - leftX; // 182
  let y = 14;

  // Header Logo + Shop Info
  let textStartX = leftX;
  if (invoice.shop.logoDataUrl) {
    const imgInfo = await loadImageInfo(invoice.shop.logoDataUrl);
    if (imgInfo) {
      const maxW = 34;
      const maxH = 20;
      const scale = Math.min(maxW / imgInfo.width, maxH / imgInfo.height);
      const drawW = imgInfo.width * scale;
      const drawH = imgInfo.height * scale;
      doc.addImage(imgInfo.dataUrl, 'PNG', leftX, y, drawW, drawH);
      textStartX = leftX + drawW + 4;
    }
  }

  const rightBoxWidth = 62;
  const shopTextWidth = Math.max(55, rightX - rightBoxWidth - textStartX - 4);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  const nameLines = doc.splitTextToSize(invoice.shop.shopName, shopTextWidth);
  doc.text(nameLines, textStartX, y + 4);
  let shopY = y + 4 + nameLines.length * 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  const addrLines = doc.splitTextToSize(invoice.shop.shopAddress, shopTextWidth);
  doc.text(addrLines, textStartX, shopY);
  shopY += addrLines.length * 3.8;

  const contactParts = [
    invoice.shop.phone ? `Ph: ${invoice.shop.phone}` : '',
    invoice.shop.alternatePhone ? `Alt: ${invoice.shop.alternatePhone}` : '',
    invoice.shop.email || '',
  ].filter(Boolean);
  if (contactParts.length > 0) {
    const contactLines = doc.splitTextToSize(contactParts.join(' | '), shopTextWidth);
    doc.text(contactLines, textStartX, shopY + 1);
    shopY += contactLines.length * 3.8 + 1;
  }
  if (invoice.isGstInvoice && invoice.shop.isGstRegistered && invoice.shop.gstin) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`GSTIN: ${invoice.shop.gstin}`, textStartX, shopY + 1.5);
    shopY += 5;
  }

  // Right Document Header Box
  const docTitle = isReceipt
    ? 'SERVICE RECEIPT / JOB SLIP'
    : invoice.isGstInvoice
      ? 'TAX INVOICE'
      : invoice.shop.invoiceTitle.toUpperCase().includes('TAX INVOICE')
        ? 'CASH MEMO / BILL'
        : invoice.shop.invoiceTitle.toUpperCase();

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(180, 83, 9);
  doc.text(docTitle, rightX, y + 4, { align: 'right' });

  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(
    isReceipt ? `Receipt ID: ${invoice.invoiceNumber}` : `Bill No: ${invoice.invoiceNumber}`,
    rightX,
    y + 10,
    { align: 'right' }
  );

  let metaY = y + 15;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  if (!isReceipt && invoice.receiptIssuedAt) {
    doc.text(`Service Receipt ID: ${invoice.invoiceNumber}`, rightX, metaY, { align: 'right' });
    metaY += 4.2;
  }
  doc.text(
    `${isReceipt ? 'Drop-Off Date' : 'Date'}: ${invoice.invoiceDate}`,
    rightX,
    metaY,
    { align: 'right' }
  );
  metaY += 4.2;
  if (invoice.deliveryDate) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(180, 83, 9);
    doc.text(`Delivery Date: ${invoice.deliveryDate}`, rightX, metaY, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    metaY += 4.2;
  }
  doc.text(`Status: ${invoice.paymentStatus.toUpperCase()}`, rightX, metaY, { align: 'right' });

  y = Math.max(shopY, metaY + 4) + 3;
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(leftX, y, rightX, y);
  y += 5;

  // Customer & Vehicle Box — ONLY on Final Bill so Service Receipt stays short
  if (!isReceipt) {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(leftX, y, contentWidth, 23, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('BILL TO (CUSTOMER)', leftX + 4, y + 5);
    doc.text('VEHICLE DETAILS', leftX + 98, y + 5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(invoice.customerName || 'Walk-in Customer', leftX + 4, y + 10.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    if (invoice.customerPhone) {
      doc.text(`Mobile: ${invoice.customerPhone}`, leftX + 4, y + 15.2);
    }
    if (invoice.customerAddress) {
      const addrShort =
        invoice.customerAddress.length > 52
          ? `${invoice.customerAddress.slice(0, 49)}...`
          : invoice.customerAddress;
      doc.text(addrShort, leftX + 4, y + 19.6);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(invoice.vehicleNumber || 'N/A', leftX + 98, y + 10.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text(`Type: ${invoice.vehicleType || '—'}`, leftX + 98, y + 15.2);
    if (!invoice.isGstInvoice) {
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text('Non-GST Bill (Unregistered Dealer)', leftX + 98, y + 19.6);
    }

    y += 28;
  }

  // Line Items Table
  const tableRows = invoice.items.map((item, idx) => {
    const meta = [
      item.categoryName ? `Cat: ${item.categoryName}` : '',
      item.brandName ? `Brand: ${item.brandName}` : '',
      item.tyreTypeName ? `Type: ${item.tyreTypeName}` : '',
      item.sizeName ? `Size: ${item.sizeName}` : '',
      item.tyreNumber ? `Tyre#: ${item.tyreNumber}` : '',
      item.vehicleDetails ? `Vehicle: ${item.vehicleDetails}` : '',
    ].filter(Boolean);
    const sub = [meta.join(' | '), item.jobNotes].filter(Boolean).join(' — ');
    const fullDesc = sub ? `${item.description}\n${sub}` : item.description;
    return [
      String(idx + 1),
      fullDesc,
      fmtQty(item.quantity),
      fmtRs(item.unitPrice),
      fmtRs(item.lineTotal),
    ];
  });

  autoTable(doc, {
    startY: y,
    margin: { left: leftX, right: 14 },
    head: [
      [
        '#',
        isReceipt ? 'Job Description, Work on Vehicle & Tyre Details' : 'Work / Product & Tyre Details',
        'Qty',
        'Rate',
        'Amount',
      ],
    ],
    body: tableRows,
    styles: { fontSize: 8.5, cellPadding: 2.5, textColor: [15, 23, 42] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 10 },
      1: { cellWidth: 'auto' },
      2: { cellWidth: 18, halign: 'right' },
      3: { cellWidth: 26, halign: 'right' },
      4: { cellWidth: 28, halign: 'right', fontStyle: 'bold' },
    },
  });

  const lastY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y + 30;
  let afterTableY = lastY + 8;
  if (afterTableY > 240) {
    doc.addPage();
    afterTableY = 16;
  }

  // Left side: Notes & Payments
  let leftNotesY = afterTableY;
  if (invoice.notes) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text('Notes:', leftX, leftNotesY);
    leftNotesY += 4.2;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    const noteLines = doc.splitTextToSize(invoice.notes, 90);
    doc.text(noteLines, leftX, leftNotesY);
    leftNotesY += noteLines.length * 3.8 + 3;
  }

  if (invoice.payments.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text('Payment History:', leftX, leftNotesY);
    leftNotesY += 4.2;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    invoice.payments.forEach((pmt) => {
      doc.text(
        `${pmt.paymentDate} · ${pmt.paymentMethod.toUpperCase()} · ${fmtRs(pmt.amount)}${
          pmt.referenceNo ? ` (${pmt.referenceNo})` : ''
        }`,
        leftX,
        leftNotesY
      );
      leftNotesY += 4;
    });
  }

  // Right side: Totals
  let sumY = afterTableY;
  const sumLabelX = leftX + 108;
  const drawSumRow = (label: string, val: string, bold = false, color: [number, number, number] = [15, 23, 42]) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(9);
    doc.setTextColor(color[0], color[1], color[2]);
    doc.text(label, sumLabelX, sumY);
    doc.text(val, rightX, sumY, { align: 'right' });
    sumY += 5.2;
  };

  drawSumRow('Subtotal:', fmtRs(invoice.subtotal));
  if (invoice.discountAmount > 0) {
    drawSumRow('Discount:', `- ${fmtRs(invoice.discountAmount)}`, false, [180, 83, 9]);
  }
  if (invoice.isGstInvoice) {
    drawSumRow(`GST (${invoice.gstRateApplied}%):`, fmtRs(invoice.gstAmount));
  }
  doc.setDrawColor(203, 213, 225);
  doc.line(sumLabelX, sumY - 1, rightX, sumY - 1);
  sumY += 3;
  drawSumRow(isReceipt ? 'Estimated / Total:' : 'Final Amount:', fmtRs(invoice.totalAmount), true);
  drawSumRow(isReceipt ? 'Advance Paid:' : 'Amount Paid:', fmtRs(invoice.amountPaid), false, [4, 120, 87]);
  const balance = Math.max(0, Number((invoice.totalAmount - invoice.amountPaid).toFixed(2)));
  drawSumRow(
    isReceipt ? 'Balance on Delivery:' : 'Balance Due:',
    fmtRs(balance),
    true,
    balance > 0 ? [185, 28, 28] : [15, 23, 42]
  );

  let footerY = Math.max(leftNotesY, sumY) + 8;
  if (footerY > 270) {
    doc.addPage();
    footerY = 20;
  }

  doc.setDrawColor(226, 232, 240);
  doc.line(leftX, footerY, rightX, footerY);
  footerY += 5;

  let noteCursorY = footerY;
  if (isReceipt) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(180, 83, 9);
    const receiptNotice = doc.splitTextToSize(
      `Please present this Service Receipt (${invoice.invoiceNumber}) on Delivery Date to collect your vehicle/tyre and receive your Final Bill.`,
      115
    );
    doc.text(receiptNotice, leftX, noteCursorY);
    noteCursorY += receiptNotice.length * 3.6 + 1.5;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  if (invoice.shop.invoiceTerms) {
    const tLines = doc.splitTextToSize(invoice.shop.invoiceTerms, 115);
    doc.text(tLines, leftX, noteCursorY);
    noteCursorY += tLines.length * 3.3 + 1;
  }
  if (invoice.shop.invoiceFooterNote) {
    const fLines = doc.splitTextToSize(invoice.shop.invoiceFooterNote, 115);
    doc.text(fLines, leftX, noteCursorY);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`For ${invoice.shop.shopName}`, rightX, footerY, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('Authorized Signatory', rightX, footerY + 12, { align: 'right' });

  const filePrefix = isReceipt ? 'Service-Receipt' : 'Invoice';
  const safeNum = invoice.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `${filePrefix}-${safeNum}.pdf`;
  return {
    blob: doc.output('blob'),
    filename,
  };
}

export async function downloadInvoicePdf(
  invoice: FullInvoiceRecord,
  forcedDocType?: 'receipt' | 'bill'
): Promise<void> {
  const { blob, filename } = await generateInvoicePdfBlob(invoice, forcedDocType);
  downloadBlob(blob, filename);
}

function escapeCsvCell(val: string | number): string {
  const str = String(val ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportReportCsvLocal(report: ReportPreviewResponse): void {
  const lines = [
    report.columns.map(escapeCsvCell).join(','),
    ...report.rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  downloadBlob(blob, `${report.reportType}-${report.startDate}-to-${report.endDate}.csv`);
}

export function exportReportPdfLocal(
  report: ReportPreviewResponse,
  shopName: string,
  shopAddress: string
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const leftX = 14;
  const rightX = doc.internal.pageSize.getWidth() - 14;
  let y = 16;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(shopName, leftX, y);
  y += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(shopAddress, leftX, y);
  y += 7;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(180, 83, 9);
  doc.text(report.title, leftX, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  const dateLabel =
    report.reportType === 'inventory' || report.reportType === 'low-stock'
      ? `As of ${new Date().toISOString().slice(0, 10)}`
      : `Period: ${report.startDate} to ${report.endDate}`;
  doc.text(dateLabel, rightX, y, { align: 'right' });
  y += 6;

  if (report.summary.length > 0) {
    const sumText = report.summary.map((s) => `${s.label}: ${s.value}`).join('   |   ');
    const lines = doc.splitTextToSize(sumText, rightX - leftX);
    doc.setFontSize(8.5);
    doc.text(lines, leftX, y);
    y += lines.length * 4 + 3;
  }

  autoTable(doc, {
    startY: y,
    margin: { left: leftX, right: 14 },
    head: [report.columns],
    body: report.rows.map((r) => r.map((c) => String(c ?? ''))),
    styles: { fontSize: 8, cellPadding: 2.2, textColor: [15, 23, 42] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  if (report.note) {
    const lastY =
      (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y + 30;
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    const noteLines = doc.splitTextToSize(report.note, rightX - leftX);
    doc.text(noteLines, leftX, Math.min(280, lastY + 6));
  }

  doc.save(`${report.reportType}-${report.startDate}-to-${report.endDate}.pdf`);
}

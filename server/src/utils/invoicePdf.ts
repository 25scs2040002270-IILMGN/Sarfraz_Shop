import PDFDocument from 'pdfkit';

export interface PdfInvoiceData {
  invoiceNumber: string;
  recordType: 'receipt' | 'bill';
  receiptIssuedAt: string | null;
  invoiceDate: string;
  deliveryDate: string | null;
  isGstInvoice: boolean;
  gstRateApplied: number;
  subtotal: number;
  discountAmount: number;
  gstAmount: number;
  totalAmount: number;
  amountPaid: number;
  paymentStatus: 'unpaid' | 'partial' | 'paid';
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  vehicleNumber: string;
  vehicleType: string;
  notes: string;
  shop: {
    shopName: string;
    shopAddress: string;
    phone: string;
    alternatePhone: string;
    email: string;
    logoDataUrl: string | null;
    isGstRegistered: boolean;
    gstin: string;
    invoiceTitle: string;
    invoiceTerms: string;
    invoiceFooterNote: string;
  };
  items: Array<{
    itemType: 'product' | 'service';
    serviceCategory: string;
    description: string;
    categoryName: string | null;
    brandName: string | null;
    tyreTypeName: string | null;
    sizeName: string | null;
    tyreNumber: string;
    vehicleDetails: string;
    jobNotes: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }>;
  payments: Array<{
    paymentDate: string;
    amount: number;
    paymentMethod: string;
    referenceNo: string;
  }>;
}

function fmtRs(amount: number): string {
  const value = Number.isFinite(amount) ? amount : 0;
  return `Rs. ${new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)}`;
}

function fmtQty(qty: number): string {
  return Number.isInteger(qty) ? String(qty) : qty.toFixed(2);
}

export function buildInvoicePdfBuffer(data: PdfInvoiceData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const isReceipt = data.recordType === 'receipt';
    const doc = new PDFDocument({
      size: 'A4',
      margin: 40,
      info: {
        Title: `${isReceipt ? 'Service Receipt' : 'Invoice'} ${data.invoiceNumber} - ${data.shop.shopName}`,
        Author: data.shop.shopName,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageWidth = doc.page.width - 80; // 515pt on A4
    const leftX = 40;
    const rightX = leftX + pageWidth;
    let y = 40;

    // Header: Logo + Shop Info + Document Title
    let textStartX = leftX;
    if (data.shop.logoDataUrl) {
      const match = data.shop.logoDataUrl.match(/^data:image\/(png|jpeg|jpg);base64,(.+)$/i);
      if (match) {
        try {
          const imgBuffer = Buffer.from(match[2], 'base64');
          doc.image(imgBuffer, leftX, y, { fit: [92, 54], valign: 'center' });
          textStartX = leftX + 102;
        } catch {
          // Skip unreadable image format gracefully
        }
      }
    }

    doc.font('Helvetica-Bold').fontSize(15).fillColor('#0f172a');
    doc.text(data.shop.shopName, textStartX, y, { width: data.shop.logoDataUrl ? 250 : 290 });
    let shopInfoY = doc.y + 2;

    doc.font('Helvetica').fontSize(9).fillColor('#475569');
    doc.text(data.shop.shopAddress, textStartX, shopInfoY, { width: 290 });
    shopInfoY = doc.y + 2;

    const contactParts = [
      data.shop.phone ? `Ph: ${data.shop.phone}` : '',
      data.shop.alternatePhone ? `Alt: ${data.shop.alternatePhone}` : '',
      data.shop.email ? data.shop.email : '',
    ].filter(Boolean);
    if (contactParts.length > 0) {
      doc.text(contactParts.join(' | '), textStartX, shopInfoY, { width: 290 });
      shopInfoY = doc.y + 2;
    }

    if (data.isGstInvoice && data.shop.isGstRegistered && data.shop.gstin) {
      doc.font('Helvetica-Bold').fontSize(9).fillColor('#0f172a');
      doc.text(`GSTIN: ${data.shop.gstin}`, textStartX, shopInfoY, { width: 290 });
      shopInfoY = doc.y + 2;
    }

    // Right-hand Document Header Box
    const docTitle = isReceipt
      ? 'SERVICE RECEIPT / JOB SLIP'
      : data.isGstInvoice
        ? 'TAX INVOICE'
        : data.shop.invoiceTitle.toUpperCase().includes('TAX INVOICE')
          ? 'CASH MEMO / BILL'
          : data.shop.invoiceTitle.toUpperCase();

    doc.font('Helvetica-Bold').fontSize(isReceipt ? 12 : 13).fillColor('#b45309');
    doc.text(docTitle, rightX - 205, y, { width: 205, align: 'right' });

    doc.font('Helvetica-Bold').fontSize(10).fillColor('#0f172a');
    doc.text(
      isReceipt ? `Receipt ID: ${data.invoiceNumber}` : `Bill No: ${data.invoiceNumber}`,
      rightX - 205,
      y + 18,
      {
        width: 205,
        align: 'right',
      }
    );
    let metaY = y + 32;
    doc.font('Helvetica').fontSize(9).fillColor('#334155');
    if (!isReceipt && data.receiptIssuedAt) {
      doc.text(`Service Receipt ID: ${data.invoiceNumber}`, rightX - 205, metaY, {
        width: 205,
        align: 'right',
      });
      metaY += 12;
    }
    doc.text(
      `${isReceipt ? 'Drop-Off Date' : 'Date'}: ${data.invoiceDate}`,
      rightX - 205,
      metaY,
      { width: 205, align: 'right' }
    );
    metaY += 12;
    if (data.deliveryDate) {
      doc.font('Helvetica-Bold').fillColor('#b45309');
      doc.text(`Delivery Date: ${data.deliveryDate}`, rightX - 205, metaY, {
        width: 205,
        align: 'right',
      });
      doc.font('Helvetica').fillColor('#334155');
      metaY += 12;
    }
    doc.text(`Status: ${data.paymentStatus.toUpperCase()}`, rightX - 205, metaY, {
      width: 205,
      align: 'right',
    });

    y = Math.max(shopInfoY, metaY + 18) + 8;

    doc.moveTo(leftX, y).lineTo(rightX, y).lineWidth(1).strokeColor('#cbd5e1').stroke();
    y += 12;

    if (!isReceipt) {
      // Customer & Vehicle Box (Final Bill only; omitted on Service Receipt to keep it short)
      doc.roundedRect(leftX, y, pageWidth, 62, 4).fillAndStroke('#f8fafc', '#e2e8f0');

      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#64748b');
      doc.text('BILL TO (CUSTOMER)', leftX + 10, y + 8);
      doc.text('VEHICLE DETAILS', leftX + 290, y + 8);

      doc.font('Helvetica-Bold').fontSize(10).fillColor('#0f172a');
      doc.text(data.customerName || 'Walk-in Customer', leftX + 10, y + 20, { width: 265 });
      doc.font('Helvetica').fontSize(9).fillColor('#334155');
      if (data.customerPhone) {
        doc.text(`Mobile: ${data.customerPhone}`, leftX + 10, y + 34, { width: 265 });
      }
      if (data.customerAddress) {
        doc.text(data.customerAddress, leftX + 10, y + 46, { width: 265, ellipsis: true });
      }

      doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0f172a');
      doc.text(data.vehicleNumber || 'N/A', leftX + 290, y + 20, { width: 215 });
      doc.font('Helvetica').fontSize(9).fillColor('#334155');
      doc.text(`Type: ${data.vehicleType || '—'}`, leftX + 290, y + 34, { width: 215 });
      if (!data.isGstInvoice) {
        doc.fontSize(8).fillColor('#64748b');
        doc.text('Non-GST Bill (Unregistered Dealer)', leftX + 290, y + 47, { width: 215 });
      }

      y += 74;
    }

    // Items Table Header
    const colX = {
      num: leftX,
      desc: leftX + 26,
      qty: leftX + 320,
      rate: leftX + 375,
      amt: leftX + 445,
    };

    doc.rect(leftX, y, pageWidth, 22).fill('#0f172a');
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#ffffff');
    doc.text('#', colX.num + 6, y + 7, { width: 20 });
    doc.text(
      isReceipt
        ? 'Job Description, Work on Vehicle & Tyre Details'
        : 'Work / Product & Tyre Details',
      colX.desc,
      y + 7,
      { width: 285 }
    );
    doc.text('Qty', colX.qty, y + 7, { width: 45, align: 'right' });
    doc.text('Rate', colX.rate, y + 7, { width: 65, align: 'right' });
    doc.text('Amount', colX.amt, y + 7, { width: 64, align: 'right' });
    y += 24;

    // Items Rows
    data.items.forEach((item, index) => {
      const metaParts = [
        item.categoryName ? `Cat: ${item.categoryName}` : '',
        item.brandName ? `Brand: ${item.brandName}` : '',
        item.tyreTypeName ? `Type: ${item.tyreTypeName}` : '',
        item.sizeName ? `Size: ${item.sizeName}` : '',
        item.tyreNumber ? `Tyre#: ${item.tyreNumber}` : '',
        item.vehicleDetails ? `Vehicle: ${item.vehicleDetails}` : '',
      ].filter(Boolean);

      const subLine = [metaParts.join(' | '), item.jobNotes].filter(Boolean).join(' — ');
      const rowHeight = subLine ? 34 : 22;

      if (y + rowHeight > doc.page.height - 150) {
        doc.addPage();
        y = 40;
      }

      if (index % 2 === 1) {
        doc.rect(leftX, y, pageWidth, rowHeight).fill('#f8fafc');
      }

      doc.font('Helvetica').fontSize(9).fillColor('#0f172a');
      doc.text(String(index + 1), colX.num + 6, y + 5, { width: 20 });
      doc.font('Helvetica-Bold').fontSize(9).text(item.description, colX.desc, y + 5, {
        width: 288,
        ellipsis: true,
      });

      if (subLine) {
        doc.font('Helvetica').fontSize(7.5).fillColor('#475569');
        doc.text(subLine, colX.desc, y + 17, { width: 288, ellipsis: true });
      }

      doc.font('Helvetica').fontSize(9).fillColor('#0f172a');
      doc.text(fmtQty(item.quantity), colX.qty, y + 5, { width: 45, align: 'right' });
      doc.text(fmtRs(item.unitPrice), colX.rate, y + 5, { width: 65, align: 'right' });
      doc.font('Helvetica-Bold').text(fmtRs(item.lineTotal), colX.amt, y + 5, {
        width: 64,
        align: 'right',
      });

      y += rowHeight;
      doc.moveTo(leftX, y).lineTo(rightX, y).lineWidth(0.5).strokeColor('#e2e8f0').stroke();
    });

    y += 12;

    // Totals & Payment Summary
    const summaryLeft = leftX + 295;
    const summaryWidth = pageWidth - 295;

    const addSummaryRow = (label: string, value: string, bold = false, color = '#0f172a') => {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9.5).fillColor(color);
      doc.text(label, summaryLeft, y, { width: 115 });
      doc.text(value, summaryLeft + 115, y, { width: summaryWidth - 115, align: 'right' });
      y += 16;
    };

    const startSummaryY = y;

    // Left column: Notes & Payments
    let leftNotesY = startSummaryY;
    if (data.notes) {
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#475569');
      doc.text('Notes:', leftX, leftNotesY);
      leftNotesY += 12;
      doc.font('Helvetica').fontSize(8.5).fillColor('#334155');
      doc.text(data.notes, leftX, leftNotesY, { width: 270 });
      leftNotesY = doc.y + 8;
    }

    if (data.payments.length > 0) {
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#475569');
      doc.text('Payment History:', leftX, leftNotesY);
      leftNotesY += 12;
      data.payments.forEach((pmt) => {
        doc.font('Helvetica').fontSize(8).fillColor('#334155');
        doc.text(
          `${pmt.paymentDate} · ${pmt.paymentMethod.toUpperCase()} · ${fmtRs(pmt.amount)}${pmt.referenceNo ? ` (${pmt.referenceNo})` : ''}`,
          leftX,
          leftNotesY,
          { width: 275 }
        );
        leftNotesY += 11;
      });
    }

    addSummaryRow('Subtotal:', fmtRs(data.subtotal));
    if (data.discountAmount > 0) {
      addSummaryRow('Discount:', `- ${fmtRs(data.discountAmount)}`, false, '#b45309');
    }
    if (data.isGstInvoice) {
      addSummaryRow(`GST (${data.gstRateApplied}%):`, fmtRs(data.gstAmount));
    }

    doc.moveTo(summaryLeft, y).lineTo(rightX, y).lineWidth(0.75).strokeColor('#cbd5e1').stroke();
    y += 6;
    addSummaryRow(
      isReceipt ? 'Estimated / Total:' : 'Final Amount:',
      fmtRs(data.totalAmount),
      true,
      '#0f172a'
    );
    addSummaryRow(
      isReceipt ? 'Advance Paid:' : 'Amount Paid:',
      fmtRs(data.amountPaid),
      false,
      '#047857'
    );
    const balance = Math.max(0, Number((data.totalAmount - data.amountPaid).toFixed(2)));
    addSummaryRow(
      isReceipt ? 'Balance on Delivery:' : 'Balance Due:',
      fmtRs(balance),
      true,
      balance > 0 ? '#be123c' : '#0f172a'
    );

    y = Math.max(y, leftNotesY) + 24;

    // Terms & Signature Footer
    if (y > doc.page.height - 95) {
      doc.addPage();
      y = 40;
    }

    doc.moveTo(leftX, y).lineTo(rightX, y).lineWidth(0.5).strokeColor('#cbd5e1').stroke();
    y += 10;

    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#334155');
    doc.text(isReceipt ? 'Customer Instructions:' : 'Terms & Notes:', leftX, y, { width: 320 });
    doc.font('Helvetica').fontSize(8).fillColor('#64748b');
    if (isReceipt) {
      doc.text(
        `Please present this Service Receipt (ID: ${data.invoiceNumber}) on the Delivery Date to collect your vehicle/tyre and receive your Final Bill with the same ID.`,
        leftX,
        y + 12,
        { width: 320 }
      );
      if (data.shop.invoiceTerms) {
        doc.text(data.shop.invoiceTerms, leftX, doc.y + 4, { width: 320 });
      }
    } else {
      doc.text(data.shop.invoiceTerms || '', leftX, y + 12, { width: 320 });
      if (data.shop.invoiceFooterNote) {
        doc.text(data.shop.invoiceFooterNote, leftX, doc.y + 4, { width: 320 });
      }
    }

    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0f172a');
    doc.text(`For ${data.shop.shopName}`, rightX - 180, y + 24, {
      width: 180,
      align: 'right',
    });
    doc.font('Helvetica').fontSize(8).fillColor('#64748b');
    doc.text('Authorized Signatory', rightX - 180, y + 36, {
      width: 180,
      align: 'right',
    });

    doc.end();
  });
}

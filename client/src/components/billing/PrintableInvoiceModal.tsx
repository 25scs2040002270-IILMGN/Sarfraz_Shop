import { useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  History,
  IndianRupee,
  Printer,
  Share2,
  X,
} from 'lucide-react';
import { apiRequest, ApiError } from '../../lib/api';
import { formatDisplayDate, formatINR, formatNumber } from '../../lib/format';
import { downloadInvoicePdf, generateInvoicePdfBlob } from '../../local/pdfGenerator';
import type { FullInvoiceRecord } from '../../types';

interface PrintableInvoiceModalProps {
  invoice: FullInvoiceRecord;
  onClose: () => void;
  onInvoiceUpdated: (updated: FullInvoiceRecord) => void;
  onEditRequested?: (invoice: FullInvoiceRecord) => void;
}

export function PrintableInvoiceModal({
  invoice,
  onClose,
  onInvoiceUpdated,
  onEditRequested,
}: PrintableInvoiceModalProps) {
  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [showConvertForm, setShowConvertForm] = useState(false);
  const [showAuditLog, setShowAuditLog] = useState(false);
  const [payAmount, setPayAmount] = useState(String(invoice.balanceDue || ''));
  const [payMethod, setPayMethod] = useState<
    'cash' | 'upi' | 'card' | 'bank_transfer' | 'other'
  >('cash');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [convertPayAmount, setConvertPayAmount] = useState(String(invoice.balanceDue || 0));
  const [convertPayMethod, setConvertPayMethod] = useState<
    'cash' | 'upi' | 'card' | 'bank_transfer' | 'other'
  >('cash');
  const [convertPayRef, setConvertPayRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isReceipt = invoice.recordType === 'receipt';

  function buildTextSummary(): string {
    return [
      `*${invoice.shop.shopName}*`,
      invoice.shop.shopAddress,
      '',
      isReceipt
        ? `Service Receipt ID: *${invoice.invoiceNumber}*`
        : `Bill No: *${invoice.invoiceNumber}*`,
      isReceipt ? `Drop-Off Date: ${invoice.invoiceDate}` : `Date: ${invoice.invoiceDate}`,
      invoice.deliveryDate ? `Delivery Date: *${invoice.deliveryDate}*` : '',
      !isReceipt ? `Customer: ${invoice.customerName}` : '',
      !isReceipt && invoice.vehicleNumber ? `Vehicle: ${invoice.vehicleNumber}` : '',
      `${isReceipt ? 'Estimated Amount' : 'Total Amount'}: *${formatINR(invoice.totalAmount)}*`,
      `${isReceipt ? 'Advance Paid' : 'Paid'}: ${formatINR(invoice.amountPaid)}`,
      invoice.balanceDue > 0
        ? `${isReceipt ? 'Balance on Delivery' : 'Balance Due'}: *${formatINR(invoice.balanceDue)}*`
        : 'Status: PAID',
      '',
      isReceipt
        ? `Please show this receipt (${invoice.invoiceNumber}) on delivery date to collect your vehicle/tyre & final bill.`
        : 'Thank you for your business!',
    ]
      .filter(Boolean)
      .join('\n');
  }

  async function handleDownloadPdf() {
    await downloadInvoicePdf(invoice);
  }

  function handlePrint() {
    window.print();
  }

  async function handleShareWhatsApp() {
    const text = buildTextSummary();

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        const { blob, filename } = await generateInvoicePdfBlob(invoice);
        const file = new File([blob], filename, { type: 'application/pdf' });
        const navWithCanShare = navigator as Navigator & {
          canShare?: (data: ShareData) => boolean;
        };
        if (!navWithCanShare.canShare || navWithCanShare.canShare({ files: [file] })) {
          await navigator.share({
            title: `${isReceipt ? 'Service Receipt' : 'Invoice'} ${invoice.invoiceNumber}`,
            text,
            files: [file],
          });
          return;
        }
      } catch {
        // Fall back to WhatsApp text URL if native file share is cancelled or unsupported
      }
    }

    const cleanPhone = invoice.customerPhone.replace(/\D/g, '');
    const waPhone =
      cleanPhone.length === 10
        ? `91${cleanPhone}`
        : cleanPhone.length >= 11
          ? cleanPhone
          : '';

    const waUrl = waPhone
      ? `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;

    window.open(waUrl, '_blank', 'noopener,noreferrer');
  }

  async function handleCopySummary() {
    const summary = buildTextSummary();
    try {
      await navigator.clipboard.writeText(summary);
      setNotice('Summary copied to clipboard.');
    } catch {
      setNotice('Could not access clipboard on this browser.');
    }
  }

  async function handleRecordPayment(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ message: string; invoice: FullInvoiceRecord }>(
        `/invoices/${invoice.id}/payments`,
        {
          method: 'POST',
          body: JSON.stringify({
            amount: Number(payAmount),
            paymentMethod: payMethod,
            referenceNo: payRef,
            notes: payNotes,
          }),
        }
      );
      onInvoiceUpdated(res.invoice);
      setShowPaymentForm(false);
      setPayRef('');
      setPayNotes('');
      setPayAmount(String(res.invoice.balanceDue || ''));
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to record payment.');
    } finally {
      setBusy(false);
    }
  }

  async function handleConvertToBill(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ message: string; invoice: FullInvoiceRecord }>(
        `/invoices/${invoice.id}/convert-to-bill`,
        {
          method: 'POST',
          body: JSON.stringify({
            amountPaidNow: Number(convertPayAmount || 0),
            paymentMethod: convertPayMethod,
            referenceNo: convertPayRef.trim(),
          }),
        }
      );
      onInvoiceUpdated(res.invoice);
      setShowConvertForm(false);
      setConvertPayRef('');
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to convert receipt to bill.');
    } finally {
      setBusy(false);
    }
  }

  const headerLabel = isReceipt
    ? 'SERVICE RECEIPT / JOB SLIP'
    : invoice.isGstInvoice
      ? 'TAX INVOICE'
      : invoice.shop.invoiceTitle.toUpperCase().includes('TAX INVOICE')
        ? 'CASH MEMO / BILL'
        : invoice.shop.invoiceTitle;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 p-2 sm:p-6">
      <div className="mx-auto max-w-4xl">
        {/* Action Toolbar (hidden when printing) */}
        <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3 sm:p-4 shadow-lg border border-slate-200">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-3.5 w-3.5" />
              Print A4
            </button>
            <button
              type="button"
              onClick={() => void handleShareWhatsApp()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Share2 className="h-3.5 w-3.5" />
              WhatsApp Share
            </button>
            <button
              type="button"
              onClick={() => void handleCopySummary()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              title="Copy formatted bill/receipt text"
            >
              <Copy className="h-3.5 w-3.5" />
              Copy Text
            </button>
            {isReceipt && (
              <button
                type="button"
                onClick={() => {
                  setConvertPayAmount(String(invoice.balanceDue || 0));
                  setShowConvertForm((v) => !v);
                  setShowPaymentForm(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Convert to Final Bill
              </button>
            )}
            {invoice.balanceDue > 0 && !isReceipt && (
              <button
                type="button"
                onClick={() => {
                  setPayAmount(String(invoice.balanceDue));
                  setShowPaymentForm((v) => !v);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
              >
                <IndianRupee className="h-3.5 w-3.5" />
                Record Payment
              </button>
            )}
            {onEditRequested && (
              <button
                type="button"
                onClick={() => onEditRequested(invoice)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {isReceipt ? 'Edit Receipt' : 'Edit Bill'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowAuditLog((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
            >
              <History className="h-3.5 w-3.5" />
              Audit ({invoice.auditLogs.length})
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close invoice preview"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {notice && (
          <div className="no-print mb-3 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {error && (
          <div className="no-print mb-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
            {error}
          </div>
        )}

        {/* Convert Receipt to Final Bill Drawer */}
        {showConvertForm && isReceipt && (
          <form
            onSubmit={handleConvertToBill}
            className="no-print mb-4 rounded-xl border border-blue-200 bg-blue-50/70 p-4 shadow-sm space-y-3"
          >
            <div>
              <h4 className="text-sm font-bold text-blue-950">
                Convert Service Receipt #{invoice.invoiceNumber} to Final Bill
              </h4>
              <p className="text-xs text-blue-800">
                The Final Bill will keep the exact same Unique ID ({invoice.invoiceNumber}). Collect any remaining delivery balance below or enter 0.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Delivery Payment (Max ₹{invoice.balanceDue})
                </label>
                <input
                  type="number"
                  min={0}
                  max={invoice.balanceDue}
                  step="0.01"
                  value={convertPayAmount}
                  onChange={(e) => setConvertPayAmount(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Payment Method
                </label>
                <select
                  value={convertPayMethod}
                  onChange={(e) =>
                    setConvertPayMethod(
                      e.target.value as 'cash' | 'upi' | 'card' | 'bank_transfer' | 'other'
                    )
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="card">Card</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Reference (Optional)
                </label>
                <input
                  type="text"
                  value={convertPayRef}
                  onChange={(e) => setConvertPayRef(e.target.value)}
                  placeholder="UPI / Ref"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                {busy ? 'Converting...' : 'Confirm & Issue Final Bill'}
              </button>
            </div>
          </form>
        )}

        {/* Record Payment Drawer */}
        {showPaymentForm && (
          <form
            onSubmit={handleRecordPayment}
            className="no-print mb-4 rounded-xl border border-amber-200 bg-white p-4 shadow-sm grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
          >
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Amount (Max ₹{invoice.balanceDue})
              </label>
              <input
                type="number"
                min={0.01}
                max={invoice.balanceDue}
                step="0.01"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Payment Method
              </label>
              <select
                value={payMethod}
                onChange={(e) =>
                  setPayMethod(
                    e.target.value as 'cash' | 'upi' | 'card' | 'bank_transfer' | 'other'
                  )
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Reference / Note
              </label>
              <input
                type="text"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="UPI ID / Ref (optional)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busy}
                className="flex-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                {busy ? 'Saving...' : 'Save Payment'}
              </button>
            </div>
          </form>
        )}

        {/* Audit Log Drawer */}
        {showAuditLog && (
          <div className="no-print mb-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-600 mb-2">
              Invoice Audit Trail
            </h4>
            <div className="divide-y divide-slate-100 text-xs">
              {invoice.auditLogs.map((log) => (
                <div key={log.id} className="py-2 flex items-start justify-between gap-4">
                  <div>
                    <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 font-semibold uppercase text-[10px] text-slate-700 mr-2">
                      {log.action.replace('_', ' ')}
                    </span>
                    <span className="text-slate-800">{log.summary}</span>
                  </div>
                  <span className="text-slate-400 shrink-0">
                    {new Date(log.createdAt).toLocaleString('en-IN')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Printable A4 Sheet */}
        <div className="print-only-sheet rounded-xl border border-slate-200 bg-white p-6 sm:p-10 shadow-lg text-slate-900">
          {/* Top Shop Header */}
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-slate-200 pb-5">
            <div className="flex items-start gap-3.5">
              {invoice.shop.logoDataUrl && (
                <img
                  src={invoice.shop.logoDataUrl}
                  alt={invoice.shop.shopName}
                  className="h-16 w-auto max-w-[160px] rounded-lg object-contain bg-white p-0.5 border border-slate-200 shrink-0"
                />
              )}
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  {invoice.shop.shopName}
                </h2>
                <p className="text-xs text-slate-600 mt-0.5 max-w-md">
                  {invoice.shop.shopAddress}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {[
                    invoice.shop.phone ? `Ph: ${invoice.shop.phone}` : '',
                    invoice.shop.alternatePhone ? `Alt: ${invoice.shop.alternatePhone}` : '',
                    invoice.shop.email,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {invoice.isGstInvoice && invoice.shop.gstin && (
                  <p className="text-xs font-semibold text-slate-800 mt-1">
                    GSTIN: {invoice.shop.gstin}
                  </p>
                )}
              </div>
            </div>

            <div className="sm:text-right">
              <p className="text-sm font-bold uppercase tracking-wider text-amber-700">
                {headerLabel}
              </p>
              <p className="text-base font-bold text-slate-900 mt-1">
                {isReceipt ? 'Receipt ID: ' : 'Bill No: '}#{invoice.invoiceNumber}
              </p>
              {!isReceipt && invoice.receiptIssuedAt && (
                <p className="text-[11px] font-medium text-blue-700">
                  Service Receipt ID: #{invoice.invoiceNumber}
                </p>
              )}
              <p className="text-xs text-slate-600 mt-0.5">
                {isReceipt ? 'Drop-Off Date' : 'Bill Date'}: {formatDisplayDate(invoice.invoiceDate)}
              </p>
              {invoice.deliveryDate && (
                <p className="text-xs font-semibold text-amber-800">
                  Delivery Date: {formatDisplayDate(invoice.deliveryDate)}
                </p>
              )}
              <span
                className={`mt-1.5 inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                  invoice.paymentStatus === 'paid'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : invoice.paymentStatus === 'partial'
                      ? 'bg-amber-50 text-amber-700 border border-amber-200'
                      : 'bg-rose-50 text-rose-700 border border-rose-200'
                }`}
              >
                {invoice.paymentStatus}
              </span>
            </div>
          </div>

          {/* Customer & Vehicle Details (shown only on Final Bill so Service Receipt stays short) */}
          {!isReceipt && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 my-5 rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-xs">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Customer Details
                </p>
                <p className="text-sm font-semibold text-slate-900 mt-1">
                  {invoice.customerName}
                </p>
                {invoice.customerPhone && (
                  <p className="text-slate-600 mt-0.5">Mobile: {invoice.customerPhone}</p>
                )}
                {invoice.customerAddress && (
                  <p className="text-slate-600 mt-0.5">{invoice.customerAddress}</p>
                )}
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Vehicle &amp; Tax Info
                </p>
                <p className="text-sm font-semibold text-slate-900 mt-1">
                  {invoice.vehicleNumber || 'No Vehicle Reg. Provided'}
                </p>
                <p className="text-slate-600 mt-0.5">
                  Vehicle Type: {invoice.vehicleType || '—'}
                </p>
                {!invoice.isGstInvoice && (
                  <p className="text-slate-500 mt-0.5">
                    Non-GST Bill (Unregistered — No GST charged)
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Line Items Table */}
          <div className={`${isReceipt ? 'mt-5 ' : ''}overflow-x-auto`}>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-900 text-white">
                  <th className="py-2.5 px-3 rounded-tl-md w-8">#</th>
                  <th className="py-2.5 px-3">Work / Product &amp; Tyre Details</th>
                  <th className="py-2.5 px-3 text-right w-16">Qty</th>
                  <th className="py-2.5 px-3 text-right w-24">Rate</th>
                  <th className="py-2.5 px-3 text-right rounded-tr-md w-28">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 border-b border-slate-200">
                {invoice.items.map((item, idx) => {
                  const meta = [
                    item.categoryName ? `Category: ${item.categoryName}` : '',
                    item.brandName ? `Brand: ${item.brandName}` : '',
                    item.tyreTypeName ? `Type: ${item.tyreTypeName}` : '',
                    item.sizeName ? `Size: ${item.sizeName}` : '',
                    item.tyreNumber ? `Tyre No: ${item.tyreNumber}` : '',
                    item.vehicleDetails ? `Vehicle: ${item.vehicleDetails}` : '',
                  ].filter(Boolean);

                  return (
                    <tr key={item.id ?? idx}>
                      <td className="py-2.5 px-3 text-slate-500 align-top">{idx + 1}</td>
                      <td className="py-2.5 px-3 align-top">
                        <p className="font-semibold text-slate-900">{item.description}</p>
                        {meta.length > 0 && (
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {meta.join(' · ')}
                          </p>
                        )}
                        {item.jobNotes && (
                          <p className="text-[11px] text-slate-600 italic mt-0.5">
                            {item.jobNotes}
                          </p>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right align-top">
                        {formatNumber(item.quantity)}
                      </td>
                      <td className="py-2.5 px-3 text-right align-top">
                        {formatINR(item.unitPrice)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold align-top">
                        {formatINR(item.lineTotal)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Totals & Payment History */}
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="space-y-3 text-xs">
              {invoice.notes && (
                <div>
                  <p className="font-semibold text-slate-700">Bill Notes:</p>
                  <p className="text-slate-600 mt-0.5">{invoice.notes}</p>
                </div>
              )}

              {invoice.payments.length > 0 && (
                <div>
                  <p className="font-semibold text-slate-700 mb-1">Payment Records:</p>
                  <div className="space-y-1">
                    {invoice.payments.map((pmt) => (
                      <div
                        key={pmt.id}
                        className="flex items-center justify-between rounded bg-slate-50 px-2.5 py-1.5 border border-slate-100"
                      >
                        <span>
                          {formatDisplayDate(pmt.paymentDate)} ·{' '}
                          <strong className="uppercase">{pmt.paymentMethod}</strong>
                          {pmt.referenceNo ? ` (${pmt.referenceNo})` : ''}
                        </span>
                        <span className="font-semibold text-emerald-700">
                          {formatINR(pmt.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2 text-xs sm:pl-8">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-medium text-slate-900">
                  {formatINR(invoice.subtotal)}
                </span>
              </div>
              {invoice.discountAmount > 0 && (
                <div className="flex justify-between text-amber-700">
                  <span>Discount</span>
                  <span>- {formatINR(invoice.discountAmount)}</span>
                </div>
              )}
              {invoice.isGstInvoice && (
                <div className="flex justify-between text-slate-600">
                  <span>GST ({invoice.gstRateApplied}%)</span>
                  <span>{formatINR(invoice.gstAmount)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-900">
                <span>{isReceipt ? 'Estimated / Total' : 'Final Amount'}</span>
                <span>{formatINR(invoice.totalAmount)}</span>
              </div>
              <div className="flex justify-between text-emerald-700 font-medium">
                <span>{isReceipt ? 'Advance Paid' : 'Amount Paid'}</span>
                <span>{formatINR(invoice.amountPaid)}</span>
              </div>
              <div className="flex justify-between font-bold text-slate-900">
                <span>{isReceipt ? 'Balance on Delivery' : 'Balance Due'}</span>
                <span className={invoice.balanceDue > 0 ? 'text-rose-700' : ''}>
                  {formatINR(invoice.balanceDue)}
                </span>
              </div>
            </div>
          </div>

          {/* Terms & Footer */}
          <div className="mt-8 border-t border-slate-200 pt-4 flex flex-col sm:flex-row sm:items-end justify-between gap-4 text-[11px] text-slate-500">
            <div className="max-w-md space-y-1">
              {isReceipt && (
                <p className="font-semibold text-amber-800">
                  Please present this Service Receipt (#{invoice.invoiceNumber}) on the Delivery Date to collect your vehicle/tyre and receive your Final Bill with the same Unique ID.
                </p>
              )}
              {invoice.shop.invoiceTerms && <p>{invoice.shop.invoiceTerms}</p>}
              {invoice.shop.invoiceFooterNote && <p>{invoice.shop.invoiceFooterNote}</p>}
            </div>
            <div className="sm:text-right">
              <p className="font-semibold text-slate-800">For {invoice.shop.shopName}</p>
              <p className="mt-4 text-slate-400">Authorized Signatory</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FilePlus2,
  Plus,
  Receipt,
  Search,
  Trash2,
} from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api';
import { formatDisplayDate, formatINR } from '../lib/format';
import { downloadInvoicePdf } from '../local/pdfGenerator';
import { CustomDropdownSelect } from '../components/common/CustomDropdownSelect';
import { EmptyState } from '../components/common/EmptyState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { PrintableInvoiceModal } from '../components/billing/PrintableInvoiceModal';
import type {
  DropdownCatalog,
  DropdownOption,
  FullInvoiceRecord,
  InventoryItemRecord,
  InvoiceSummaryRecord,
  JobServiceOption,
  ShopSettings,
} from '../types';

interface DraftLineItem {
  key: string;
  itemType: 'product' | 'service';
  productId: number | null;
  jobServiceTypeId: number | null;
  serviceCategory: 'tyre_sale' | 'tyre_repair' | 'tyre_resole' | 'other_service';
  description: string;
  categoryId: number | null;
  brandId: number | null;
  tyreTypeId: number | null;
  sizeId: number | null;
  tyreNumber: string;
  vehicleDetails: string;
  deliveryDate: string;
  jobNotes: string;
  quantity: string;
  unitPrice: string;
}

function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function createEmptyLine(vehicleDetails = '', deliveryDate = ''): DraftLineItem {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    itemType: 'service',
    productId: null,
    jobServiceTypeId: null,
    serviceCategory: 'tyre_repair',
    description: '',
    categoryId: null,
    brandId: null,
    tyreTypeId: null,
    sizeId: null,
    tyreNumber: '',
    vehicleDetails,
    deliveryDate,
    jobNotes: '',
    quantity: '1',
    unitPrice: '0',
  };
}

export function BillingPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const [shopSettings, setShopSettings] = useState<ShopSettings | null>(null);
  const [dropdowns, setDropdowns] = useState<DropdownCatalog | null>(null);
  const [products, setProducts] = useState<InventoryItemRecord[]>([]);
  const [invoices, setInvoices] = useState<InvoiceSummaryRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // Create / Edit mode
  const [recordType, setRecordType] = useState<'receipt' | 'bill'>('bill');
  const [editingInvoiceId, setEditingInvoiceId] = useState<number | null>(null);
  const [editingInvoiceNumber, setEditingInvoiceNumber] = useState<string>('');
  const [editReason, setEditReason] = useState('');

  // Form fields
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [vehicleType, setVehicleType] = useState('Bike');
  const [invoiceDate, setInvoiceDate] = useState(todayIso());
  const [deliveryDate, setDeliveryDate] = useState('');
  const [discountAmount, setDiscountAmount] = useState('0');
  const [amountPaid, setAmountPaid] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<
    'cash' | 'upi' | 'card' | 'bank_transfer' | 'other'
  >('cash');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<DraftLineItem[]>([createEmptyLine()]);

  const [submitting, setSubmitting] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Search & Preview Modal
  const [searchQuery, setSearchQuery] = useState('');
  const [activeInvoiceModal, setActiveInvoiceModal] =
    useState<FullInvoiceRecord | null>(null);

  const loadBillingWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      const [settingsRes, dropdownRes, inventoryRes, invoicesRes] = await Promise.all([
        apiRequest<{ settings: ShopSettings }>('/settings'),
        apiRequest<DropdownCatalog>('/settings/dropdowns'),
        apiRequest<{ items: InventoryItemRecord[] }>('/inventory'),
        apiRequest<{ items: InvoiceSummaryRecord[] }>('/invoices'),
      ]);
      setShopSettings(settingsRes.settings);
      setDropdowns(dropdownRes);
      setProducts(inventoryRes.items);
      setInvoices(invoicesRes.items);
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load billing module.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBillingWorkspace();
  }, [loadBillingWorkspace]);

  const loadInvoiceIntoEditor = useCallback((inv: FullInvoiceRecord) => {
    setRecordType(inv.recordType);
    setEditingInvoiceId(inv.id);
    setEditingInvoiceNumber(inv.invoiceNumber);
    setEditReason('');
    setCustomerName(inv.customerName);
    setCustomerPhone(inv.customerPhone);
    setCustomerAddress(inv.customerAddress);
    setVehicleNumber(inv.vehicleNumber);
    setVehicleType(inv.vehicleType || 'Bike');
    setInvoiceDate(inv.invoiceDate);
    setDeliveryDate(inv.deliveryDate || '');
    setDiscountAmount(String(inv.discountAmount));
    setAmountPaid(String(inv.amountPaid));
    setNotes(inv.notes);
    setItems(
      inv.items.map((item, i) => ({
        key: `${inv.id}-${i}-${Date.now()}`,
        itemType: item.itemType,
        productId: item.productId,
        jobServiceTypeId: item.jobServiceTypeId,
        serviceCategory: item.serviceCategory,
        description: item.description,
        categoryId: item.categoryId,
        brandId: item.brandId,
        tyreTypeId: item.tyreTypeId,
        sizeId: item.sizeId,
        tyreNumber: item.tyreNumber,
        vehicleDetails: item.vehicleDetails,
        deliveryDate: item.deliveryDate || '',
        jobNotes: item.jobNotes,
        quantity: String(item.quantity),
        unitPrice: String(item.unitPrice),
      }))
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const editId = searchParams.get('editId');
    const viewId = searchParams.get('viewId');
    if (editId && Number(editId) > 0) {
      apiRequest<{ invoice: FullInvoiceRecord }>(`/invoices/${editId}`)
        .then((res) => loadInvoiceIntoEditor(res.invoice))
        .catch(() => {});
      setSearchParams({}, { replace: true });
    } else if (viewId && Number(viewId) > 0) {
      apiRequest<{ invoice: FullInvoiceRecord }>(`/invoices/${viewId}`)
        .then((res) => setActiveInvoiceModal(res.invoice))
        .catch(() => {});
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams, loadInvoiceIntoEditor]);

  function handleOptionCreated(
    kind: 'categories' | 'brands' | 'types' | 'sizes' | 'job-types',
    option: DropdownOption | JobServiceOption
  ) {
    setDropdowns((prev) => {
      if (!prev) return prev;
      if (kind === 'categories') {
        return { ...prev, categories: [...prev.categories, option] };
      }
      if (kind === 'brands') {
        return { ...prev, brands: [...prev.brands, option] };
      }
      if (kind === 'types') {
        return { ...prev, types: [...prev.types, option] };
      }
      if (kind === 'sizes') {
        return { ...prev, sizes: [...prev.sizes, option] };
      }
      return { ...prev, jobTypes: [...prev.jobTypes, option as JobServiceOption] };
    });
  }

  function updateItem(key: string, patch: Partial<DraftLineItem>) {
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, ...patch } : it)));
  }

  function handleSelectProduct(key: string, productIdStr: string) {
    if (!productIdStr) {
      updateItem(key, { productId: null });
      return;
    }
    const product = products.find((p) => p.productId === Number(productIdStr));
    if (!product) return;
    updateItem(key, {
      itemType: 'product',
      productId: product.productId,
      jobServiceTypeId: null,
      serviceCategory: 'tyre_sale',
      description: product.name,
      categoryId: product.categoryId,
      brandId: product.brandId,
      tyreTypeId: product.tyreTypeId,
      sizeId: product.sizeId,
      tyreNumber: product.tyreNumber,
      unitPrice: String(product.sellingPrice),
    });
  }

  function handleSelectJobType(
    key: string,
    jobId: number | null,
    created?: DropdownOption | JobServiceOption
  ) {
    if (!jobId) {
      updateItem(key, { jobServiceTypeId: null });
      return;
    }
    const found =
      (created as JobServiceOption | undefined) ||
      dropdowns?.jobTypes.find((j) => j.id === jobId);
    if (!found) {
      updateItem(key, { jobServiceTypeId: jobId });
      return;
    }
    const currentItem = items.find((i) => i.key === key);
    updateItem(key, {
      itemType: found.serviceCategory === 'tyre_sale' ? 'product' : 'service',
      jobServiceTypeId: found.id,
      serviceCategory: found.serviceCategory,
      description: found.name,
      unitPrice:
        currentItem && Number(currentItem.unitPrice) > 0
          ? currentItem.unitPrice
          : String(found.defaultPrice || 0),
    });
  }

  function resetForm() {
    setRecordType('bill');
    setEditingInvoiceId(null);
    setEditingInvoiceNumber('');
    setEditReason('');
    setCustomerName('');
    setCustomerPhone('');
    setCustomerAddress('');
    setVehicleNumber('');
    setVehicleType('Bike');
    setInvoiceDate(todayIso());
    setDeliveryDate('');
    setDiscountAmount('0');
    setAmountPaid('');
    setPaymentMethod('cash');
    setNotes('');
    setItems([createEmptyLine()]);
  }

  // Real-time bill totals (paise-safe rounding)
  const subtotalPaise = items.reduce((sum, item) => {
    const qty = Number(item.quantity || 0);
    const ratePaise = Math.round(Number(item.unitPrice || 0) * 100);
    return sum + Math.round(qty * ratePaise);
  }, 0);
  const discountPaise = Math.round(Number(discountAmount || 0) * 100);
  const netPaise = Math.max(0, subtotalPaise - discountPaise);

  const canChargeGst = Boolean(
    shopSettings?.isGstRegistered && shopSettings.gstin.trim()
  );
  const gstRate = canChargeGst ? Number(shopSettings?.defaultGstRate ?? 0) : 0;
  let gstPaise = 0;
  let totalPaise = netPaise;
  if (canChargeGst && gstRate > 0) {
    if (shopSettings?.gstPricingMode === 'inclusive') {
      gstPaise = Math.round((netPaise * gstRate) / (100 + gstRate));
      totalPaise = netPaise;
    } else {
      gstPaise = Math.round((netPaise * gstRate) / 100);
      totalPaise = netPaise + gstPaise;
    }
  }

  const subtotal = subtotalPaise / 100;
  const finalAmount = totalPaise / 100;
  const parsedPaid = amountPaid === '' ? finalAmount : Number(amountPaid || 0);
  const balanceDue = Math.max(0, Number((finalAmount - parsedPaid).toFixed(2)));

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setStatusBanner(null);

    try {
      const payloadItems = items.map((it) => ({
        itemType: it.itemType,
        productId: it.productId,
        jobServiceTypeId: it.jobServiceTypeId,
        serviceCategory: it.serviceCategory,
        description: it.description.trim(),
        categoryId: it.categoryId,
        brandId: it.brandId,
        tyreTypeId: it.tyreTypeId,
        sizeId: it.sizeId,
        tyreNumber: it.tyreNumber.trim(),
        vehicleDetails: it.vehicleDetails.trim() || vehicleNumber.trim(),
        deliveryDate: it.deliveryDate || deliveryDate || null,
        jobNotes: it.jobNotes.trim(),
        quantity: Number(it.quantity),
        unitPrice: Number(it.unitPrice),
      }));

      if (editingInvoiceId) {
        const res = await apiRequest<{ message: string; invoice: FullInvoiceRecord }>(
          `/invoices/${editingInvoiceId}`,
          {
            method: 'PUT',
            body: JSON.stringify({
              customerName: customerName.trim(),
              customerPhone: customerPhone.trim(),
              customerAddress: customerAddress.trim(),
              vehicleNumber: vehicleNumber.trim(),
              vehicleType: vehicleType.trim(),
              invoiceDate,
              deliveryDate: deliveryDate || null,
              discountAmount: Number(discountAmount || 0),
              notes: notes.trim(),
              editReason: editReason.trim(),
              items: payloadItems,
            }),
          }
        );
        setStatusBanner({ type: 'success', text: res.message });
        setActiveInvoiceModal(res.invoice);
        resetForm();
      } else {
        const res = await apiRequest<{ message: string; invoice: FullInvoiceRecord }>(
          '/invoices',
          {
            method: 'POST',
            body: JSON.stringify({
              recordType,
              customerName: customerName.trim(),
              customerPhone: customerPhone.trim(),
              customerAddress: customerAddress.trim(),
              vehicleNumber: vehicleNumber.trim(),
              vehicleType: vehicleType.trim(),
              invoiceDate,
              deliveryDate: deliveryDate || null,
              discountAmount: Number(discountAmount || 0),
              amountPaid: parsedPaid,
              paymentMethod,
              notes: notes.trim(),
              items: payloadItems,
            }),
          }
        );
        setStatusBanner({ type: 'success', text: res.message });
        setActiveInvoiceModal(res.invoice);
        resetForm();
      }

      await loadBillingWorkspace();
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to save invoice.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function openInvoicePreview(id: number) {
    try {
      const res = await apiRequest<{ invoice: FullInvoiceRecord }>(`/invoices/${id}`);
      setActiveInvoiceModal(res.invoice);
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to load invoice.',
      });
    }
  }

  const filteredInvoices = invoices.filter((inv) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      inv.invoiceNumber.toLowerCase().includes(q) ||
      inv.customerName.toLowerCase().includes(q) ||
      inv.customerPhone.toLowerCase().includes(q) ||
      inv.vehicleNumber.toLowerCase().includes(q)
    );
  });

  const pendingReceipts = filteredInvoices.filter((inv) => inv.recordType === 'receipt');
  const finalizedBills = filteredInvoices.filter((inv) => inv.recordType === 'bill');

  if (loading || !shopSettings || !dropdowns) {
    return <LoadingSpinner label="Loading Billing & Invoice system..." />;
  }

  const nextBillPreview = `${shopSettings.invoicePrefix}-${String(
    shopSettings.nextInvoiceNumber
  ).padStart(4, '0')}`;

  return (
    <div className="space-y-6">
      {/* Header & Shop Tax Notice */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {editingInvoiceId
              ? `Edit Invoice #${editingInvoiceNumber}`
              : 'Billing & Invoices'}
          </h2>
          <p className="text-sm text-slate-500">
            {shopSettings.shopName} · {shopSettings.shopAddress}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">
            {editingInvoiceId ? `Editing: ${editingInvoiceNumber}` : `Next Bill: ${nextBillPreview}`}
          </span>
          <span
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              canChargeGst
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-amber-50 text-amber-800 border border-amber-200'
            }`}
          >
            {canChargeGst
              ? `GST Enabled (${gstRate}%)`
              : 'Non-GST Bill (Unregistered · No GST Charged)'}
          </span>
        </div>
      </div>

      {statusBanner && (
        <div
          className={`flex items-center gap-2 rounded-lg border px-4 py-3 text-sm font-medium ${
            statusBanner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusBanner.text}</span>
        </div>
      )}

      {/* Invoice Builder Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2">
            <FilePlus2 className="h-5 w-5 text-amber-600" />
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                {editingInvoiceId
                  ? `Update ${recordType === 'receipt' ? 'Service Receipt' : 'Invoice'} Details`
                  : recordType === 'receipt'
                    ? 'Issue Service Receipt (Customer Drop-Off Slip)'
                    : 'Create New Final Bill / Cash Memo'}
              </h3>
              <p className="text-xs text-slate-500">
                {recordType === 'receipt'
                  ? 'Give this receipt when customer drops off tyre/vehicle. On delivery date, convert the same Unique ID into the Final Bill.'
                  : 'Create an immediate Final Bill or Cash Memo.'}
              </p>
            </div>
          </div>

          {!editingInvoiceId ? (
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => {
                  setRecordType('receipt');
                  if (amountPaid === '') setAmountPaid('0');
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  recordType === 'receipt'
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Issue Service Receipt
              </button>
              <button
                type="button"
                onClick={() => {
                  setRecordType('bill');
                  if (amountPaid === '0') setAmountPaid('');
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  recordType === 'bill'
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Generate Final Bill
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-semibold text-rose-600 hover:text-rose-700"
            >
              Cancel Edit
            </button>
          )}
        </div>

        {/* Customer & Vehicle Details */}
        {recordType === 'receipt' && (
          <p className="mb-3 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs text-blue-900">
            Customer and vehicle details are saved here for your records and printed{' '}
            <strong>only on the Final Bill</strong> so the customer&apos;s Service Receipt stays short.
          </p>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Customer Name <span className="text-rose-600">*</span>
            </label>
            <input
              type="text"
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="e.g., Ramesh Kumar / Walk-in"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Mobile Number
            </label>
            <input
              type="tel"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="10-digit mobile number"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Vehicle Registration No. (Optional)
            </label>
            <input
              type="text"
              value={vehicleNumber}
              onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
              placeholder="e.g., JH-02-AB-1234"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Vehicle Type
            </label>
            <select
              value={vehicleType}
              onChange={(e) => setVehicleType(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
            >
              <option value="Bike">Bike / Scooter</option>
              <option value="Auto / 3-Wheeler">Auto / 3-Wheeler</option>
              <option value="Car / SUV">Car / SUV</option>
              <option value="Pickup / LCV">Pickup / LCV</option>
              <option value="Truck / Bus">Truck / Bus</option>
              <option value="Tractor">Tractor</option>
              <option value="Other">Other</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {recordType === 'receipt' ? 'Drop-Off Date' : 'Invoice Date'}{' '}
              <span className="text-rose-600">*</span>
            </label>
            <input
              type="date"
              required
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Delivery Date{' '}
              {recordType === 'receipt' ? (
                <span className="text-rose-600">*</span>
              ) : (
                '(Optional)'
              )}
            </label>
            <input
              type="date"
              required={recordType === 'receipt'}
              value={deliveryDate}
              onChange={(e) => setDeliveryDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Customer Address (Optional)
            </label>
            <input
              type="text"
              value={customerAddress}
              onChange={(e) => setCustomerAddress(e.target.value)}
              placeholder="Colony / Village / Town"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Work, Tyre & Product Line Items */}
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-slate-900">
                Work / Job &amp; Tyre Details
              </h4>
              <p className="text-xs text-slate-500">
                Note: Saving a bill never automatically modifies inventory stock.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setItems((prev) => [...prev, createEmptyLine(vehicleNumber, deliveryDate)])
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 self-start sm:self-auto"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Work / Item
            </button>
          </div>

          {items.map((item, idx) => {
            const lineTotal =
              Math.round(Number(item.quantity || 0) * Math.round(Number(item.unitPrice || 0) * 100)) /
              100;

            return (
              <div
                key={item.key}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
                    Item #{idx + 1}
                  </span>
                  {items.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setItems((prev) => prev.filter((it) => it.key !== item.key))
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  )}
                </div>

                {/* Quick Pick from Job Type OR Existing Inventory Product */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <CustomDropdownSelect
                    label="Work / Job Type"
                    kind="job-types"
                    options={dropdowns.jobTypes}
                    value={item.jobServiceTypeId}
                    onChange={(id, created) => handleSelectJobType(item.key, id, created)}
                    onOptionCreated={handleOptionCreated}
                    placeholder="Select work / service job..."
                    addNewLabel="Custom / Add New Job"
                  />

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Or Pick Inventory Product (Optional — No Auto Stock Change)
                    </label>
                    <select
                      value={item.productId ?? ''}
                      onChange={(e) => handleSelectProduct(item.key, e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm focus:border-amber-500 focus:outline-none"
                    >
                      <option value="">— Manual / Service entry —</option>
                      {products.map((p) => (
                        <option key={p.productId} value={p.productId}>
                          {p.name} ({p.brandName || 'No Brand'} · {p.sizeName || 'No Size'} · ₹
                          {p.sellingPrice})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Tyre Dropdowns */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <CustomDropdownSelect
                    label="Tyre Category"
                    kind="categories"
                    options={dropdowns.categories}
                    value={item.categoryId}
                    onChange={(id) => updateItem(item.key, { categoryId: id })}
                    onOptionCreated={handleOptionCreated}
                    placeholder="Category..."
                  />
                  <CustomDropdownSelect
                    label="Tyre Brand"
                    kind="brands"
                    options={dropdowns.brands}
                    value={item.brandId}
                    onChange={(id) => updateItem(item.key, { brandId: id })}
                    onOptionCreated={handleOptionCreated}
                    placeholder="Brand..."
                  />
                  <CustomDropdownSelect
                    label="Tyre Type"
                    kind="types"
                    options={dropdowns.types}
                    value={item.tyreTypeId}
                    onChange={(id) => updateItem(item.key, { tyreTypeId: id })}
                    onOptionCreated={handleOptionCreated}
                    placeholder="Type..."
                  />
                  <CustomDropdownSelect
                    label="Tyre Size"
                    kind="sizes"
                    options={dropdowns.sizes}
                    value={item.sizeId}
                    onChange={(id) => updateItem(item.key, { sizeId: id })}
                    onOptionCreated={handleOptionCreated}
                    placeholder="Size..."
                  />
                </div>

                {/* Job Description, Tyre No, Vehicle Details, Qty, Rate */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
                  <div className="lg:col-span-4">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Job / Product Description <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={item.description}
                      onChange={(e) =>
                        updateItem(item.key, { description: e.target.value })
                      }
                      placeholder="e.g., Rear tyre resoling / Tubeless puncture"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
                    />
                  </div>

                  <div className="lg:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Tyre Number (Optional)
                    </label>
                    <input
                      type="text"
                      value={item.tyreNumber}
                      onChange={(e) =>
                        updateItem(item.key, { tyreNumber: e.target.value })
                      }
                      placeholder="Serial / ID"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
                    />
                  </div>

                  <div className="lg:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Category Bucket
                    </label>
                    <select
                      value={item.serviceCategory}
                      onChange={(e) =>
                        updateItem(item.key, {
                          serviceCategory: e.target.value as DraftLineItem['serviceCategory'],
                          itemType: e.target.value === 'tyre_sale' ? 'product' : 'service',
                        })
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm focus:border-amber-500 focus:outline-none"
                    >
                      <option value="tyre_sale">Tyre Sale</option>
                      <option value="tyre_repair">Tyre Repair</option>
                      <option value="tyre_resole">Tyre Resole</option>
                      <option value="other_service">Other Service</option>
                    </select>
                  </div>

                  <div className="lg:col-span-1">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Qty <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="number"
                      min={0.01}
                      step="0.01"
                      required
                      value={item.quantity}
                      onChange={(e) => updateItem(item.key, { quantity: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm focus:border-amber-500 focus:outline-none"
                    />
                  </div>

                  <div className="lg:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Rate (₹) <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      required
                      value={item.unitPrice}
                      onChange={(e) => updateItem(item.key, { unitPrice: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm focus:border-amber-500 focus:outline-none"
                    />
                  </div>

                  <div className="lg:col-span-1 text-right">
                    <p className="text-[11px] text-slate-500">Total</p>
                    <p className="text-sm font-bold text-slate-900 py-1.5">
                      {formatINR(lineTotal)}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Vehicle / Wheel Details (Optional)
                    </label>
                    <input
                      type="text"
                      value={item.vehicleDetails}
                      onChange={(e) =>
                        updateItem(item.key, { vehicleDetails: e.target.value })
                      }
                      placeholder="e.g., Front Left / Rear Tyre"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Work Notes (Optional)
                    </label>
                    <input
                      type="text"
                      value={item.jobNotes}
                      onChange={(e) => updateItem(item.key, { jobNotes: e.target.value })}
                      placeholder="Additional work instructions"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Bill Summary, Discount & Payment */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 border-t border-slate-200 pt-5">
          <div className="space-y-4">
            {editingInvoiceId && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Reason for Editing (Audit Trail)
                </label>
                <input
                  type="text"
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="e.g., Updated quantity or customer discount"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Bill Notes / Remarks
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Any warranty or work notes..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
              />
            </div>

            {!editingInvoiceId && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {recordType === 'receipt'
                      ? 'Advance Paid Now (₹)'
                      : 'Amount Paid Now (₹)'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={finalAmount}
                    step="0.01"
                    value={amountPaid}
                    onChange={(e) => setAmountPaid(e.target.value)}
                    placeholder={
                      recordType === 'receipt' ? '0 (advance optional)' : `Full: ${finalAmount}`
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    {recordType === 'receipt'
                      ? 'Enter 0 if customer will pay on delivery date.'
                      : `Leave blank for full payment (${formatINR(finalAmount)}). Enter 0 for unpaid.`}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Payment Method
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(
                        e.target.value as 'cash' | 'upi' | 'card' | 'bank_transfer' | 'other'
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="card">Card</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5 space-y-3">
            <div className="flex justify-between text-sm text-slate-600">
              <span>Subtotal</span>
              <span className="font-semibold text-slate-900">{formatINR(subtotal)}</span>
            </div>

            <div className="flex items-center justify-between gap-4 text-sm text-slate-600">
              <span>Discount (₹)</span>
              <input
                type="number"
                min={0}
                max={subtotal}
                step="0.01"
                value={discountAmount}
                onChange={(e) => setDiscountAmount(e.target.value)}
                className="w-32 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-right text-sm focus:border-amber-500 focus:outline-none"
              />
            </div>

            {canChargeGst ? (
              <div className="flex justify-between text-sm text-slate-600">
                <span>GST ({gstRate}%)</span>
                <span>{formatINR(gstPaise / 100)}</span>
              </div>
            ) : (
              <div className="flex justify-between text-xs text-slate-500">
                <span>GST (Not Registered)</span>
                <span>Not Charged (Non-GST Bill)</span>
              </div>
            )}

            <div className="border-t border-slate-200 pt-3 flex justify-between text-lg font-bold text-slate-900">
              <span>{recordType === 'receipt' ? 'Estimated Amount' : 'Final Amount'}</span>
              <span>{formatINR(finalAmount)}</span>
            </div>

            {!editingInvoiceId && (
              <div className="flex justify-between text-xs text-slate-600">
                <span>
                  {recordType === 'receipt' ? 'Balance Due on Delivery' : 'Balance Due After Payment'}
                </span>
                <span className={balanceDue > 0 ? 'font-bold text-rose-700' : 'font-semibold text-emerald-700'}>
                  {formatINR(balanceDue)}
                </span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className={`w-full rounded-lg px-4 py-3 text-sm font-semibold disabled:opacity-60 transition-colors ${
                recordType === 'receipt'
                  ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                  : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              {submitting
                ? 'Saving...'
                : editingInvoiceId
                  ? 'Save Changes & Record Audit Log'
                  : recordType === 'receipt'
                    ? 'Issue Service Receipt (Same ID for Final Bill)'
                    : 'Generate & Save Final Bill'}
            </button>
          </div>
        </div>
      </form>

      {/* Pending Service Receipts (Awaiting Delivery & Final Bill) */}
      <section className="rounded-xl border border-amber-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Pending Service Receipts (Awaiting Delivery — {pendingReceipts.length})
            </h3>
            <p className="text-xs text-slate-500">
              When the customer returns on the Delivery Date with their receipt, click View / Convert to Final Bill (keeps the exact same Unique ID).
            </p>
          </div>
        </div>

        {pendingReceipts.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title="No pending service receipts"
            description="Switch the form above to 'Issue Service Receipt' when a customer drops off a tyre/vehicle for repair or resoling."
            compact
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="py-2.5 pr-4">Receipt ID</th>
                  <th className="py-2.5 pr-4">Customer &amp; Mobile</th>
                  <th className="py-2.5 pr-4">Vehicle</th>
                  <th className="py-2.5 pr-4">Delivery Date</th>
                  <th className="py-2.5 pr-4 text-right">Est. Total / Advance</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pendingReceipts.map((rec) => (
                  <tr key={rec.id} className="bg-amber-50/30 hover:bg-amber-50/60">
                    <td className="py-3 pr-4 font-bold text-amber-800">
                      {rec.invoiceNumber}
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-medium text-slate-800">{rec.customerName}</p>
                      {rec.customerPhone && (
                        <p className="text-xs text-slate-500">{rec.customerPhone}</p>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-slate-600">
                      {rec.vehicleNumber || rec.vehicleType || '—'}
                    </td>
                    <td className="py-3 pr-4 font-semibold text-slate-900">
                      {rec.deliveryDate ? formatDisplayDate(rec.deliveryDate) : '—'}
                    </td>
                    <td className="py-3 pr-4 text-right">
                      <p className="font-bold text-slate-900">{formatINR(rec.totalAmount)}</p>
                      <p className="text-[11px] text-slate-500">
                        Adv: {formatINR(rec.amountPaid)} · Bal: {formatINR(rec.balanceDue)}
                      </p>
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void openInvoicePreview(rec.id)}
                          className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-700"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          View / Convert to Bill
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            apiRequest<{ invoice: FullInvoiceRecord }>(`/invoices/${rec.id}`)
                              .then((res) => downloadInvoicePdf(res.invoice))
                              .catch(() => {});
                          }}
                          className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100"
                          title="Download Receipt PDF"
                        >
                          <Download className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            apiRequest<{ invoice: FullInvoiceRecord }>(`/invoices/${rec.id}`)
                              .then((res) => loadInvoiceIntoEditor(res.invoice))
                              .catch(() => {});
                          }}
                          className="rounded-md p-1.5 text-slate-600 hover:bg-amber-100"
                          title="Edit Receipt"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Searchable Generated Final Bills Table */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Finalized Bills ({finalizedBills.length})
            </h3>
            <p className="text-xs text-slate-500">
              View, edit, download PDF, print A4, or share bills on WhatsApp
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search bill #, receipt #, customer, vehicle..."
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-xs focus:border-amber-500 focus:outline-none"
            />
          </div>
        </div>

        {finalizedBills.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title="No matching final bills found"
            description="Create a Final Bill or convert a Pending Service Receipt above. Generated bills will appear here for PDF download, A4 printing, and WhatsApp sharing."
            compact
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="py-2.5 pr-4">Bill #</th>
                  <th className="py-2.5 pr-4">Customer &amp; Mobile</th>
                  <th className="py-2.5 pr-4">Vehicle</th>
                  <th className="py-2.5 pr-4">Date</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 pr-4 text-right">Total / Paid</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {finalizedBills.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-4 font-semibold text-slate-900">
                      {inv.invoiceNumber}
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-medium text-slate-800">{inv.customerName}</p>
                      {inv.customerPhone && (
                        <p className="text-xs text-slate-500">{inv.customerPhone}</p>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-slate-600">
                      {inv.vehicleNumber || inv.vehicleType || '—'}
                    </td>
                    <td className="py-3 pr-4 text-slate-600">
                      {formatDisplayDate(inv.invoiceDate)}
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase ${
                          inv.paymentStatus === 'paid'
                            ? 'bg-emerald-50 text-emerald-700'
                            : inv.paymentStatus === 'partial'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {inv.paymentStatus}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-right">
                      <p className="font-bold text-slate-900">
                        {formatINR(inv.totalAmount)}
                      </p>
                      {inv.balanceDue > 0 && (
                        <p className="text-[11px] text-rose-600">
                          Due: {formatINR(inv.balanceDue)}
                        </p>
                      )}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void openInvoicePreview(inv.id)}
                          className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                          title="View / Print / WhatsApp"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            apiRequest<{ invoice: FullInvoiceRecord }>(`/invoices/${inv.id}`)
                              .then((res) => downloadInvoicePdf(res.invoice))
                              .catch(() => {});
                          }}
                          className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                          title="Download PDF"
                        >
                          <Download className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            apiRequest<{ invoice: FullInvoiceRecord }>(`/invoices/${inv.id}`)
                              .then((res) => loadInvoiceIntoEditor(res.invoice))
                              .catch(() => {});
                          }}
                          className="rounded-md p-1.5 text-slate-600 hover:bg-amber-50 hover:text-amber-700"
                          title="Edit Invoice"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {activeInvoiceModal && (
        <PrintableInvoiceModal
          invoice={activeInvoiceModal}
          onClose={() => setActiveInvoiceModal(null)}
          onInvoiceUpdated={(updated) => {
            setActiveInvoiceModal(updated);
            void loadBillingWorkspace();
          }}
          onEditRequested={(inv) => {
            setActiveInvoiceModal(null);
            loadInvoiceIntoEditor(inv);
          }}
        />
      )}
    </div>
  );
}

import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  Building2,
  Check,
  CheckCircle2,
  Database,
  FileText,
  KeyRound,
  ListChecks,
  PackageCheck,
  Pencil,
  Plus,
  Receipt,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { PenDriveBackupCard } from '../components/backup/PenDriveBackupCard';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import type {
  DropdownCatalog,
  DropdownOption,
  JobServiceOption,
  ShopSettings,
} from '../types';

function isJobServiceOption(
  item: DropdownOption | JobServiceOption
): item is JobServiceOption {
  return 'serviceCategory' in item;
}

type DropdownTabKey = 'categories' | 'brands' | 'types' | 'sizes' | 'job-types';

const dropdownTabs: Array<{ key: DropdownTabKey; label: string }> = [
  { key: 'categories', label: 'Tyre Categories' },
  { key: 'brands', label: 'Tyre Brands' },
  { key: 'types', label: 'Tyre Types' },
  { key: 'sizes', label: 'Tyre Sizes' },
  { key: 'job-types', label: 'Job / Service Types' },
];

export function SettingsPage() {
  const { refreshShopInfo } = useAuth();
  const [settings, setSettings] = useState<ShopSettings | null>(null);
  const [dropdowns, setDropdowns] = useState<DropdownCatalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Custom dropdown management state
  const [activeTab, setActiveTab] = useState<DropdownTabKey>('categories');
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newServiceCategory, setNewServiceCategory] = useState<
    'tyre_sale' | 'tyre_repair' | 'tyre_resole' | 'other_service'
  >('tyre_repair');
  const [newDefaultPrice, setNewDefaultPrice] = useState('0');
  const [dropdownBusy, setDropdownBusy] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editServiceCategory, setEditServiceCategory] = useState<
    'tyre_sale' | 'tyre_repair' | 'tyre_resole' | 'other_service'
  >('tyre_repair');
  const [editDefaultPrice, setEditDefaultPrice] = useState('0');
  const [confirmDeleteOption, setConfirmDeleteOption] = useState<{
    kind: DropdownTabKey;
    id: number;
    name: string;
  } | null>(null);

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordStatus, setPasswordStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Sample / Demo Data state
  const [demoStatus, setDemoStatus] = useState<{
    hasDemoData: boolean;
    counts: { invoices: number; products: number; purchases: number; expenses: number };
  } | null>(null);
  const [demoBusy, setDemoBusy] = useState(false);
  const [confirmClearDemo, setConfirmClearDemo] = useState(false);

  const loadSettingsData = useCallback(async () => {
    setLoading(true);
    try {
      const [settingsRes, dropdownRes, demoRes] = await Promise.all([
        apiRequest<{ settings: ShopSettings }>('/settings'),
        apiRequest<DropdownCatalog>('/settings/dropdowns'),
        apiRequest<{
          hasDemoData: boolean;
          counts: { invoices: number; products: number; purchases: number; expenses: number };
        }>('/settings/demo-data/status'),
      ]);
      setSettings(settingsRes.settings);
      setDropdowns(dropdownRes);
      setDemoStatus(demoRes);
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load settings.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettingsData();
  }, [loadSettingsData]);

  function handleLogoUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !settings) return;
    if (file.size > 1_500_000) {
      setStatusMessage({
        type: 'error',
        text: 'Logo file must be smaller than 1.5 MB.',
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSettings({ ...settings, logoDataUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setStatusMessage(null);
    try {
      const res = await apiRequest<{ message: string; settings: ShopSettings }>(
        '/settings',
        {
          method: 'PUT',
          body: JSON.stringify({
            shopName: settings.shopName,
            shopAddress: settings.shopAddress,
            phone: settings.phone,
            alternatePhone: settings.alternatePhone,
            email: settings.email,
            logoDataUrl: settings.logoDataUrl,
            isGstRegistered: settings.isGstRegistered,
            gstin: settings.gstin,
            defaultGstRate: settings.defaultGstRate,
            gstPricingMode: settings.gstPricingMode,
            invoicePrefix: settings.invoicePrefix,
            nextInvoiceNumber: settings.nextInvoiceNumber,
            invoiceTitle: settings.invoiceTitle,
            invoiceTerms: settings.invoiceTerms,
            invoiceFooterNote: settings.invoiceFooterNote,
            defaultLowStockThreshold: settings.defaultLowStockThreshold,
          }),
        }
      );
      setSettings(res.settings);
      await refreshShopInfo();
      setStatusMessage({ type: 'success', text: res.message });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to save settings.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleAddDropdownItem(e: FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    setDropdownBusy(true);
    setStatusMessage(null);
    try {
      const body =
        activeTab === 'job-types'
          ? {
              name: newName.trim(),
              description: newDescription.trim(),
              serviceCategory: newServiceCategory,
              defaultPrice: Number(newDefaultPrice || 0),
              isActive: true,
            }
          : {
              name: newName.trim(),
              description: newDescription.trim(),
              isActive: true,
            };

      await apiRequest(`/settings/dropdowns/${activeTab}`, {
        method: 'POST',
        body: JSON.stringify(body),
      });

      setNewName('');
      setNewDescription('');
      setNewDefaultPrice('0');
      const updated = await apiRequest<DropdownCatalog>('/settings/dropdowns');
      setDropdowns(updated);
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to add option.',
      });
    } finally {
      setDropdownBusy(false);
    }
  }

  function startEditDropdownItem(item: DropdownOption | JobServiceOption) {
    setEditingId(item.id);
    setEditName(item.name);
    setEditDescription(item.description || '');
    if (isJobServiceOption(item)) {
      setEditServiceCategory(item.serviceCategory);
      setEditDefaultPrice(String(item.defaultPrice));
    }
  }

  async function handleSaveDropdownEdit(kind: DropdownTabKey, id: number) {
    if (!editName.trim()) return;
    setDropdownBusy(true);
    setStatusMessage(null);
    try {
      const body =
        kind === 'job-types'
          ? {
              name: editName.trim(),
              description: editDescription.trim(),
              serviceCategory: editServiceCategory,
              defaultPrice: Number(editDefaultPrice || 0),
              isActive: true,
            }
          : {
              name: editName.trim(),
              description: editDescription.trim(),
              isActive: true,
            };

      await apiRequest(`/settings/dropdowns/${kind}/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      setEditingId(null);
      const updated = await apiRequest<DropdownCatalog>('/settings/dropdowns');
      setDropdowns(updated);
      setStatusMessage({ type: 'success', text: 'Dropdown option updated.' });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to update option.',
      });
    } finally {
      setDropdownBusy(false);
    }
  }

  async function handleDeleteDropdownItem(kind: DropdownTabKey, id: number) {
    setDropdownBusy(true);
    setStatusMessage(null);
    try {
      await apiRequest(`/settings/dropdowns/${kind}/${id}`, { method: 'DELETE' });
      const updated = await apiRequest<DropdownCatalog>('/settings/dropdowns');
      setDropdowns(updated);
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Cannot delete item.',
      });
    } finally {
      setDropdownBusy(false);
    }
  }

  async function handlePasswordUpdate(e: FormEvent) {
    e.preventDefault();
    setPasswordStatus(null);
    if (newPassword !== confirmPassword) {
      setPasswordStatus({ type: 'error', text: 'New passwords do not match.' });
      return;
    }
    try {
      const res = await apiRequest<{ message: string }>('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordStatus({ type: 'success', text: res.message });
    } catch (err) {
      setPasswordStatus({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to update password.',
      });
    }
  }

  async function handleLoadDemoData() {
    setDemoBusy(true);
    setStatusMessage(null);
    try {
      const res = await apiRequest<{ message: string }>('/settings/demo-data/load', {
        method: 'POST',
      });
      setStatusMessage({ type: 'success', text: res.message });
      const updatedDemo = await apiRequest<{
        hasDemoData: boolean;
        counts: { invoices: number; products: number; purchases: number; expenses: number };
      }>('/settings/demo-data/status');
      setDemoStatus(updatedDemo);
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to load sample data.',
      });
    } finally {
      setDemoBusy(false);
    }
  }

  async function handleClearDemoData() {
    setDemoBusy(true);
    setStatusMessage(null);
    try {
      const res = await apiRequest<{ message: string }>('/settings/demo-data/clear', {
        method: 'DELETE',
      });
      setConfirmClearDemo(false);
      setStatusMessage({ type: 'success', text: res.message });
      const updatedDemo = await apiRequest<{
        hasDemoData: boolean;
        counts: { invoices: number; products: number; purchases: number; expenses: number };
      }>('/settings/demo-data/status');
      setDemoStatus(updatedDemo);
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to delete sample data.',
      });
    } finally {
      setDemoBusy(false);
    }
  }

  if (loading || !settings) {
    return <LoadingSpinner label="Loading shop settings..." />;
  }

  const currentDropdownItems =
    dropdowns === null
      ? []
      : activeTab === 'categories'
        ? dropdowns.categories
        : activeTab === 'brands'
          ? dropdowns.brands
          : activeTab === 'types'
            ? dropdowns.types
            : activeTab === 'sizes'
              ? dropdowns.sizes
              : dropdowns.jobTypes;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Shop Settings &amp; Configuration</h2>
        <p className="text-sm text-slate-500">
          Manage local device pen-drive backups, shop details, GST status, invoice configuration, low-stock threshold, and custom dropdowns
        </p>
      </div>

      <PenDriveBackupCard onDataRestored={loadSettingsData} />

      {statusMessage && (
        <div
          className={`flex items-center gap-2 rounded-lg border px-4 py-3 text-sm font-medium ${
            statusMessage.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {statusMessage.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      <form onSubmit={handleSaveSettings} className="space-y-6">
        {/* 1. Shop Information, Contact Details & Logo */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm">
          <div className="flex items-center gap-2.5 mb-4">
            <Building2 className="h-5 w-5 text-amber-600" />
            <h3 className="text-base font-semibold text-slate-900">
              Shop Information, Contact &amp; Logo
            </h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Shop Name
              </label>
              <input
                type="text"
                required
                value={settings.shopName}
                onChange={(e) => setSettings({ ...settings, shopName: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Shop Address
              </label>
              <textarea
                rows={2}
                required
                value={settings.shopAddress}
                onChange={(e) => setSettings({ ...settings, shopAddress: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Primary Phone
              </label>
              <input
                type="text"
                value={settings.phone}
                onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
                placeholder="+91 98XXXXXXXX"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Alternate Phone
              </label>
              <input
                type="text"
                value={settings.alternatePhone}
                onChange={(e) =>
                  setSettings({ ...settings, alternatePhone: e.target.value })
                }
                placeholder="Optional alternate contact"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Contact Email
              </label>
              <input
                type="email"
                value={settings.email}
                onChange={(e) => setSettings({ ...settings, email: e.target.value })}
                placeholder="shop@example.com"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Shop Logo
              </label>
              <div className="flex items-center gap-3">
                {settings.logoDataUrl ? (
                  <img
                    src={settings.logoDataUrl}
                    alt="Shop logo preview"
                    className="h-14 w-auto max-w-[150px] rounded-lg border border-slate-200 object-contain bg-white p-1"
                  />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-[11px] text-slate-400">
                    No Logo
                  </div>
                )}
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload Image</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                </label>
                {settings.logoDataUrl && (
                  <button
                    type="button"
                    onClick={() => setSettings({ ...settings, logoDataUrl: null })}
                    className="text-xs font-medium text-rose-600 hover:text-rose-700"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 2. GST Registration Status */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm">
          <div className="flex items-center gap-2.5 mb-4">
            <Receipt className="h-5 w-5 text-amber-600" />
            <h3 className="text-base font-semibold text-slate-900">
              GST Registration Status
            </h3>
          </div>

          <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-900 mb-4">
            {settings.isGstRegistered
              ? 'GST registration is enabled. Future bills can include GSTIN and configured GST tax rates.'
              : 'Currently not GST registered. Bills will be generated as Non-GST Cash Memos / Bills and no GST tax will be charged.'}
          </div>

          <div className="space-y-4">
            <label className="inline-flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.isGstRegistered}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    isGstRegistered: e.target.checked,
                    invoiceTitle: e.target.checked
                      ? 'TAX INVOICE'
                      : 'CASH MEMO / BILL',
                  })
                }
                className="h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
              />
              <span className="text-sm font-medium text-slate-800">
                Shop is GST Registered (enable only after obtaining GSTIN)
              </span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  GSTIN (Future Use)
                </label>
                <input
                  type="text"
                  disabled={!settings.isGstRegistered}
                  value={settings.gstin}
                  onChange={(e) =>
                    setSettings({ ...settings, gstin: e.target.value.toUpperCase() })
                  }
                  placeholder="20XXXXX1234X1Z5"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase disabled:bg-slate-100 disabled:text-slate-400 focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Default GST Rate (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  disabled={!settings.isGstRegistered}
                  value={settings.isGstRegistered ? settings.defaultGstRate : 0}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      defaultGstRate: Number(e.target.value || 0),
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100 disabled:text-slate-400 focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  GST Pricing Mode
                </label>
                <select
                  disabled={!settings.isGstRegistered}
                  value={settings.gstPricingMode}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      gstPricingMode: e.target.value as 'exclusive' | 'inclusive',
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100 disabled:text-slate-400 focus:border-amber-500 focus:outline-none"
                >
                  <option value="exclusive">Exclusive (Add GST on subtotal)</option>
                  <option value="inclusive">Inclusive (Included in rate)</option>
                </select>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Invoice Configuration & Low-Stock Threshold */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm">
            <div className="flex items-center gap-2.5 mb-4">
              <FileText className="h-5 w-5 text-amber-600" />
              <h3 className="text-base font-semibold text-slate-900">
                Invoice Configuration
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Invoice Number Prefix
                </label>
                <input
                  type="text"
                  required
                  value={settings.invoicePrefix}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      invoicePrefix: e.target.value.toUpperCase(),
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Next Invoice Sequence
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={settings.nextInvoiceNumber}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      nextInvoiceNumber: Number(e.target.value || 1),
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Bill / Invoice Header Title
                </label>
                <input
                  type="text"
                  required
                  value={settings.invoiceTitle}
                  onChange={(e) =>
                    setSettings({ ...settings, invoiceTitle: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Invoice Terms
                </label>
                <textarea
                  rows={2}
                  value={settings.invoiceTerms}
                  onChange={(e) =>
                    setSettings({ ...settings, invoiceTerms: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Footer Note
                </label>
                <input
                  type="text"
                  value={settings.invoiceFooterNote}
                  onChange={(e) =>
                    setSettings({ ...settings, invoiceFooterNote: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2.5 mb-4">
                <PackageCheck className="h-5 w-5 text-amber-600" />
                <h3 className="text-base font-semibold text-slate-900">
                  Low-Stock Threshold &amp; Inventory Rule
                </h3>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Default Low-Stock Alert Threshold (Units)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    required
                    value={settings.defaultLowStockThreshold}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        defaultLowStockThreshold: Number(e.target.value || 0),
                      })
                    }
                    className="w-full max-w-xs rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
                  />
                  <p className="mt-1.5 text-xs text-slate-500">
                    Any inventory item without a custom item-level threshold will trigger a low-stock alert when stock is at or below this quantity.
                  </p>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 leading-relaxed">
                  <strong className="text-slate-800">Inventory Rule:</strong> Stock counts are updated manually by the shop owner. Creating bills or recording purchases will never automatically modify inventory quantities.
                </div>
              </div>
            </div>

            <div className="pt-5 flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Saving Settings...' : 'Save Shop Settings'}
              </button>
            </div>
          </section>
        </div>
      </form>

      {/* 4. Custom Dropdown Management */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm">
        <div className="flex items-center gap-2.5 mb-4">
          <ListChecks className="h-5 w-5 text-amber-600" />
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Custom Dropdown Management
            </h3>
            <p className="text-xs text-slate-500">
              Customize tyre categories, brands, types, sizes, and repair/resole job descriptions
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 mb-4">
          {dropdownTabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setActiveTab(tab.key);
                setEditingId(null);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === tab.key
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={handleAddDropdownItem}
          className="grid grid-cols-1 sm:grid-cols-12 gap-3 mb-5"
        >
          <div className={activeTab === 'job-types' ? 'sm:col-span-4' : 'sm:col-span-5'}>
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={`Add new ${dropdownTabs.find((t) => t.key === activeTab)?.label.slice(0, -1) || 'option'}`}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
            />
          </div>

          {activeTab === 'job-types' && (
            <>
              <div className="sm:col-span-3">
                <select
                  value={newServiceCategory}
                  onChange={(e) =>
                    setNewServiceCategory(
                      e.target.value as
                        | 'tyre_sale'
                        | 'tyre_repair'
                        | 'tyre_resole'
                        | 'other_service'
                    )
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
                >
                  <option value="tyre_sale">Tyre Sale / Reselling</option>
                  <option value="tyre_repair">Tyre Repair</option>
                  <option value="tyre_resole">Tyre Resole</option>
                  <option value="other_service">Other Service</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={newDefaultPrice}
                  onChange={(e) => setNewDefaultPrice(e.target.value)}
                  placeholder="Default ₹"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
                />
              </div>
            </>
          )}

          <div className={activeTab === 'job-types' ? 'sm:col-span-3' : 'sm:col-span-5'}>
            <input
              type="text"
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder="Description (optional)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div className={activeTab === 'job-types' ? 'sm:col-span-12 flex justify-end' : 'sm:col-span-2'}>
            <button
              type="submit"
              disabled={dropdownBusy}
              className="inline-flex w-full sm:w-auto items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              Add
            </button>
          </div>
        </form>

        <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {currentDropdownItems.length === 0 ? (
            <p className="p-4 text-center text-xs text-slate-500">
              No options configured in this list yet. Add one above.
            </p>
          ) : (
            currentDropdownItems.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
              >
                {editingId === item.id ? (
                  <div className="flex-1 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="sm:col-span-4 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs focus:border-amber-500 focus:outline-none"
                    />
                    {activeTab === 'job-types' && (
                      <>
                        <select
                          value={editServiceCategory}
                          onChange={(e) =>
                            setEditServiceCategory(
                              e.target.value as
                                | 'tyre_sale'
                                | 'tyre_repair'
                                | 'tyre_resole'
                                | 'other_service'
                            )
                          }
                          className="sm:col-span-3 rounded-md border border-slate-300 px-2 py-1.5 text-xs focus:border-amber-500 focus:outline-none"
                        >
                          <option value="tyre_sale">Tyre Sale</option>
                          <option value="tyre_repair">Tyre Repair</option>
                          <option value="tyre_resole">Tyre Resole</option>
                          <option value="other_service">Other Service</option>
                        </select>
                        <input
                          type="number"
                          min={0}
                          value={editDefaultPrice}
                          onChange={(e) => setEditDefaultPrice(e.target.value)}
                          className="sm:col-span-2 rounded-md border border-slate-300 px-2 py-1.5 text-xs focus:border-amber-500 focus:outline-none"
                        />
                      </>
                    )}
                    <input
                      type="text"
                      value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)}
                      placeholder="Description"
                      className={`${
                        activeTab === 'job-types' ? 'sm:col-span-3' : 'sm:col-span-6'
                      } rounded-md border border-slate-300 px-2.5 py-1.5 text-xs focus:border-amber-500 focus:outline-none`}
                    />
                    <div className="sm:col-span-2 flex items-center gap-1 justify-end">
                      <button
                        type="button"
                        disabled={dropdownBusy}
                        onClick={() => void handleSaveDropdownEdit(activeTab, item.id)}
                        className="rounded-md bg-emerald-600 p-1.5 text-white hover:bg-emerald-700"
                        title="Save"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-md bg-slate-200 p-1.5 text-slate-700 hover:bg-slate-300"
                        title="Cancel"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium text-slate-900">{item.name}</span>
                        {isJobServiceOption(item) && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            {item.serviceCategory.replace('_', ' ')}
                          </span>
                        )}
                        {isJobServiceOption(item) && item.defaultPrice > 0 && (
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                            ₹{item.defaultPrice}
                          </span>
                        )}
                      </div>
                      {item.description && (
                        <p className="text-xs text-slate-500 truncate">{item.description}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={dropdownBusy}
                        onClick={() => startEditDropdownItem(item)}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
                        title="Edit option"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={dropdownBusy}
                        onClick={() =>
                          setConfirmDeleteOption({
                            kind: activeTab,
                            id: item.id,
                            name: item.name,
                          })
                        }
                        className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors"
                        title="Delete option"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))
          )}
        </div>
      </section>

      {/* 5. Owner Account Password Update */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm">
        <div className="flex items-center gap-2.5 mb-4">
          <KeyRound className="h-5 w-5 text-amber-600" />
          <h3 className="text-base font-semibold text-slate-900">Owner Security</h3>
        </div>

        {passwordStatus && (
          <div
            className={`mb-4 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
              passwordStatus.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            {passwordStatus.text}
          </div>
        )}

        <form
          onSubmit={handlePasswordUpdate}
          className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end"
        >
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Current Password
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              New Password (min 8 chars)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Confirm New Password
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
            />
          </div>
          <div className="sm:col-span-3 flex justify-end">
            <button
              type="submit"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Update Owner Password
            </button>
          </div>
        </form>
      </section>

      {/* 6. Sample / Demo Data Manager (3 Months) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <Database className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Sample / Practice Data (3 Months)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 max-w-xl">
                Load 3 months of realistic bills, products (with low-stock alerts), purchases, and expenses so you can explore every chart and report. Delete sample data anytime without touching your real shop records or settings.
              </p>
              {demoStatus?.hasDemoData && (
                <p className="text-xs font-semibold text-amber-800 mt-2">
                  Currently Loaded: {demoStatus.counts.invoices} sample bills ·{' '}
                  {demoStatus.counts.products} sample products ·{' '}
                  {demoStatus.counts.purchases} sample purchases ·{' '}
                  {demoStatus.counts.expenses} sample expenses
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!demoStatus?.hasDemoData ? (
              <button
                type="button"
                disabled={demoBusy}
                onClick={() => void handleLoadDemoData()}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {demoBusy ? 'Loading...' : 'Load 3-Month Sample Data'}
              </button>
            ) : (
              <button
                type="button"
                disabled={demoBusy}
                onClick={() => setConfirmClearDemo(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {demoBusy ? 'Deleting...' : 'Delete Sample Data'}
              </button>
            )}
          </div>
        </div>
      </section>

      <ConfirmDialog
        open={confirmClearDemo}
        title="Delete All 3-Month Sample Data"
        message="This will remove all sample bills, products, purchases, expenses, and sample customers so you can start fresh with your real shop data. Your shop settings, logo, custom dropdowns, and any real records you entered will remain safe."
        confirmLabel="Yes, Delete Sample Data"
        busy={demoBusy}
        onCancel={() => setConfirmClearDemo(false)}
        onConfirm={() => void handleClearDemoData()}
      />

      <ConfirmDialog
        open={confirmDeleteOption !== null}
        title="Delete Dropdown Option"
        message={
          confirmDeleteOption
            ? `Are you sure you want to delete "${confirmDeleteOption.name}"? Options already referenced by existing products, purchases, or invoices cannot be deleted.`
            : ''
        }
        busy={dropdownBusy}
        onCancel={() => setConfirmDeleteOption(null)}
        onConfirm={() => {
          if (confirmDeleteOption) {
            const target = confirmDeleteOption;
            setConfirmDeleteOption(null);
            void handleDeleteDropdownItem(target.kind, target.id);
          }
        }}
      />
    </div>
  );
}

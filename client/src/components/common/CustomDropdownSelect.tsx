import { useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { apiRequest, ApiError } from '../../lib/api';
import type { DropdownOption, JobServiceOption } from '../../types';

const CUSTOM_SENTINEL = '__CUSTOM_ADD_NEW__';

interface CustomDropdownSelectProps {
  label: string;
  kind: 'categories' | 'brands' | 'types' | 'sizes' | 'job-types';
  options: Array<DropdownOption | JobServiceOption>;
  value: number | null;
  onChange: (id: number | null, createdOption?: DropdownOption | JobServiceOption) => void;
  onOptionCreated: (
    kind: 'categories' | 'brands' | 'types' | 'sizes' | 'job-types',
    option: DropdownOption | JobServiceOption
  ) => void;
  placeholder?: string;
  addNewLabel?: string;
  required?: boolean;
}

export function CustomDropdownSelect({
  label,
  kind,
  options,
  value,
  onChange,
  onOptionCreated,
  placeholder = 'Select...',
  addNewLabel = 'Custom / Add New',
  required = false,
}: CustomDropdownSelectProps) {
  const [addingCustom, setAddingCustom] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customServiceCategory, setCustomServiceCategory] = useState<
    'tyre_sale' | 'tyre_repair' | 'tyre_resole' | 'other_service'
  >('other_service');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeOptions = options.filter((o) => o.isActive);

  async function handleSaveCustom() {
    const trimmed = customName.trim();
    if (!trimmed) {
      setError('Please enter a custom value.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload =
        kind === 'job-types'
          ? {
              name: trimmed,
              serviceCategory: customServiceCategory,
              defaultPrice: 0,
              isActive: true,
            }
          : {
              name: trimmed,
              isActive: true,
            };

      const res = await apiRequest<{ item: DropdownOption | JobServiceOption }>(
        `/settings/dropdowns/${kind}`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );

      onOptionCreated(kind, res.item);
      onChange(res.item.id, res.item);
      setCustomName('');
      setAddingCustom(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save custom option.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-semibold text-slate-700">
        {label}
        {required && <span className="text-rose-600 ml-0.5">*</span>}
      </label>

      <select
        required={required && !addingCustom}
        value={addingCustom ? CUSTOM_SENTINEL : value ?? ''}
        onChange={(e) => {
          const val = e.target.value;
          if (val === CUSTOM_SENTINEL) {
            setAddingCustom(true);
            setError(null);
          } else {
            setAddingCustom(false);
            onChange(val ? Number(val) : null);
          }
        }}
        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
      >
        <option value="">{placeholder}</option>
        {activeOptions.map((opt) => (
          <option key={opt.id} value={opt.id}>
            {opt.name}
          </option>
        ))}
        <option value={CUSTOM_SENTINEL}>+ {addNewLabel}</option>
      </select>

      {addingCustom && (
        <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 space-y-2">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder={`Enter custom ${label.toLowerCase()}...`}
              className="flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-amber-500 focus:outline-none"
            />
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveCustom()}
              className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {saving ? '...' : <Check className="h-3.5 w-3.5" />}
              Save
            </button>
            <button
              type="button"
              onClick={() => {
                setAddingCustom(false);
                setError(null);
              }}
              className="rounded-md border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
              title="Cancel"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {kind === 'job-types' && (
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium text-slate-600">Category:</span>
              <select
                value={customServiceCategory}
                onChange={(e) =>
                  setCustomServiceCategory(
                    e.target.value as
                      | 'tyre_sale'
                      | 'tyre_repair'
                      | 'tyre_resole'
                      | 'other_service'
                  )
                }
                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs focus:border-amber-500 focus:outline-none"
              >
                <option value="tyre_sale">Tyre Reselling / Sale</option>
                <option value="tyre_repair">Tyre Repair</option>
                <option value="tyre_resole">Tyre Resole</option>
                <option value="other_service">Other Service</option>
              </select>
            </div>
          )}

          {error && <p className="text-[11px] font-medium text-rose-700">{error}</p>}
          <p className="text-[10px] text-amber-800 flex items-center gap-1">
            <Plus className="h-3 w-3" /> Saved to PostgreSQL for future bills &amp; inventory
          </p>
        </div>
      )}
    </div>
  );
}

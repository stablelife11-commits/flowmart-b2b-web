import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axiosClient, { extractErrorMessage } from '../../api/axiosClient';
import { ProductResponseDto } from '../../types/api';
import {
  Image as ImageIcon,
  Upload,
  RefreshCw,
  Edit3,
  Trash2,
  Eye,
  EyeOff,
  Plus,
  X,
  Loader2,
} from 'lucide-react';

export type BannerType = 'HOME_CAROUSEL' | 'PROMO_POPUP';
export type BannerActionType = 'ALL_PRODUCTS' | 'CATEGORY' | 'SEARCH' | 'PRODUCT' | 'NONE';

export interface BannerResponseDto {
  id: number;
  tag: string | null;
  title: string | null;
  subtitle: string | null;
  buttonText: string | null;
  imageUrl: string | null;
  bannerType: BannerType;
  actionType: BannerActionType;
  actionValue: string | null;
  displayOrder: number;
  active: boolean;
  updatedAt?: string;
}

interface BannerFormState {
  tag: string;
  title: string;
  subtitle: string;
  buttonText: string;
  imageUrl: string;
  bannerType: BannerType;
  actionType: BannerActionType;
  actionValue: string;
  displayOrder: number;
  active: boolean;
}

interface BannerManagerProps {
  products?: ProductResponseDto[];
  onToast?: (type: 'success' | 'error', text: string) => void;
}

const DEFAULT_FORM: BannerFormState = {
  tag: '',
  title: '',
  subtitle: '',
  buttonText: 'Explore Lots →',
  imageUrl: '',
  bannerType: 'HOME_CAROUSEL',
  actionType: 'ALL_PRODUCTS',
  actionValue: '',
  displayOrder: 1,
  active: true,
};

const BannerManager: React.FC<BannerManagerProps> = ({ products = [], onToast }) => {
  const [banners, setBanners] = useState<BannerResponseDto[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [uploadingImage, setUploadingImage] = useState<boolean>(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<BannerFormState>(DEFAULT_FORM);
  const [localError, setLocalError] = useState<string | null>(null);

  const notify = useCallback(
    (type: 'success' | 'error', text: string) => {
      if (type === 'error') {
        setLocalError(text);
      } else {
        setLocalError(null);
      }
      if (onToast) {
        onToast(type, text);
      }
    },
    [onToast]
  );

  // Extract unique categories from already-loaded platform products for quick selection
  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.category && p.category.trim()) {
        set.add(p.category.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [products]);

  const fetchBanners = useCallback(async () => {
    setLoading(true);
    setLocalError(null);
    try {
      const res = await axiosClient.get<BannerResponseDto[]>('/admin/banners');
      setBanners(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    fetchBanners();
  }, [fetchBanners]);

  const resetForm = (nextOrder?: number) => {
    setEditingId(null);
    setLocalError(null);
    setForm({
      ...DEFAULT_FORM,
      displayOrder: nextOrder ?? banners.length + 1,
    });
  };

  // Direct unsigned upload via fetch (avoids sending JWT Authorization header to Cloudinary)
  const handleCloudinaryUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    if (!file.type.startsWith('image/')) {
      notify('error', 'Please select a valid image file (JPG, PNG, or WEBP).');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      notify('error', 'Banner image must be under 2 MB for fast loading in Buyer App.');
      return;
    }

    const viteEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    const cloudName = viteEnv?.VITE_CLOUDINARY_CLOUD_NAME;
    const uploadPreset = viteEnv?.VITE_CLOUDINARY_UPLOAD_PRESET;

    if (!cloudName || !uploadPreset) {
      notify(
        'error',
        'Cloudinary env vars missing (VITE_CLOUDINARY_CLOUD_NAME / VITE_CLOUDINARY_UPLOAD_PRESET). You can still paste an image URL below.'
      );
      return;
    }

    setUploadingImage(true);
    setLocalError(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('upload_preset', uploadPreset);
      formData.append('folder', 'flowmart/banners');

      const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();
      if (!res.ok || !data?.secure_url) {
        throw new Error(data?.error?.message || 'Cloudinary image upload failed');
      }

      setForm((prev) => ({ ...prev, imageUrl: String(data.secure_url) }));
      notify('success', 'Banner image uploaded to Cloudinary!');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Cloudinary upload failed');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (!form.title.trim() && !form.imageUrl.trim()) {
      notify('error', 'Provide at least a Banner Title or upload a Banner Image.');
      return;
    }

    const needsValue =
      form.actionType === 'CATEGORY' ||
      form.actionType === 'SEARCH' ||
      form.actionType === 'PRODUCT';

    if (needsValue && !form.actionValue.trim()) {
      notify('error', `Please provide a target value for ${form.actionType} action.`);
      return;
    }

    if (form.actionType === 'PRODUCT' && !/^\d+$/.test(form.actionValue.trim())) {
      notify('error', 'Product ID must be a valid number (e.g., 12).');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        tag: form.tag.trim() || null,
        title: form.title.trim() || null,
        subtitle: form.subtitle.trim() || null,
        buttonText: form.buttonText.trim() || null,
        imageUrl: form.imageUrl.trim() || null,
        bannerType: form.bannerType,
        actionType: form.actionType,
        actionValue: needsValue ? form.actionValue.trim() : null,
        displayOrder: Number.isFinite(form.displayOrder) ? Math.max(0, form.displayOrder) : 0,
        active: form.active,
      };

      if (editingId !== null) {
        await axiosClient.put<BannerResponseDto>(`/admin/banners/${editingId}`, payload);
        notify('success', `Banner #${editingId} updated! Buyer App will reflect changes live.`);
      } else {
        await axiosClient.post<BannerResponseDto>('/admin/banners', payload);
        notify('success', 'New banner published to Buyer App!');
      }

      await fetchBanners();
      resetForm(banners.length + (editingId === null ? 2 : 1));
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (banner: BannerResponseDto) => {
    setEditingId(banner.id);
    setLocalError(null);
    setForm({
      tag: banner.tag || '',
      title: banner.title || '',
      subtitle: banner.subtitle || '',
      buttonText: banner.buttonText || '',
      imageUrl: banner.imageUrl || '',
      bannerType: banner.bannerType || 'HOME_CAROUSEL',
      actionType: banner.actionType || 'ALL_PRODUCTS',
      actionValue: banner.actionValue || '',
      displayOrder: banner.displayOrder ?? 0,
      active: Boolean(banner.active),
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleActive = async (banner: BannerResponseDto) => {
    setTogglingId(banner.id);
    const nextActive = !banner.active;
    try {
      const res = await axiosClient.patch<BannerResponseDto>(
        `/admin/banners/${banner.id}/status`,
        null,
        { params: { active: nextActive } }
      );
      setBanners((prev) => prev.map((b) => (b.id === res.data.id ? res.data : b)));
      notify(
        'success',
        nextActive
          ? `Banner #${banner.id} is now LIVE in Buyer App.`
          : `Banner #${banner.id} hidden from Buyer App.`
      );
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (banner: BannerResponseDto) => {
    const label = banner.title || `Banner #${banner.id}`;
    if (!window.confirm(`Delete "${label}" permanently?`)) return;

    setDeletingId(banner.id);
    try {
      await axiosClient.delete(`/admin/banners/${banner.id}`);
      if (editingId === banner.id) resetForm();
      setBanners((prev) => prev.filter((b) => b.id !== banner.id));
      notify('success', `Deleted "${label}".`);
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setDeletingId(null);
    }
  };

  const hasPreviewText = Boolean(form.tag.trim() || form.title.trim() || form.subtitle.trim());
  const needsActionValue =
    form.actionType === 'CATEGORY' ||
    form.actionType === 'SEARCH' ||
    form.actionType === 'PRODUCT';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <ImageIcon className="w-5 h-5 text-indigo-600" /> Buyer App Banner Manager
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Update Home Carousel &amp; Promo Banners dynamically across all Buyer App devices without releasing a new APK.
          </p>
        </div>
        <button
          type="button"
          onClick={fetchBanners}
          disabled={loading}
          className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {localError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          {localError}
        </div>
      )}

      {/* Form + Live Preview Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900">
              {editingId !== null ? `Edit Banner #${editingId}` : 'Create New Banner'}
            </h3>
            {editingId !== null && (
              <button
                type="button"
                onClick={() => resetForm()}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" /> Cancel Edit
              </button>
            )}
          </div>

          {/* Cloudinary Upload + Direct URL */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              Banner Image (Optional — Recommended 1200×600 px, max 2 MB)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <label className="cursor-pointer px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition">
                {uploadingImage ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Uploading...
                  </>
                ) : (
                  <>
                    <Upload className="w-3.5 h-3.5" /> Upload to Cloudinary
                  </>
                )}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleCloudinaryUpload}
                  disabled={uploadingImage}
                  className="hidden"
                />
              </label>

              {form.imageUrl && (
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, imageUrl: '' }))}
                  className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-semibold"
                >
                  Remove Image
                </button>
              )}

              <span className="text-[11px] text-slate-400">
                Leave empty for FlowMart navy gradient card
              </span>
            </div>

            <input
              type="url"
              value={form.imageUrl}
              onChange={(e) => setForm((prev) => ({ ...prev, imageUrl: e.target.value }))}
              placeholder="Or paste Cloudinary HTTPS image URL directly..."
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-500"
            />
          </div>

          {/* Tag & Display Order */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Top Badge Tag (Optional)
              </label>
              <input
                type="text"
                maxLength={80}
                value={form.tag}
                onChange={(e) => setForm((prev) => ({ ...prev, tag: e.target.value }))}
                placeholder="e.g., WHOLESALE MEGA MELA"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Slide Order
              </label>
              <input
                type="number"
                min={0}
                value={form.displayOrder}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, displayOrder: parseInt(e.target.value, 10) || 0 }))
                }
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          {/* Title & Subtitle */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Banner Heading (Optional if poster image already has text)
            </label>
            <input
              type="text"
              maxLength={150}
              value={form.title}
              onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
              placeholder="e.g., Winter Thermal Mega Discount"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Subtitle / Offer Details
            </label>
            <input
              type="text"
              maxLength={300}
              value={form.subtitle}
              onChange={(e) => setForm((prev) => ({ ...prev, subtitle: e.target.value }))}
              placeholder="e.g., Up to 25% margin on bulk innerwear & thermal packs"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-500"
            />
          </div>

          {/* Banner Type, Click Action, CTA Button */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Placement
              </label>
              <select
                value={form.bannerType}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, bannerType: e.target.value as BannerType }))
                }
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white font-semibold"
              >
                <option value="HOME_CAROUSEL">Home Carousel</option>
                <option value="PROMO_POPUP">Promo Popup</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                On-Click Action
              </label>
              <select
                value={form.actionType}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    actionType: e.target.value as BannerActionType,
                    actionValue: '',
                  }))
                }
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white font-semibold"
              >
                <option value="ALL_PRODUCTS">Open All Products</option>
                <option value="CATEGORY">Filter by Category</option>
                <option value="SEARCH">Search Keyword / Brand</option>
                <option value="PRODUCT">Open Specific Product</option>
                <option value="NONE">No Action (Info Only)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                CTA Button Text
              </label>
              <input
                type="text"
                maxLength={60}
                value={form.buttonText}
                onChange={(e) => setForm((prev) => ({ ...prev, buttonText: e.target.value }))}
                placeholder="Explore Lots →"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          {/* Conditional Target Value Input */}
          {needsActionValue && (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-indigo-700">
                Target for {form.actionType} *
              </label>

              {form.actionType === 'CATEGORY' && (
                <>
                  <input
                    type="text"
                    list="banner-category-suggestions"
                    value={form.actionValue}
                    onChange={(e) => setForm((prev) => ({ ...prev, actionValue: e.target.value }))}
                    placeholder="Select or type exact category name (e.g., Undergarments)"
                    className="w-full px-3 py-2 text-xs border border-indigo-200 bg-indigo-50/30 rounded-xl focus:outline-none focus:border-indigo-500"
                  />
                  <datalist id="banner-category-suggestions">
                    {availableCategories.map((cat) => (
                      <option key={cat} value={cat} />
                    ))}
                  </datalist>
                </>
              )}

              {form.actionType === 'SEARCH' && (
                <input
                  type="text"
                  value={form.actionValue}
                  onChange={(e) => setForm((prev) => ({ ...prev, actionValue: e.target.value }))}
                  placeholder="Enter brand or keyword (e.g., Amul Comfy, Dixcy, Thermal)"
                  className="w-full px-3 py-2 text-xs border border-indigo-200 bg-indigo-50/30 rounded-xl focus:outline-none focus:border-indigo-500"
                />
              )}

              {form.actionType === 'PRODUCT' && (
                <div className="flex flex-col sm:flex-row gap-2">
                  {products.length > 0 && (
                    <select
                      value={form.actionValue}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, actionValue: e.target.value }))
                      }
                      className="flex-1 px-3 py-2 text-xs border border-indigo-200 bg-white rounded-xl"
                    >
                      <option value="">-- Pick a Product --</option>
                      {products.map((p) => (
                        <option key={p.id} value={String(p.id)}>
                          #{p.id} — {p.name} ({p.brand || p.category || p.productCode})
                        </option>
                      ))}
                    </select>
                  )}
                  <input
                    type="text"
                    value={form.actionValue}
                    onChange={(e) => setForm((prev) => ({ ...prev, actionValue: e.target.value }))}
                    placeholder="Product ID (e.g., 15)"
                    className="sm:w-40 px-3 py-2 text-xs border border-indigo-200 bg-indigo-50/30 rounded-xl font-mono"
                  />
                </div>
              )}
            </div>
          )}

          {/* Active Checkbox + Save Button */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) => setForm((prev) => ({ ...prev, active: e.target.checked }))}
                className="w-4 h-4 rounded border-slate-300 text-indigo-600"
              />
              Show Live Immediately (Active)
            </label>

            <button
              type="submit"
              disabled={saving || uploadingImage}
              className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 transition"
            >
              {saving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Saving...
                </>
              ) : editingId !== null ? (
                'Update Banner'
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" /> Save &amp; Publish Banner
                </>
              )}
            </button>
          </div>
        </form>

        {/* Live Mobile Card Preview */}
        <div className="lg:col-span-5 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Live Buyer App Preview</h3>
            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold text-slate-600">
              {form.bannerType}
            </span>
          </div>

          <div className="relative h-48 w-full rounded-2xl overflow-hidden bg-gradient-to-br from-slate-900 via-blue-900 to-blue-600 shadow-md">
            {form.imageUrl.trim() && (
              <>
                <img
                  src={form.imageUrl.trim()}
                  alt="Banner preview"
                  className="absolute inset-0 w-full h-full object-cover"
                />
                {hasPreviewText && <div className="absolute inset-0 bg-slate-950/45" />}
              </>
            )}

            <div className="relative h-full p-4 flex flex-col justify-between">
              <div>
                {form.tag.trim() && (
                  <span className="inline-block px-2 py-0.5 bg-rose-600 text-white rounded text-[10px] font-bold uppercase tracking-wide">
                    {form.tag.trim()}
                  </span>
                )}
                {form.title.trim() && (
                  <h4 className="mt-2 text-lg font-bold text-white leading-snug line-clamp-2">
                    {form.title.trim()}
                  </h4>
                )}
                {form.subtitle.trim() && (
                  <p className="mt-1 text-xs text-blue-100 line-clamp-2">{form.subtitle.trim()}</p>
                )}
              </div>

              <div className="flex items-end justify-between">
                {form.actionType !== 'NONE' && (form.buttonText.trim() || !form.imageUrl.trim()) ? (
                  <span className="px-3 py-1.5 bg-amber-400 text-slate-950 rounded-lg text-xs font-extrabold shadow-sm">
                    {form.buttonText.trim() || 'Explore Lots →'}
                  </span>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-1">
                  <span className="w-4 h-1.5 rounded-full bg-amber-400" />
                  <span className="w-1.5 h-1.5 rounded-full bg-white/60" />
                  <span className="w-1.5 h-1.5 rounded-full bg-white/60" />
                </div>
              </div>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 text-[11px] text-slate-600 space-y-1">
            <p>
              <strong>Poster Mode:</strong> Designed graphic poster upload kar rahe hain toh Tag, Title aur Subtitle khali chhod dein — image bina dark tint ke clean dikhegi.
            </p>
            <p>
              <strong>Order Priority:</strong> Chhota Slide Order number (1, 2, 3...) Buyer App me pehle dikhega.
            </p>
          </div>
        </div>
      </div>

      {/* Existing Banners List */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            All Configured Banners ({banners.length})
          </h3>
          <span className="text-[11px] text-slate-500">
            Active: {banners.filter((b) => b.active).length}
          </span>
        </div>

        {loading ? (
          <div className="p-10 text-center text-xs text-slate-400">Loading banners...</div>
        ) : banners.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-400">
            No banners found. Create your first banner above.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {banners.map((banner) => (
              <div
                key={banner.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/60 transition"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-28 h-16 shrink-0 rounded-xl overflow-hidden bg-gradient-to-br from-slate-900 to-blue-600 border border-slate-200">
                    {banner.imageUrl ? (
                      <img
                        src={banner.imageUrl}
                        alt={banner.title || `Banner #${banner.id}`}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center p-1.5 text-center text-[10px] font-bold text-white">
                        {banner.tag || 'GRADIENT'}
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono text-[10px] font-bold">
                        Order #{banner.displayOrder}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-[10px] font-bold">
                        {banner.bannerType}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          banner.active
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {banner.active ? 'LIVE' : 'HIDDEN'}
                      </span>
                    </div>

                    <div className="text-sm font-bold text-slate-900 truncate">
                      {banner.title || `(Image-Only Banner #${banner.id})`}
                    </div>
                    {banner.subtitle && (
                      <div className="text-xs text-slate-500 line-clamp-1">{banner.subtitle}</div>
                    )}
                    <div className="text-[11px] text-slate-400">
                      Action:{' '}
                      <span className="font-semibold text-slate-600">
                        {banner.actionType}
                        {banner.actionValue ? ` → "${banner.actionValue}"` : ''}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={togglingId === banner.id}
                    onClick={() => handleToggleActive(banner)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border flex items-center gap-1 transition ${
                      banner.active
                        ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
                        : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                    }`}
                  >
                    {banner.active ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" /> Hide
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" /> Show Live
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleEdit(banner)}
                    className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold flex items-center gap-1"
                  >
                    <Edit3 className="w-3.5 h-3.5" /> Edit
                  </button>

                  <button
                    type="button"
                    disabled={deletingId === banner.id}
                    onClick={() => handleDelete(banner)}
                    className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-xs font-semibold flex items-center gap-1 disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default BannerManager;
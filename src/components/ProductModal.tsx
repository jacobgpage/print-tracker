import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import {
  X,
  Check,
  Archive,
  RotateCcw,
  Trash2,
  Loader2,
  Calculator,
  Link2,
  Wand2,
  FileUp,
  Plus,
  CheckCircle2,
} from 'lucide-react';
import {
  createFilament,
  createProduct,
  deleteProduct,
  setProductStatus,
  updateProduct,
} from '../lib/firestoreOps';
import {
  calculateFilamentCost,
  formatCurrency,
  formatGrams,
  formatSpools,
} from '../lib/format';
import { fetchModelMetadata } from '../lib/modelUrlParser';
import {
  parseThreeMfFile,
  type DetectedThreeMfFilament,
} from '../lib/threemfParser';
import type { Filament, Product, ProductStatus } from '../types';

interface ProductModalProps {
  open: boolean;
  product: Product | null;
  defaultStatus: ProductStatus;
  filaments: Filament[];
  avgSpoolCost: number;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export function ProductModal({
  open,
  product,
  defaultStatus,
  filaments,
  avgSpoolCost,
  onClose,
  onSuccess,
  onError,
}: ProductModalProps) {
  const [name, setName] = useState('');
  const [status, setStatus] = useState<ProductStatus>(defaultStatus);
  const [stockQty, setStockQty] = useState('0');
  const [assemblyQty, setAssemblyQty] = useState('0');
  const [isPrinting, setIsPrinting] = useState(false);
  const [lowStockThreshold, setLowStockThreshold] = useState('0');
  const [filamentGrams, setFilamentGrams] = useState('');
  const [useCustomCost, setUseCustomCost] = useState(false);
  const [unitCost, setUnitCost] = useState('0');
  const [defaultPrice, setDefaultPrice] = useState('25');
  const [requiredFilamentIds, setRequiredFilamentIds] = useState<string[]>([]);
  const [modelUrl, setModelUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [autoFilling, setAutoFilling] = useState(false);
  const [autoFillHint, setAutoFillHint] = useState<string | null>(null);
  const [parsing3mf, setParsing3mf] = useState(false);
  const [dragActive3mf, setDragActive3mf] = useState(false);
  const [threeMfSummary, setThreeMfSummary] = useState<string | null>(null);
  const [detectedFilaments, setDetectedFilaments] = useState<DetectedThreeMfFilament[]>([]);
  const [addingFilamentKey, setAddingFilamentKey] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setConfirmDelete(false);
    setSubmitting(false);
    setAutoFilling(false);
    setAutoFillHint(null);
    setParsing3mf(false);
    setDragActive3mf(false);
    setThreeMfSummary(null);
    setDetectedFilaments([]);
    setAddingFilamentKey(null);

    if (product) {
      const legacyManualCost =
        product.useCustomCost ||
        (product.filamentGrams === undefined && product.unitCost > 0);
      setName(product.name);
      setStatus(
        product.status === 'wishlist' || product.status === 'archived'
          ? product.status
          : 'active',
      );
      setStockQty(String(product.stockQty));
      setAssemblyQty(String(product.assemblyQty));
      setIsPrinting(product.isPrinting);
      setLowStockThreshold(String(product.lowStockThreshold));
      setFilamentGrams(
        product.filamentGrams !== undefined ? String(product.filamentGrams) : '',
      );
      setUseCustomCost(legacyManualCost);
      setUnitCost(String(product.unitCost));
      setDefaultPrice(String(product.defaultPrice));
      setRequiredFilamentIds(product.requiredFilamentIds);
      setModelUrl(product.modelUrl ?? '');
      setNotes(product.notes ?? '');
    } else {
      setName('');
      setStatus(defaultStatus);
      setStockQty('0');
      setAssemblyQty('0');
      setIsPrinting(false);
      setLowStockThreshold('0');
      setFilamentGrams('');
      setUseCustomCost(false);
      setUnitCost('0');
      setDefaultPrice('25');
      setRequiredFilamentIds([]);
      setModelUrl('');
      setNotes('');
    }
  }, [open, product, defaultStatus]);

  if (!open) return null;

  const isEditing = Boolean(product);
  const parsedGrams = Number.parseFloat(filamentGrams);
  const hasValidGrams = filamentGrams.trim() !== '' && Number.isFinite(parsedGrams) && parsedGrams >= 0;
  const calculatedCost = calculateFilamentCost(hasValidGrams ? parsedGrams : 0, avgSpoolCost);

  const handleAutoFillUrl = async () => {
    const raw = modelUrl.trim();
    if (!raw || autoFilling) return;

    setAutoFilling(true);
    setAutoFillHint(null);
    try {
      const parsed = await fetchModelMetadata(raw);
      if (!parsed) {
        setAutoFillHint('Enter a valid http:// or https:// model URL.');
        return;
      }

      setModelUrl(parsed.normalizedUrl);
      const filled: string[] = [];

      if (parsed.name && !name.trim()) {
        setName(parsed.name);
        filled.push('name');
      } else if (parsed.name && isEditing === false) {
        setName(parsed.name);
        filled.push('name');
      }

      if (parsed.filamentGrams !== undefined && !filamentGrams.trim()) {
        setFilamentGrams(String(parsed.filamentGrams));
        filled.push('grams');
      }

      if (parsed.notes && !notes.trim()) {
        setNotes(parsed.notes);
        filled.push('source note');
      }

      if (filled.length > 0) {
        setAutoFillHint(
          `Auto-filled ${filled.join(', ')} from ${parsed.source}${
            parsed.usedLiveMetadata ? '' : ' URL'
          }.`,
        );
      } else {
        setAutoFillHint(`Saved ${parsed.source} link (fields already filled).`);
      }
    } catch {
      setAutoFillHint('Could not fetch page metadata — link saved.');
    } finally {
      setAutoFilling(false);
    }
  };

  const handleThreeMfFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.3mf')) {
      onError('Please choose a .3mf print profile or Bambu Studio file.');
      return;
    }

    setParsing3mf(true);
    setThreeMfSummary(null);
    try {
      const parsed = await parseThreeMfFile(file, filaments);

      if (parsed.name && (!name.trim() || !isEditing)) {
        setName(parsed.name);
      }

      if (parsed.totalGrams !== undefined) {
        setFilamentGrams(String(parsed.totalGrams));
      }

      const matchedIds = parsed.filaments
        .map((f) => f.matchedFilamentId)
        .filter((id): id is string => Boolean(id));

      if (matchedIds.length > 0) {
        setRequiredFilamentIds((prev) => Array.from(new Set([...prev, ...matchedIds])));
      }

      setDetectedFilaments(parsed.filaments);

      const parts: string[] = [];
      if (parsed.totalGrams !== undefined) {
        parts.push(`${formatGrams(parsed.totalGrams)} total`);
      } else {
        parts.push('unsliced .3mf (no gram total yet)');
      }
      if (parsed.plateCount > 1) {
        parts.push(`${parsed.plateCount} plates`);
      }
      if (parsed.filaments.length > 0) {
        parts.push(
          `${parsed.filaments.length} ${parsed.filaments.length === 1 ? 'filament' : 'filaments'} detected (${matchedIds.length} matched)`,
        );
      }

      setThreeMfSummary(`${file.name}: ${parts.join(' • ')}`);
    } catch (err) {
      console.error('Failed to parse .3mf:', err);
      onError(err instanceof Error ? err.message : 'Could not read .3mf file.');
    } finally {
      setParsing3mf(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void handleThreeMfFile(file);
  };

  const handleDrop3mf = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive3mf(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleThreeMfFile(file);
  };

  const handleAddDetectedFilament = async (detected: DetectedThreeMfFilament) => {
    if (addingFilamentKey) return;
    setAddingFilamentKey(detected.key);
    try {
      const newId = await createFilament({
        name: detected.suggestedName,
        brand: detected.brand,
        material: detected.material,
        colorHex: detected.colorHex,
        spoolCount: 0,
      });

      setRequiredFilamentIds((prev) => Array.from(new Set([...prev, newId])));
      setDetectedFilaments((prev) =>
        prev.map((item) =>
          item.key === detected.key
            ? {
                ...item,
                matchedFilamentId: newId,
                matchedFilamentName: detected.suggestedName,
              }
            : item,
        ),
      );
      onSuccess(`Added "${detected.suggestedName}" (${detected.material}) & linked it`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to add filament.');
    } finally {
      setAddingFilamentKey(null);
    }
  };

  const toggleFilament = (id: string) => {
    setRequiredFilamentIds((prev) =>
      prev.includes(id) ? prev.filter((fid) => fid !== id) : [...prev, id],
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || submitting) return;

    const finalUnitCost = useCustomCost
      ? Number.parseFloat(unitCost) || 0
      : calculatedCost;

    const payload = {
      name: name.trim(),
      status,
      stockQty: Number.parseInt(stockQty, 10) || 0,
      assemblyQty: Number.parseInt(assemblyQty, 10) || 0,
      isPrinting,
      lowStockThreshold: Number.parseInt(lowStockThreshold, 10) || 0,
      totalSold: product?.totalSold ?? 0,
      filamentGrams: hasValidGrams ? parsedGrams : undefined,
      useCustomCost,
      unitCost: finalUnitCost,
      defaultPrice: Number.parseFloat(defaultPrice) || 0,
      requiredFilamentIds,
      modelUrl,
      notes,
    };

    setSubmitting(true);
    try {
      if (product) {
        await updateProduct(product.id, payload);
        onSuccess(`Updated "${payload.name}"`);
      } else {
        await createProduct(payload);
        onSuccess(
          payload.status === 'wishlist'
            ? `Added "${payload.name}" to wishlist`
            : `Added "${payload.name}" to inventory`,
        );
      }
      onClose();
    } catch (err) {
      console.error('Failed to save product:', err);
      onError(err instanceof Error ? err.message : 'Failed to save product.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleArchiveToggle = async () => {
    if (!product || submitting) return;
    const nextStatus: ProductStatus = product.status === 'archived' ? 'active' : 'archived';
    setSubmitting(true);
    try {
      await setProductStatus(product.id, nextStatus);
      onSuccess(
        nextStatus === 'archived'
          ? `Archived "${product.name}"`
          : `Restored "${product.name}" to active`,
      );
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update product status.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!product || submitting) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSubmitting(true);
    try {
      await deleteProduct(product.id);
      onSuccess(`Deleted "${product.name}"`);
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to delete product.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-modal-title"
    >
      <div className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 sm:rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2
            id="product-modal-title"
            className="text-base font-bold text-slate-900 dark:text-white"
          >
            {isEditing
              ? 'Edit Product'
              : defaultStatus === 'wishlist'
                ? 'Add Wishlist Print'
                : 'Add Product'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {/* .3MF Auto-fill Drop Zone */}
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".3mf"
                onChange={handleFileInputChange}
                className="hidden"
              />
              <div
                role="button"
                tabIndex={0}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive3mf(true);
                }}
                onDragLeave={() => setDragActive3mf(false)}
                onDrop={handleDrop3mf}
                className={`flex cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed px-3.5 py-3 transition ${
                  dragActive3mf
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50'
                    : 'border-slate-300 bg-slate-50 hover:border-indigo-400 hover:bg-indigo-50/40 dark:border-slate-700 dark:bg-slate-950/70 dark:hover:border-indigo-500/70'
                }`}
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                  {parsing3mf ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <FileUp className="h-5 w-5" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    {parsing3mf
                      ? 'Reading .3mf profile...'
                      : 'Import .3MF to Auto-Fill Grams & Filaments'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Drop or browse a MakerWorld / Bambu Studio / OrcaSlicer .3mf file
                  </p>
                </div>
              </div>

              {threeMfSummary && (
                <p className="mt-1.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                  {threeMfSummary}
                </p>
              )}

              {/* Detected Filaments Breakdown */}
              {detectedFilaments.length > 0 && (
                <div className="mt-2 space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950/70">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Filaments in .3MF
                  </p>
                  {detectedFilaments.map((item) => {
                    const isMatched = Boolean(item.matchedFilamentId);
                    const isAdding = addingFilamentKey === item.key;
                    return (
                      <div
                        key={item.key}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-4 w-4 shrink-0 rounded-full border border-black/15 dark:border-white/25"
                            style={{ backgroundColor: item.colorHex }}
                          />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-900 dark:text-white">
                              {item.matchedFilamentName ?? item.suggestedName}
                            </p>
                            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {item.material}
                              {item.brand ? ` • ${item.brand}` : ''}
                              {item.usedGrams !== undefined && item.usedGrams > 0
                                ? ` • ${formatGrams(item.usedGrams)}`
                                : ''}
                            </p>
                          </div>
                        </div>

                        {isMatched ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" />
                            Linked
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={isAdding}
                            onClick={() => void handleAddDetectedFilament(item)}
                            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-2.5 text-[11px] font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
                          >
                            {isAdding ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Plus className="h-3 w-3" />
                            )}
                            Add &amp; Link
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Model Link + Auto-fill */}
            <div>
              <label
                htmlFor="product-model-url"
                className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
              >
                Model Link (MakerWorld, Printables, N3D, CPL, etc.)
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="product-model-url"
                    type="url"
                    value={modelUrl}
                    onChange={(e) => setModelUrl(e.target.value)}
                    placeholder="https://makerworld.com/en/models/..."
                    className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50 pl-9 pr-3 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:bg-slate-900"
                  />
                </div>
                <button
                  type="button"
                  disabled={!modelUrl.trim() || autoFilling}
                  onClick={() => void handleAutoFillUrl()}
                  className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-45 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
                >
                  {autoFilling ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="h-3.5 w-3.5" />
                  )}
                  Auto-fill
                </button>
              </div>
              {autoFillHint && (
                <p className="mt-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
                  {autoFillHint}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="product-name"
                className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
              >
                Print Name *
              </label>
              <input
                id="product-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Articulated Crystal Dragon"
                className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                List
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'active', label: 'Inventory' },
                    { id: 'wishlist', label: 'Wishlisted' },
                    { id: 'archived', label: 'Archived' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStatus(opt.id)}
                    className={`h-10 rounded-xl border px-2 text-xs font-semibold transition ${
                      status === opt.id
                        ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-500/15 dark:text-indigo-300'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label
                  htmlFor="product-stock"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
                >
                  In-Stock Qty
                </label>
                <input
                  id="product-stock"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  value={stockQty}
                  onChange={(e) => setStockQty(e.target.value)}
                  className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm font-semibold tabular-nums text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div>
                <label
                  htmlFor="product-assembly"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
                >
                  To Assemble
                </label>
                <input
                  id="product-assembly"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  value={assemblyQty}
                  onChange={(e) => setAssemblyQty(e.target.value)}
                  className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm font-semibold tabular-nums text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div>
                <label
                  htmlFor="product-low-stock"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
                >
                  Restock (&le;)
                </label>
                <input
                  id="product-low-stock"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  value={lowStockThreshold}
                  onChange={(e) => setLowStockThreshold(e.target.value)}
                  className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm font-semibold tabular-nums text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/70">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Currently Printing on a Printer
              </span>
              <input
                type="checkbox"
                checked={isPrinting}
                onChange={(e) => setIsPrinting(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500 dark:border-slate-600"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="product-grams"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
                >
                  Filament Used (g)
                </label>
                <input
                  id="product-grams"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.1"
                  value={filamentGrams}
                  onChange={(e) => setFilamentGrams(e.target.value)}
                  placeholder="e.g. 45"
                  className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm font-semibold tabular-nums text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div>
                <label
                  htmlFor="product-default-price"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
                >
                  Default Price ($)
                </label>
                <input
                  id="product-default-price"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={defaultPrice}
                  onChange={(e) => setDefaultPrice(e.target.value)}
                  className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm font-semibold tabular-nums text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
            </div>

            {/* Auto-calculated Cost Preview + Optional Manual Override */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/70">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Calculator className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Calculated Cost:
                  </span>
                  <span className="text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                    {formatCurrency(calculatedCost)}
                  </span>
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  at {formatCurrency(avgSpoolCost)}/kg
                </span>
              </div>

              <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                <input
                  type="checkbox"
                  checked={useCustomCost}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setUseCustomCost(checked);
                    if (checked && (Number.parseFloat(unitCost) || 0) === 0) {
                      setUnitCost(calculatedCost.toFixed(2));
                    }
                  }}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 dark:border-slate-600"
                />
                Override unit cost manually (e.g. magnets or hardware)
              </label>

              {useCustomCost && (
                <div className="mt-2.5">
                  <label
                    htmlFor="product-unit-cost"
                    className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
                  >
                    Custom Unit Cost ($)
                  </label>
                  <input
                    id="product-unit-cost"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={unitCost}
                    onChange={(e) => setUnitCost(e.target.value)}
                    className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold tabular-nums text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              )}
            </div>

            {/* Required Filaments Multi-Select */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  Required Filaments ({requiredFilamentIds.length})
                </span>
                {requiredFilamentIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setRequiredFilamentIds([])}
                    className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  >
                    Clear
                  </button>
                )}
              </div>

              {filaments.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-300 p-3 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                  No filaments added yet. Add filaments in the Filaments tab to link them here.
                </p>
              ) : (
                <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950">
                  {filaments.map((filament) => {
                    const selected = requiredFilamentIds.includes(filament.id);
                    return (
                      <button
                        key={filament.id}
                        type="button"
                        onClick={() => toggleFilament(filament.id)}
                        className={`flex min-h-[42px] w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition ${
                          selected
                            ? 'border-indigo-500 bg-indigo-50 text-indigo-900 dark:border-indigo-500/70 dark:bg-indigo-500/15 dark:text-indigo-100'
                            : 'border-transparent bg-white text-slate-700 hover:border-slate-200 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-700'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className="h-4 w-4 shrink-0 rounded-full border border-black/15 dark:border-white/25"
                            style={{ backgroundColor: filament.colorHex }}
                          />
                          <div className="min-w-0">
                            <p className="truncate font-semibold">{filament.name}</p>
                            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {filament.material}
                              {filament.brand ? ` • ${filament.brand}` : ''} •{' '}
                              {formatSpools(filament.spoolCount)} spools
                            </p>
                          </div>
                        </div>
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                            selected
                              ? 'border-indigo-600 bg-indigo-600 text-white'
                              : 'border-slate-300 dark:border-slate-600'
                          }`}
                        >
                          {selected && <Check className="h-3.5 w-3.5" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="product-notes"
                className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
              >
                Notes (optional)
              </label>
              <textarea
                id="product-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Print time, nozzle size, STL source, or multicolor notes..."
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
          </div>

          {/* Footer Actions */}
          <div className="safe-bottom flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 pt-3.5 dark:border-slate-800 dark:bg-slate-950/60 sm:py-3.5">
            <div className="flex items-center gap-2">
              {isEditing && product && (
                <>
                  <button
                    type="button"
                    onClick={handleArchiveToggle}
                    disabled={submitting}
                    className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    {product.status === 'archived' ? (
                      <>
                        <RotateCcw className="h-3.5 w-3.5" />
                        Restore
                      </>
                    ) : (
                      <>
                        <Archive className="h-3.5 w-3.5" />
                        Archive
                      </>
                    )}
                  </button>

                  {product.status !== 'active' && (
                    <button
                      type="button"
                      onClick={handleDelete}
                      disabled={submitting}
                      className={`inline-flex h-11 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition ${
                        confirmDelete
                          ? 'bg-rose-600 text-white hover:bg-rose-700'
                          : 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
                      }`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {confirmDelete ? 'Confirm Delete' : 'Delete'}
                    </button>
                  )}
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="h-11 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !name.trim()}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {isEditing ? 'Save Changes' : 'Add Print'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

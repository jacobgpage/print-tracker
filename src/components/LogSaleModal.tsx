import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  X,
  Plus,
  Minus,
  Search,
  ShoppingBag,
  RotateCcw,
  Loader2,
  PackageOpen,
  Calendar,
  Pencil,
} from 'lucide-react';
import { logSale, updateSale } from '../lib/firestoreOps';
import { formatCurrency, resolveProductUnitCost, roundCurrency } from '../lib/format';
import type { Product, Sale, SaleItem } from '../types';

interface LogSaleModalProps {
  open: boolean;
  editingSale?: Sale | null;
  activeProducts: Product[];
  allProducts: Product[];
  avgSpoolCost: number;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

function toDateTimeLocalValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function LogSaleModal({
  open,
  editingSale = null,
  activeProducts,
  allProducts,
  avgSpoolCost,
  onClose,
  onSuccess,
  onError,
}: LogSaleModalProps) {
  const [search, setSearch] = useState('');
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [finalPriceInput, setFinalPriceInput] = useState('0.00');
  const [isCustomPrice, setIsCustomPrice] = useState(false);
  const [notes, setNotes] = useState('');
  const [saleDateInput, setSaleDateInput] = useState('');
  const [dateTouched, setDateTouched] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const isEditing = Boolean(editingSale);

  // Reset or hydrate form whenever modal opens
  useEffect(() => {
    if (!open) return;

    setSearch('');
    setSubmitting(false);
    setDateTouched(false);

    if (editingSale) {
      const nextQuantities: Record<string, number> = {};
      for (const item of editingSale.items) {
        nextQuantities[item.productId] = (nextQuantities[item.productId] ?? 0) + item.qty;
      }
      setQuantities(nextQuantities);
      setFinalPriceInput(editingSale.totalRevenue.toFixed(2));
      setIsCustomPrice(true);
      setNotes(editingSale.notes ?? '');
      const existingDate = editingSale.timestamp ? editingSale.timestamp.toDate() : new Date();
      setSaleDateInput(toDateTimeLocalValue(existingDate));
      setShowDetails(true);
    } else {
      setQuantities({});
      setFinalPriceInput('0.00');
      setIsCustomPrice(false);
      setNotes('');
      setSaleDateInput(toDateTimeLocalValue(new Date()));
      setShowDetails(false);
    }
  }, [open, editingSale]);

  // Preserve original cost snapshots when editing an existing sale
  const originalCostByProductId = useMemo(() => {
    const map = new Map<string, number>();
    if (editingSale) {
      for (const item of editingSale.items) {
        map.set(item.productId, item.unitCostSnapshot);
      }
    }
    return map;
  }, [editingSale]);

  // Build selectable list: all catalog products + any extra products referenced by editingSale
  const selectableProducts = useMemo(() => {
    const byId = new Map<string, Product>();
    for (const p of activeProducts) {
      byId.set(p.id, p);
    }

    if (editingSale) {
      const allById = new Map(allProducts.map((p) => [p.id, p]));
      for (const item of editingSale.items) {
        if (!byId.has(item.productId)) {
          const existing = allById.get(item.productId);
          if (existing) {
            byId.set(existing.id, existing);
          } else {
            // Fallback entry if the product doc was deleted in Firestore
            byId.set(item.productId, {
              id: item.productId,
              name: item.productName,
              status: 'archived',
              stockQty: 0,
              assemblyQty: 0,
              isPrinting: false,
              lowStockThreshold: 0,
              totalSold: item.qty,
              unitCost: item.unitCostSnapshot,
              defaultPrice: 0,
              requiredFilamentIds: [],
            });
          }
        }
      }
    }

    // Sort: In-stock (stockQty > 0) at top, ordered by popularity (totalSold desc), then name;
    // out-of-stock (stockQty <= 0) always at the bottom
    return Array.from(byId.values()).sort((a, b) => {
      const aInStock = (a.stockQty || 0) > 0 ? 1 : 0;
      const bInStock = (b.stockQty || 0) > 0 ? 1 : 0;
      if (bInStock !== aInStock) return bInStock - aInStock;
      const soldDiff = (b.totalSold || 0) - (a.totalSold || 0);
      if (soldDiff !== 0) return soldDiff;
      return a.name.localeCompare(b.name);
    });
  }, [activeProducts, allProducts, editingSale]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return selectableProducts;
    return selectableProducts.filter((p) => p.name.toLowerCase().includes(q));
  }, [selectableProducts, search]);

  const firstOutOfStockIndex = useMemo(
    () => filteredProducts.findIndex((p) => p.stockQty <= 0),
    [filteredProducts],
  );

  const selectedItems = useMemo<SaleItem[]>(() => {
    const list: SaleItem[] = [];
    for (const product of selectableProducts) {
      const qty = quantities[product.id] ?? 0;
      if (qty > 0) {
        const snapshotCost =
          originalCostByProductId.get(product.id) ??
          resolveProductUnitCost(product, avgSpoolCost);
        list.push({
          productId: product.id,
          productName: product.name,
          qty,
          unitCostSnapshot: snapshotCost,
        });
      }
    }
    return list;
  }, [selectableProducts, quantities, avgSpoolCost, originalCostByProductId]);

  const { suggestedTotal, totalCost, totalUnits } = useMemo(() => {
    let suggested = 0;
    let cost = 0;
    let units = 0;
    for (const product of selectableProducts) {
      const qty = quantities[product.id] ?? 0;
      if (qty > 0) {
        const effectiveCost =
          originalCostByProductId.get(product.id) ??
          resolveProductUnitCost(product, avgSpoolCost);
        suggested += product.defaultPrice * qty;
        cost += effectiveCost * qty;
        units += qty;
      }
    }
    return {
      suggestedTotal: roundCurrency(suggested),
      totalCost: roundCurrency(cost),
      totalUnits: units,
    };
  }, [selectableProducts, quantities, avgSpoolCost, originalCostByProductId]);

  // Keep Final Sale Price synced with suggestedTotal unless manually overridden
  useEffect(() => {
    if (!isCustomPrice) {
      setFinalPriceInput(suggestedTotal.toFixed(2));
    }
  }, [suggestedTotal, isCustomPrice]);

  if (!open) return null;

  const parsedFinalPrice = Number.parseFloat(finalPriceInput);
  const effectiveRevenue =
    Number.isFinite(parsedFinalPrice) && parsedFinalPrice >= 0 ? parsedFinalPrice : 0;
  const estProfit = roundCurrency(effectiveRevenue - totalCost);

  const updateQty = (productId: string, delta: number) => {
    setQuantities((prev) => {
      const next = Math.max(0, (prev[productId] ?? 0) + delta);
      if (next === 0) {
        const { [productId]: _removed, ...rest } = prev;
        return rest;
      }
      return { ...prev, [productId]: next };
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (selectedItems.length === 0 || submitting) return;
    if (!Number.isFinite(parsedFinalPrice) || parsedFinalPrice < 0) {
      onError('Please enter a valid final sale price.');
      return;
    }

    let parsedDate: Date | undefined;
    if (saleDateInput.trim() && (isEditing || dateTouched)) {
      const candidate = new Date(saleDateInput);
      if (Number.isNaN(candidate.getTime())) {
        onError('Please enter a valid sale date and time.');
        return;
      }
      parsedDate = candidate;
    }

    setSubmitting(true);
    try {
      if (editingSale) {
        const existingIds = new Set(allProducts.map((p) => p.id));
        await updateSale(
          editingSale,
          {
            items: selectedItems,
            totalRevenue: parsedFinalPrice,
            notes,
            saleDate: parsedDate,
          },
          existingIds,
        );
        onSuccess(
          `Updated sale: ${totalUnits} ${totalUnits === 1 ? 'unit' : 'units'} for ${formatCurrency(parsedFinalPrice)}`,
        );
      } else {
        await logSale({
          items: selectedItems,
          totalRevenue: parsedFinalPrice,
          notes,
          saleDate: parsedDate,
        });
        onSuccess(
          `Sale logged: ${totalUnits} ${totalUnits === 1 ? 'unit' : 'units'} for ${formatCurrency(parsedFinalPrice)}`,
        );
      }
      onClose();
    } catch (err) {
      console.error('Failed to save sale:', err);
      onError(err instanceof Error ? err.message : 'Failed to save sale.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="log-sale-title"
    >
      <div className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 sm:rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                isEditing
                  ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300'
                  : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
              }`}
            >
              {isEditing ? (
                <Pencil className="h-4 w-4" />
              ) : (
                <ShoppingBag className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2
                id="log-sale-title"
                className="text-base font-bold text-slate-900 dark:text-white"
              >
                {isEditing ? 'Edit Sale' : 'Log Sale'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isEditing
                  ? 'Modify items, final price, notes, or date — stock adjusts automatically'
                  : 'In-stock items shown first by popularity'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Search */}
        <div className="border-b border-slate-200 px-5 py-3 dark:border-slate-800">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search prints..."
              className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50 pl-10 pr-3.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:border-indigo-400"
            />
          </div>
        </div>

        {/* Product selector list */}
        <div className="flex-1 overflow-y-auto px-5 py-3">
          {selectableProducts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <PackageOpen className="mb-2 h-9 w-9 text-slate-400" />
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                No products in inventory yet
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Add a product in Inventory before logging sales.
              </p>
            </div>
          ) : filteredProducts.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No products match &ldquo;{search}&rdquo;.
            </p>
          ) : (
            <div className="space-y-2">
              {filteredProducts.map((product, index) => {
                const qty = quantities[product.id] ?? 0;
                const isSelected = qty > 0;
                const isOutOfStock = product.stockQty <= 0;
                const originalQty = editingSale
                  ? editingSale.items
                      .filter((i) => i.productId === product.id)
                      .reduce((sum, i) => sum + i.qty, 0)
                  : 0;
                const availableStock = product.stockQty + originalQty;
                const exceedsStock = qty > availableStock;
                const showInStockHeader = index === 0 && !isOutOfStock;
                const showOutOfStockDivider = index === firstOutOfStockIndex;

                return (
                  <div key={product.id}>
                    {showInStockHeader && (
                      <div className="mb-2 flex items-center justify-between px-0.5">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                          In Stock • Most Popular First
                        </span>
                      </div>
                    )}

                    {showOutOfStockDivider && (
                      <div className={`flex items-center gap-2 ${index === 0 ? 'mb-2' : 'my-3'}`}>
                        <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-rose-500 dark:text-rose-400">
                          Out of Stock
                        </span>
                        <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                      </div>
                    )}

                    <div
                      className={`flex items-center justify-between gap-3 rounded-xl border p-3 transition ${
                        isSelected
                          ? 'border-emerald-400 bg-emerald-50/70 dark:border-emerald-600/60 dark:bg-emerald-950/30'
                          : isOutOfStock
                            ? 'border-slate-200/80 bg-slate-50/80 opacity-75 dark:border-slate-800/80 dark:bg-slate-900/50'
                            : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => updateQty(product.id, 1)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {product.name}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            {formatCurrency(product.defaultPrice)}
                          </span>
                          <span>•</span>
                          <span
                            className={
                              product.stockQty <= 0
                                ? 'font-medium text-rose-600 dark:text-rose-400'
                                : exceedsStock
                                  ? 'font-medium text-amber-600 dark:text-amber-400'
                                  : 'font-medium text-emerald-600 dark:text-emerald-400'
                            }
                          >
                            Stock: {product.stockQty}
                            {exceedsStock ? ' (will go negative)' : ''}
                          </span>
                          <span>•</span>
                          <span>{product.totalSold} sold</span>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateQty(product.id, -1)}
                          disabled={qty === 0}
                          aria-label={`Decrease quantity for ${product.name}`}
                          className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 transition hover:bg-slate-100 active:scale-95 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="w-8 text-center text-base font-bold tabular-nums text-slate-900 dark:text-white">
                          {qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQty(product.id, 1)}
                          aria-label={`Increase quantity for ${product.name}`}
                          className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs transition hover:bg-indigo-700 active:scale-95"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Form: Pricing + Optional Date/Notes + Submit */}
        <form
          onSubmit={handleSubmit}
          className="safe-bottom space-y-2.5 border-t border-slate-200 bg-slate-50 px-4 pt-3 dark:border-slate-800 dark:bg-slate-950/60 sm:space-y-3 sm:px-5 sm:py-4"
        >
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label
                htmlFor="final-sale-price"
                className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
              >
                Final Sale Price ($)
              </label>
              <div className="flex items-center gap-2.5">
                {isCustomPrice && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsCustomPrice(false);
                      setFinalPriceInput(suggestedTotal.toFixed(2));
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset ({formatCurrency(suggestedTotal)})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowDetails((prev) => !prev)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  <Calendar className="h-3 w-3" />
                  {showDetails ? 'Hide Date/Note' : '+ Date / Note'}
                </button>
              </div>
            </div>
            <input
              id="final-sale-price"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              required
              value={finalPriceInput}
              onChange={(e) => {
                setIsCustomPrice(true);
                setFinalPriceInput(e.target.value);
              }}
              className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base font-bold tabular-nums text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>

          {showDetails && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="sale-date"
                  className="mb-1 flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
                >
                  <Calendar className="h-3.5 w-3.5" />
                  Sale Date &amp; Time
                </label>
                <input
                  id="sale-date"
                  type="datetime-local"
                  value={saleDateInput}
                  onChange={(e) => {
                    setDateTouched(true);
                    setSaleDateInput(e.target.value);
                  }}
                  className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label
                  htmlFor="sale-notes"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
                >
                  Notes (optional)
                </label>
                <input
                  id="sale-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. 3-for-$25 bundle, cash"
                  className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600 dark:text-slate-400">
              <span>
                Items: <strong className="text-slate-900 dark:text-white">{totalUnits}</strong>
              </span>
              <span>
                Suggested:{' '}
                <strong className="text-slate-900 dark:text-white">
                  {formatCurrency(suggestedTotal)}
                </strong>
              </span>
              <span>
                COGS:{' '}
                <strong className="text-slate-900 dark:text-white">
                  {formatCurrency(totalCost)}
                </strong>
              </span>
            </div>
            <span
              className={`font-bold ${
                estProfit >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              Profit: {formatCurrency(estProfit)}
            </span>
          </div>

          <button
            type="submit"
            disabled={selectedItems.length === 0 || submitting}
            className={`flex h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold text-white shadow-sm transition active:scale-[0.99] disabled:opacity-50 ${
              isEditing
                ? 'bg-indigo-600 hover:bg-indigo-700'
                : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {isEditing ? 'Saving changes...' : 'Recording sale...'}
              </>
            ) : (
              <>
                {isEditing ? (
                  <Pencil className="h-4 w-4" />
                ) : (
                  <ShoppingBag className="h-4 w-4" />
                )}
                {isEditing
                  ? `Save Changes (${formatCurrency(effectiveRevenue)})`
                  : `Complete Sale ${totalUnits > 0 ? `(${formatCurrency(effectiveRevenue)})` : ''}`}
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}

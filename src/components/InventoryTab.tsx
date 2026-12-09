import { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Plus,
  ShoppingBag,
  Pencil,
  Archive,
  RotateCcw,
  Package,
  ExternalLink,
  LayoutGrid,
  List,
  Printer,
  Send,
  Wrench,
  Check,
} from 'lucide-react';
import {
  adjustAssemblyQty,
  adjustProductStock,
  completeAssembly,
  setProductPrinting,
  setProductStatus,
} from '../lib/firestoreOps';
import {
  formatCurrency,
  formatGrams,
  resolveProductUnitCost,
  sanitizeExternalUrl,
} from '../lib/format';
import { FilamentChip } from './FilamentChip';
import { PrintInFarmModal } from './PrintInFarmModal';
import { QuickStockControl } from './QuickStockControl';
import {
  PRODUCT_STATUS_LABELS,
  type Filament,
  type Product,
  type ProductStatus,
} from '../types';

type InventoryStageFilter = 'all' | 'in_stock' | 'printing' | 'needs_assembly';
type ViewMode = 'card' | 'list';

const VIEW_STORAGE_KEY = 'myprinttracker-inventory-view';

function getInitialViewMode(): ViewMode {
  if (typeof window === 'undefined') return 'card';
  return window.localStorage.getItem(VIEW_STORAGE_KEY) === 'list' ? 'list' : 'card';
}

interface InventoryTabProps {
  activeProducts: Product[];
  archivedProducts: Product[];
  filamentsById: Map<string, Filament>;
  avgSpoolCost: number;
  onOpenLogSale: () => void;
  onAddProduct: () => void;
  onEditProduct: (product: Product) => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

const FILTER_LABELS: Record<InventoryStageFilter, string> = {
  all: 'All',
  in_stock: 'In-stock',
  printing: 'Printing',
  needs_assembly: 'Needs Assembly',
};

export function InventoryTab({
  activeProducts,
  archivedProducts,
  filamentsById,
  avgSpoolCost,
  onOpenLogSale,
  onAddProduct,
  onEditProduct,
  onSuccess,
  onError,
}: InventoryTabProps) {
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<InventoryStageFilter>('all');
  const [showArchived, setShowArchived] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>(getInitialViewMode);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [farmProduct, setFarmProduct] = useState<Product | null>(null);

  useEffect(() => {
    window.localStorage.setItem(VIEW_STORAGE_KEY, viewMode);
  }, [viewMode]);

  const { stageCounts, inventoryStats } = useMemo(() => {
    let in_stock = 0;
    let printing = 0;
    let needs_assembly = 0;
    let totalInStock = 0;
    let totalNeedsAssembly = 0;

    for (const p of activeProducts) {
      if (p.stockQty > 0) {
        in_stock += 1;
        totalInStock += p.stockQty;
      }
      if (p.isPrinting) printing += 1;
      if (p.assemblyQty > 0) {
        needs_assembly += 1;
        totalNeedsAssembly += p.assemblyQty;
      }
    }

    return {
      stageCounts: {
        all: activeProducts.length,
        in_stock,
        printing,
        needs_assembly,
      },
      inventoryStats: {
        totalInStock,
        totalNeedsAssembly,
        uniqueInStock: in_stock,
        totalModels: activeProducts.length,
      },
    };
  }, [activeProducts]);

  const visibleProducts = useMemo(() => {
    let source = showArchived ? archivedProducts : activeProducts;
    if (!showArchived) {
      if (stageFilter === 'in_stock') {
        source = source.filter((p) => p.stockQty > 0);
      } else if (stageFilter === 'printing') {
        source = source.filter((p) => p.isPrinting);
      } else if (stageFilter === 'needs_assembly') {
        source = source.filter((p) => p.assemblyQty > 0);
      }
    }
    const q = search.trim().toLowerCase();
    if (!q) return source;
    return source.filter((p) => {
      if (p.name.toLowerCase().includes(q)) return true;
      if (p.notes?.toLowerCase().includes(q)) return true;
      return p.requiredFilamentIds.some((fid) =>
        filamentsById.get(fid)?.name.toLowerCase().includes(q),
      );
    });
  }, [activeProducts, archivedProducts, showArchived, stageFilter, search, filamentsById]);

  const handleQuickStock = async (product: Product, delta: number) => {
    setBusyId(product.id);
    try {
      await adjustProductStock(product.id, delta, { clearPrinting: true });
      onSuccess(`Added +${delta} finished stock to "${product.name}"`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update stock.');
    } finally {
      setBusyId(null);
    }
  };

  const handleTogglePrinting = async (product: Product) => {
    setBusyId(product.id);
    try {
      const next = !product.isPrinting;
      await setProductPrinting(product.id, next);
      onSuccess(
        next ? `Marked "${product.name}" as Printing` : `Stopped printing "${product.name}"`,
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update printing status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAddPieces = async (product: Product) => {
    setBusyId(product.id);
    try {
      await adjustAssemblyQty(product.id, product.assemblyQty, 1, {
        clearPrinting: true,
      });
      onSuccess(`Added +1 piece for "${product.name}" to Assembly Queue`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to add pieces.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAssembleOne = async (product: Product) => {
    setBusyId(product.id);
    try {
      await completeAssembly(product.id, product.assemblyQty, 1);
      onSuccess(`Assembled 1× "${product.name}" → In-stock`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to complete assembly.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRestore = async (product: Product, nextStatus: ProductStatus) => {
    setBusyId(product.id);
    try {
      await setProductStatus(product.id, nextStatus);
      onSuccess(`Restored "${product.name}" to ${PRODUCT_STATUS_LABELS[nextStatus]}`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to restore product.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Inventory Summary Stats */}
      <section aria-label="Inventory summary" className="grid grid-cols-3 gap-2 sm:gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-4">
          <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 sm:text-xs">
            Total In Stock
          </span>
          <p className="mt-1 text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400 sm:text-2xl">
            {inventoryStats.totalInStock.toLocaleString()}
          </p>
          <span className="text-[11px] text-slate-400 dark:text-slate-500">
            finished units
          </span>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-4">
          <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 sm:text-xs">
            Needs Assembly
          </span>
          <p className="mt-1 text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400 sm:text-2xl">
            {inventoryStats.totalNeedsAssembly.toLocaleString()}
          </p>
          <span className="text-[11px] text-slate-400 dark:text-slate-500">
            total pieces
          </span>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-4">
          <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 sm:text-xs">
            Unique In Stock
          </span>
          <p className="mt-1 text-xl font-bold tabular-nums text-indigo-600 dark:text-indigo-400 sm:text-2xl">
            {inventoryStats.uniqueInStock.toLocaleString()}
          </p>
          <span className="text-[11px] text-slate-400 dark:text-slate-500">
            of {inventoryStats.totalModels} models
          </span>
        </div>
      </section>

      {/* Action Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search prints, notes, or filament colors..."
            className="h-12 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 text-sm text-slate-900 shadow-xs outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenLogSale}
            className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.98] sm:flex-none"
          >
            <ShoppingBag className="h-4 w-4" />
            Log Sale
          </button>

          <button
            type="button"
            onClick={onAddProduct}
            className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 active:scale-[0.98] sm:flex-none"
          >
            <Plus className="h-4 w-4" />
            Add Print
          </button>
        </div>
      </div>

      {/* Category Filter Pills + Archived Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {!showArchived ? (
          <div className="no-scrollbar flex max-w-full flex-nowrap gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            {(
              [
                { id: 'all', label: `All (${stageCounts.all})` },
                { id: 'in_stock', label: `In-stock (${stageCounts.in_stock})` },
                { id: 'printing', label: `Printing (${stageCounts.printing})` },
                {
                  id: 'needs_assembly',
                  label: `Needs Assembly (${stageCounts.needs_assembly})`,
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStageFilter(opt.id)}
                className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition ${
                  stageFilter === opt.id
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        ) : (
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Showing {visibleProducts.length} archived{' '}
            {visibleProducts.length === 1 ? 'product' : 'products'}
          </p>
        )}

        <div className="flex items-center gap-2">
          {archivedProducts.length > 0 && (
            <button
              type="button"
              onClick={() => setShowArchived((prev) => !prev)}
              className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
                showArchived
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              <Archive className="h-3.5 w-3.5" />
              {showArchived ? 'Back to Inventory' : `Archived (${archivedProducts.length})`}
            </button>
          )}

          {/* Card / List View Toggle */}
          <div
            className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
            role="group"
            aria-label="Inventory layout"
          >
            <button
              type="button"
              onClick={() => setViewMode('card')}
              aria-label="Card view"
              title="Card view"
              className={`flex h-9 w-9 items-center justify-center rounded-lg transition ${
                viewMode === 'card'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="List view"
              title="Condensed list view"
              className={`flex h-9 w-9 items-center justify-center rounded-lg transition ${
                viewMode === 'list'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Product Grid / Condensed List */}
      {visibleProducts.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-slate-700 dark:bg-slate-900">
          <Package className="mb-3 h-10 w-10 text-slate-400" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {search
              ? 'No matching products'
              : showArchived
                ? 'No archived products'
                : stageFilter !== 'all'
                  ? `No prints in "${FILTER_LABELS[stageFilter]}"`
                  : 'No products in inventory yet'}
          </h3>
          <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
            {search
              ? 'Try a different search keyword.'
              : stageFilter !== 'all'
                ? 'Move a print into this stage or switch the category filter above.'
                : 'Add your 3D prints with filament grams, price, and required filaments to start tracking inventory.'}
          </p>
          {!search && !showArchived && stageFilter === 'all' && (
            <button
              type="button"
              onClick={onAddProduct}
              className="mt-4 inline-flex h-11 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              Add First Print
            </button>
          )}
        </div>
      ) : viewMode === 'list' ? (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {visibleProducts.map((product) => {
              const isLow = product.stockQty <= product.lowStockThreshold;
              const isBusy = busyId === product.id;
              const effectiveCost = resolveProductUnitCost(product, avgSpoolCost);
              const safeModelUrl = sanitizeExternalUrl(product.modelUrl);

              return (
                <div
                  key={product.id}
                  className="flex items-center justify-between gap-2.5 px-3.5 py-2.5 transition hover:bg-slate-50/80 dark:hover:bg-slate-800/40 sm:px-4"
                >
                  {/* Name, Stage, Swatch Dots */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {product.name}
                      </span>
                      {safeModelUrl && (
                        <a
                          href={safeModelUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open model link for ${product.name}`}
                          className="shrink-0 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                      {product.isPrinting && (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-700 dark:border-sky-700/60 dark:bg-sky-950/60 dark:text-sky-300">
                          <Printer className="h-2.5 w-2.5" />
                          {product.printRun && product.printRun.totalPlates > 1
                            ? `Printing ${product.printRun.completedPlates.length}/${product.printRun.totalPlates}`
                            : 'Printing'}
                        </span>
                      )}
                      {product.assemblyQty > 0 && (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/60 dark:text-amber-300">
                          <Wrench className="h-2.5 w-2.5" />
                          {product.assemblyQty}
                        </span>
                      )}
                    </div>

                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                      <span
                        className={`font-semibold tabular-nums ${
                          isLow
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        Stock: {product.stockQty}
                      </span>
                      <span className="tabular-nums">{product.totalSold} sold</span>
                      <span className="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(product.defaultPrice)}
                      </span>
                      <span className="hidden tabular-nums sm:inline">
                        Cost: {formatCurrency(effectiveCost)}
                      </span>
                      {product.requiredFilamentIds.length > 0 && (
                        <span className="inline-flex items-center gap-1">
                          {product.requiredFilamentIds.slice(0, 5).map((fid) => {
                            const f = filamentsById.get(fid);
                            return (
                              <span
                                key={fid}
                                title={f ? f.name : 'Deleted filament'}
                                className="h-2.5 w-2.5 rounded-full border border-black/15 dark:border-white/25"
                                style={{ backgroundColor: f?.colorHex ?? '#94a3b8' }}
                              />
                            );
                          })}
                          {product.requiredFilamentIds.length > 5 && (
                            <span className="text-[10px] text-slate-400">
                              +{product.requiredFilamentIds.length - 5}
                            </span>
                          )}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Condensed Actions */}
                  <div className="flex shrink-0 items-center gap-1.5">
                    {product.status === 'archived' ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRestore(product, 'active')}
                        className="inline-flex h-9 items-center gap-1 rounded-lg bg-indigo-600 px-2.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Restore
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleQuickStock(product, 1)}
                        aria-label={`Add 1 stock to ${product.name}`}
                        className="h-9 min-w-[42px] rounded-lg border border-slate-300 bg-white px-2 text-xs font-bold text-slate-800 transition hover:bg-slate-100 active:scale-95 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                      >
                        +1
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onEditProduct(product)}
                      aria-label={`Edit ${product.name}`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {visibleProducts.map((product) => {
            const isLow = product.stockQty <= product.lowStockThreshold;
            const isBusy = busyId === product.id;
            const effectiveCost = resolveProductUnitCost(product, avgSpoolCost);
            const safeModelUrl = sanitizeExternalUrl(product.modelUrl);

            return (
              <div
                key={product.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
              >
                <div className="space-y-3">
                  {/* Top row: Name + Stage Badge + Link + Edit */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="truncate text-base font-bold text-slate-900 dark:text-white">
                          {product.name}
                        </h3>
                        {safeModelUrl && (
                          <a
                            href={safeModelUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open model link for ${product.name}`}
                            title="Open model page"
                            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                        {product.stockQty > 0 && product.status !== 'archived' && (
                          <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:border-emerald-700/60 dark:bg-emerald-950/60 dark:text-emerald-300">
                            In-stock
                          </span>
                        )}
                        {product.isPrinting && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-700 dark:border-sky-700/60 dark:bg-sky-950/60 dark:text-sky-300">
                            <Printer className="h-3 w-3" />
                            Printing
                          </span>
                        )}
                        {product.assemblyQty > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/60 dark:text-amber-300">
                            <Wrench className="h-3 w-3" />
                            {product.assemblyQty} to assemble
                          </span>
                        )}
                      </div>
                      {product.notes && (
                        <p className="mt-0.5 line-clamp-1 text-xs text-slate-500 dark:text-slate-400">
                          {product.notes}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onEditProduct(product)}
                      aria-label={`Edit ${product.name}`}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Stats row */}
                  <div className="grid grid-cols-4 gap-2 rounded-xl bg-slate-50 p-2.5 text-center dark:bg-slate-950/70">
                    <div>
                      <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Stock
                      </span>
                      <span
                        className={`text-base font-bold tabular-nums ${
                          isLow
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {product.stockQty}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Sold
                      </span>
                      <span className="text-base font-bold tabular-nums text-slate-900 dark:text-white">
                        {product.totalSold}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Cost
                      </span>
                      <span className="block text-sm font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                        {formatCurrency(effectiveCost)}
                      </span>
                      {product.filamentGrams !== undefined && (
                        <span className="block text-[10px] tabular-nums text-slate-400 dark:text-slate-500">
                          {formatGrams(product.filamentGrams)}
                        </span>
                      )}
                    </div>
                    <div>
                      <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Price
                      </span>
                      <span className="text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(product.defaultPrice)}
                      </span>
                    </div>
                  </div>

                  {/* Required Filament Swatches */}
                  {product.requiredFilamentIds.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {product.requiredFilamentIds.map((fid) => (
                        <FilamentChip key={fid} filament={filamentsById.get(fid)} />
                      ))}
                    </div>
                  )}

                  {/* Live Multi-State Production Controls */}
                  {product.status !== 'archived' && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleTogglePrinting(product)}
                        className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition active:scale-95 disabled:opacity-50 ${
                          product.isPrinting
                            ? 'border-sky-500 bg-sky-600 text-white hover:bg-sky-700'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-sky-600 dark:hover:bg-sky-950/60 dark:hover:text-sky-300'
                        }`}
                      >
                        <Printer className="h-3.5 w-3.5" />
                        {product.isPrinting ? 'Printing' : 'Start Printing'}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleAddPieces(product)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 active:scale-95 disabled:opacity-50 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-950"
                      >
                        <Wrench className="h-3.5 w-3.5" />
                        Pieces +1
                      </button>

                      {product.assemblyQty > 0 && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleAssembleOne(product)}
                          className="inline-flex h-9 items-center gap-1 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 active:scale-95 disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Assembled +1
                        </button>
                      )}

                      {product.printFarm?.projectId && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setFarmProduct(product)}
                          title="Send standardized print request to my3DPrints"
                          className="inline-flex h-9 items-center gap-1 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 active:scale-95 disabled:opacity-50"
                        >
                          <Send className="h-3.5 w-3.5" />
                          my3DPrints
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Quick Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  {product.status === 'archived' ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleRestore(product, 'active')}
                      className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
                    >
                      <RotateCcw className="h-4 w-4" />
                      Restore to Inventory
                    </button>
                  ) : (
                    <>
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Add stock:
                      </span>
                      <QuickStockControl
                        disabled={isBusy}
                        onAddStock={(qty) => void handleQuickStock(product, qty)}
                      />
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
      <PrintInFarmModal
        open={Boolean(farmProduct)}
        product={farmProduct}
        onClose={() => setFarmProduct(null)}
        onSuccess={onSuccess}
        onError={onError}
      />
    </div>
  );
}

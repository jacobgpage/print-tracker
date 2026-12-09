import { useEffect, useMemo, useState, type DragEvent } from 'react';
import {
  Plus,
  Sparkles,
  Pencil,
  ArrowRightCircle,
  CheckCircle2,
  AlertCircle,
  GripVertical,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  ExternalLink,
  Printer,
  Send,
  LayoutGrid,
  List,
} from 'lucide-react';
import { saveWishlistOrder, setProductPrinting, setProductStatus } from '../lib/firestoreOps';
import {
  formatCurrency,
  formatGrams,
  resolveProductUnitCost,
  sanitizeExternalUrl,
} from '../lib/format';
import { FilamentChip } from './FilamentChip';
import { PrintInFarmModal } from './PrintInFarmModal';
import {
  PRODUCT_STATUS_LABELS,
  type Filament,
  type Product,
  type ProductStatus,
} from '../types';

type WishlistFilter = 'all' | 'ready' | 'missing';
type ViewMode = 'card' | 'list';

const VIEW_STORAGE_KEY = 'myprinttracker-wishlist-view';

function getInitialViewMode(): ViewMode {
  if (typeof window === 'undefined') return 'card';
  return window.localStorage.getItem(VIEW_STORAGE_KEY) === 'list' ? 'list' : 'card';
}

interface WishlistTabProps {
  wishlistProducts: Product[];
  hasCustomWishlistOrder: boolean;
  filamentsById: Map<string, Filament>;
  avgSpoolCost: number;
  onAddWishlist: () => void;
  onEditProduct: (product: Product) => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export function WishlistTab({
  wishlistProducts,
  hasCustomWishlistOrder,
  filamentsById,
  avgSpoolCost,
  onAddWishlist,
  onEditProduct,
  onSuccess,
  onError,
}: WishlistTabProps) {
  const [filter, setFilter] = useState<WishlistFilter>('all');
  const [viewMode, setViewMode] = useState<ViewMode>(getInitialViewMode);
  const [movingId, setMovingId] = useState<string | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);
  const [farmProduct, setFarmProduct] = useState<Product | null>(null);

  useEffect(() => {
    window.localStorage.setItem(VIEW_STORAGE_KEY, viewMode);
  }, [viewMode]);

  const enrichedWishlist = useMemo(() => {
    return wishlistProducts.map((product) => {
      const missingCount = product.requiredFilamentIds.filter((fid) => {
        const f = filamentsById.get(fid);
        return !f || f.spoolCount <= 0;
      }).length;
      const isReady = missingCount === 0;
      return { product, isReady, missingCount };
    });
  }, [wishlistProducts, filamentsById]);

  const counts = useMemo(() => {
    let ready = 0;
    let missing = 0;
    for (const item of enrichedWishlist) {
      if (item.isReady) ready += 1;
      else missing += 1;
    }
    return { all: enrichedWishlist.length, ready, missing };
  }, [enrichedWishlist]);

  const filtered = useMemo(() => {
    if (filter === 'ready') return enrichedWishlist.filter((i) => i.isReady);
    if (filter === 'missing') return enrichedWishlist.filter((i) => !i.isReady);
    return enrichedWishlist;
  }, [enrichedWishlist, filter]);

  const canReorder = filter === 'all' && wishlistProducts.length > 1;

  const persistWishlistOrder = async (nextIds: string[], toastMsg?: string) => {
    setSavingOrder(true);
    try {
      await saveWishlistOrder(nextIds);
      if (toastMsg) onSuccess(toastMsg);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save wishlist order.');
    } finally {
      setSavingOrder(false);
    }
  };

  const handleMoveOrder = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= wishlistProducts.length) return;
    const ids = wishlistProducts.map((p) => p.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(targetIndex, 0, moved);
    await persistWishlistOrder(ids);
  };

  const handleResetOrder = async () => {
    await persistWishlistOrder([], 'Wishlist order reset');
  };

  const handleDragStart = (e: DragEvent<HTMLDivElement>, productId: string) => {
    setDraggedId(productId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', productId);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>, productId: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (draggedId && draggedId !== productId && dragOverId !== productId) {
      setDragOverId(productId);
    }
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>, targetId: string) => {
    e.preventDefault();
    const sourceId = draggedId || e.dataTransfer.getData('text/plain');
    setDraggedId(null);
    setDragOverId(null);

    if (!sourceId || sourceId === targetId) return;

    const ids = wishlistProducts.map((p) => p.id);
    const fromIndex = ids.indexOf(sourceId);
    const toIndex = ids.indexOf(targetId);
    if (fromIndex === -1 || toIndex === -1) return;

    const [moved] = ids.splice(fromIndex, 1);
    ids.splice(toIndex, 0, moved);
    await persistWishlistOrder(ids);
  };

  const handleDragEnd = () => {
    setDraggedId(null);
    setDragOverId(null);
  };

  const handleMoveToStage = async (product: Product, nextStatus: ProductStatus) => {
    setMovingId(product.id);
    try {
      if (nextStatus === 'printing') {
        await setProductPrinting(product.id, true, true);
        onSuccess(`Started printing "${product.name}"`);
      } else {
        await setProductStatus(product.id, nextStatus);
        onSuccess(`Moved "${product.name}" to ${PRODUCT_STATUS_LABELS[nextStatus]}`);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to move product.');
    } finally {
      setMovingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Filter Toggle */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          {(
            [
              { id: 'all', label: `All (${counts.all})` },
              { id: 'ready', label: `Ready to Print (${counts.ready})` },
              { id: 'missing', label: `Missing Filaments (${counts.missing})` },
            ] as const
          ).map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => setFilter(option.id)}
              className={`min-h-[40px] flex-1 rounded-lg px-3 text-xs font-semibold transition sm:flex-none ${
                filter === option.id
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {hasCustomWishlistOrder && wishlistProducts.length > 1 && (
            <button
              type="button"
              disabled={savingOrder}
              onClick={() => void handleResetOrder()}
              className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          )}

          {/* Card / List View Toggle */}
          <div
            className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
            role="group"
            aria-label="Wishlist layout"
          >
            <button
              type="button"
              onClick={() => setViewMode('card')}
              aria-label="Card view"
              title="Card view"
              className={`flex h-10 w-9 items-center justify-center rounded-lg transition ${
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
              className={`flex h-10 w-9 items-center justify-center rounded-lg transition ${
                viewMode === 'list'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <List className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={onAddWishlist}
            className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 active:scale-[0.98] sm:flex-none"
          >
            <Plus className="h-4 w-4" />
            Add Want-to-Print
          </button>
        </div>
      </div>

      {canReorder && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Drag items or tap the arrows to prioritize your wishlist queue. Newly added prints are
          placed at the end.
        </p>
      )}

      {/* Wishlist Queue: Grid or Condensed List */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-slate-700 dark:bg-slate-900">
          <Sparkles className="mb-3 h-10 w-10 text-slate-400" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {wishlistProducts.length === 0
              ? 'Your Want-to-Print list is empty'
              : 'No wishlist prints match this filter'}
          </h3>
          <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
            {wishlistProducts.length === 0
              ? 'Save upcoming 3D models and their required filaments to see what you can print right now.'
              : 'Switch the filter above to see your other saved models.'}
          </p>
        </div>
      ) : viewMode === 'list' ? (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {filtered.map(({ product, isReady, missingCount }, index) => {
              const isMoving = movingId === product.id;
              const safeModelUrl = sanitizeExternalUrl(product.modelUrl);
              const isDragging = draggedId === product.id;
              const isDragOver = dragOverId === product.id;

              return (
                <div
                  key={product.id}
                  draggable={canReorder}
                  onDragStart={(e) => canReorder && handleDragStart(e, product.id)}
                  onDragOver={(e) => canReorder && handleDragOver(e, product.id)}
                  onDrop={(e) => canReorder && void handleDrop(e, product.id)}
                  onDragEnd={handleDragEnd}
                  className={`flex flex-col gap-2 px-3.5 py-2.5 transition hover:bg-slate-50/80 dark:hover:bg-slate-800/40 sm:flex-row sm:items-center sm:justify-between sm:gap-2.5 sm:px-4 ${
                    isDragging ? 'opacity-40' : ''
                  } ${
                    isDragOver
                      ? 'bg-indigo-50/70 ring-2 ring-inset ring-indigo-500 dark:bg-indigo-950/40'
                      : ''
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    {canReorder && (
                      <div
                        className="hidden shrink-0 cursor-grab text-slate-400 active:cursor-grabbing dark:text-slate-500 sm:flex"
                        title="Drag to reorder"
                        aria-hidden="true"
                      >
                        <GripVertical className="h-4 w-4" />
                      </div>
                    )}
                    {canReorder && (
                      <span className="inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-slate-100 px-1 text-[11px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {index + 1}
                      </span>
                    )}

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
                      </div>

                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs">
                        {isReady ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="h-3 w-3" />
                            Ready
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-semibold text-rose-600 dark:text-rose-400">
                            <AlertCircle className="h-3 w-3" />
                            Missing {missingCount}
                          </span>
                        )}

                        {product.requiredFilamentIds.length > 0 && (
                          <span className="inline-flex items-center gap-1">
                            {product.requiredFilamentIds.slice(0, 6).map((fid) => {
                              const f = filamentsById.get(fid);
                              const inStock = Boolean(f && f.spoolCount > 0);
                              return (
                                <span
                                  key={fid}
                                  title={
                                    f
                                      ? `${f.name} (${inStock ? 'In stock' : 'Out of stock'})`
                                      : 'Deleted filament'
                                  }
                                  className={`h-2.5 w-2.5 rounded-full ring-2 ${
                                    inStock
                                      ? 'ring-emerald-400/80 dark:ring-emerald-500/70'
                                      : 'ring-rose-500/90'
                                  }`}
                                  style={{ backgroundColor: f?.colorHex ?? '#94a3b8' }}
                                />
                              );
                            })}
                            {product.requiredFilamentIds.length > 6 && (
                              <span className="text-[10px] text-slate-400">
                                +{product.requiredFilamentIds.length - 6}
                              </span>
                            )}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Condensed Actions */}
                  <div className="flex shrink-0 items-center gap-1">
                    {canReorder && (
                      <>
                        <button
                          type="button"
                          disabled={index === 0 || savingOrder}
                          onClick={() => void handleMoveOrder(index, -1)}
                          aria-label={`Move ${product.name} up`}
                          title="Move up"
                          className="flex h-9 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 transition hover:bg-slate-100 disabled:opacity-30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={index === wishlistProducts.length - 1 || savingOrder}
                          onClick={() => void handleMoveOrder(index, 1)}
                          aria-label={`Move ${product.name} down`}
                          title="Move down"
                          className="flex h-9 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 transition hover:bg-slate-100 disabled:opacity-30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      disabled={isMoving}
                      onClick={() => void handleMoveToStage(product, 'printing')}
                      aria-label={`Start printing ${product.name}`}
                      title="Start Printing"
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-200 bg-sky-50 text-sky-700 transition hover:bg-sky-100 disabled:opacity-50 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300"
                    >
                      <Printer className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditProduct(product)}
                      aria-label={`Edit ${product.name}`}
                      title="Edit"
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
          {filtered.map(({ product, isReady, missingCount }, index) => {
            const isMoving = movingId === product.id;
            const effectiveCost = resolveProductUnitCost(product, avgSpoolCost);
            const safeModelUrl = sanitizeExternalUrl(product.modelUrl);
            const isDragging = draggedId === product.id;
            const isDragOver = dragOverId === product.id;

            return (
              <div
                key={product.id}
                draggable={canReorder}
                onDragStart={(e) => canReorder && handleDragStart(e, product.id)}
                onDragOver={(e) => canReorder && handleDragOver(e, product.id)}
                onDrop={(e) => canReorder && void handleDrop(e, product.id)}
                onDragEnd={handleDragEnd}
                className={`flex flex-col justify-between gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition dark:border-slate-800 dark:bg-slate-900 ${
                  isDragging ? 'opacity-40' : ''
                } ${
                  isDragOver
                    ? 'bg-indigo-50/70 ring-2 ring-inset ring-indigo-500 dark:bg-indigo-950/40'
                    : ''
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2">
                      {canReorder && (
                        <div
                          className="mt-0.5 hidden shrink-0 cursor-grab text-slate-400 active:cursor-grabbing dark:text-slate-500 sm:flex"
                          title="Drag to reorder"
                          aria-hidden="true"
                        >
                          <GripVertical className="h-5 w-5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          {canReorder && (
                            <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-slate-100 px-1 text-[11px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {index + 1}
                            </span>
                          )}
                          <h3 className="text-base font-bold text-slate-900 dark:text-white">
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
                          {isReady ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                              <CheckCircle2 className="h-3 w-3" />
                              Ready
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-800 dark:bg-rose-500/20 dark:text-rose-300">
                              <AlertCircle className="h-3 w-3" />
                              Missing {missingCount}
                            </span>
                          )}
                        </div>

                        {(effectiveCost > 0 ||
                          product.defaultPrice > 0 ||
                          product.filamentGrams !== undefined) && (
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            {product.filamentGrams !== undefined && (
                              <>
                                <span className="font-medium text-slate-700 dark:text-slate-300">
                                  {formatGrams(product.filamentGrams)}
                                </span>
                                {' • '}
                              </>
                            )}
                            Est. Cost {formatCurrency(effectiveCost)} • Target Price{' '}
                            <strong className="text-slate-700 dark:text-slate-200">
                              {formatCurrency(product.defaultPrice)}
                            </strong>
                          </p>
                        )}

                        {product.notes && (
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            {product.notes}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {canReorder && (
                        <>
                          <button
                            type="button"
                            disabled={index === 0 || savingOrder}
                            onClick={() => void handleMoveOrder(index, -1)}
                            aria-label={`Move ${product.name} up`}
                            title="Move up"
                            className="flex h-10 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 transition hover:bg-slate-100 disabled:opacity-30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                          >
                            <ArrowUp className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={index === wishlistProducts.length - 1 || savingOrder}
                            onClick={() => void handleMoveOrder(index, 1)}
                            aria-label={`Move ${product.name} down`}
                            title="Move down"
                            className="flex h-10 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 transition hover:bg-slate-100 disabled:opacity-30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                          >
                            <ArrowDown className="h-4 w-4" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => onEditProduct(product)}
                        aria-label={`Edit ${product.name}`}
                        className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Color-coded Filament Chips (Green = in stock, Red = out/missing) */}
                  <div>
                    {product.requiredFilamentIds.length === 0 ? (
                      <span className="text-xs italic text-slate-400 dark:text-slate-500">
                        No specific filaments required
                      </span>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {product.requiredFilamentIds.map((fid) => (
                          <FilamentChip
                            key={fid}
                            filament={filamentsById.get(fid)}
                            statusColored
                            size="md"
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Quick Move Actions */}
                <div className={`grid gap-2 ${product.printFarm?.projectId ? 'grid-cols-3' : 'grid-cols-2'}`}>
                  {product.printFarm?.projectId && (
                    <button
                      type="button"
                      disabled={isMoving}
                      onClick={() => setFarmProduct(product)}
                      className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 active:scale-[0.99] disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                      my3DPrints
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isMoving}
                    onClick={() => void handleMoveToStage(product, 'printing')}
                    className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 text-xs font-semibold text-sky-700 transition hover:bg-sky-100 active:scale-[0.99] disabled:opacity-50 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300 dark:hover:bg-sky-500/25"
                  >
                    <Printer className="h-4 w-4" />
                    Start Printing
                  </button>
                  <button
                    type="button"
                    disabled={isMoving}
                    onClick={() => void handleMoveToStage(product, 'active')}
                    className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 active:scale-[0.99] disabled:opacity-50 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
                  >
                    <ArrowRightCircle className="h-4 w-4" />
                    Move to In-stock
                  </button>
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

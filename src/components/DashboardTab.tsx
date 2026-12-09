import { useState, type DragEvent, type TouchEvent } from 'react';
import {
  DollarSign,
  TrendingUp,
  Receipt,
  PackageCheck,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Loader2,
  ShoppingBag,
  GripVertical,
  ArrowDownWideNarrow,
  Pencil,
  ExternalLink,
  Printer,
  Send,
  Wrench,
  PackagePlus,
} from 'lucide-react';
import {
  adjustAssemblyQty,
  adjustProductStock,
  saveRestockQueueOrder,
  setProductPrinting,
  undoSale,
} from '../lib/firestoreOps';
import {
  formatCurrency,
  formatSaleDate,
  roundCurrency,
  sanitizeExternalUrl,
} from '../lib/format';
import { FilamentChip } from './FilamentChip';
import { DailySalesChart } from './DailySalesChart';
import { PrintQueueSection } from './PrintQueueSection';
import { AssemblyQueueSection } from './AssemblyQueueSection';
import { PrintInFarmModal } from './PrintInFarmModal';
import {
  QuantityPromptModal,
  type QuantityPromptMode,
} from './QuantityPromptModal';
import type { Filament, Product, Sale, SummaryStats } from '../types';

interface DashboardTabProps {
  summary: SummaryStats;
  restockQueue: Product[];
  hasCustomRestockOrder: boolean;
  printQueue: Product[];
  hasCustomPrintOrder: boolean;
  assemblyQueue: Product[];
  hasCustomAssemblyOrder: boolean;
  sales: Sale[];
  products: Product[];
  filamentsById: Map<string, Filament>;
  onOpenLogSale: () => void;
  onEditSale: (sale: Sale) => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export function DashboardTab({
  summary,
  restockQueue,
  hasCustomRestockOrder,
  printQueue,
  hasCustomPrintOrder,
  assemblyQueue,
  hasCustomAssemblyOrder,
  sales,
  products,
  filamentsById,
  onOpenLogSale,
  onEditSale,
  onSuccess,
  onError,
}: DashboardTabProps) {
  const [salesExpanded, setSalesExpanded] = useState(true);
  const [confirmUndoId, setConfirmUndoId] = useState<string | null>(null);
  const [undoingId, setUndoingId] = useState<string | null>(null);
  const [busyStockId, setBusyStockId] = useState<string | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);
  const [qtyPrompt, setQtyPrompt] = useState<{
    open: boolean;
    mode: QuantityPromptMode;
    product: Product | null;
  }>({ open: false, mode: 'stock', product: null });
  const [farmProduct, setFarmProduct] = useState<Product | null>(null);

  const netProfit = roundCurrency(summary.totalRevenue - summary.totalCost);
  const profitMargin =
    summary.totalRevenue > 0 ? Math.round((netProfit / summary.totalRevenue) * 100) : 0;

  const persistQueueOrder = async (nextIds: string[], toastMsg?: string) => {
    setSavingOrder(true);
    try {
      await saveRestockQueueOrder(nextIds);
      if (toastMsg) onSuccess(toastMsg);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save queue order.');
    } finally {
      setSavingOrder(false);
    }
  };

  const reorderRestockIds = async (sourceId: string, targetId: string) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    const ids = restockQueue.map((p) => p.id);
    const fromIndex = ids.indexOf(sourceId);
    const toIndex = ids.indexOf(targetId);
    if (fromIndex === -1 || toIndex === -1) return;

    const [moved] = ids.splice(fromIndex, 1);
    ids.splice(toIndex, 0, moved);
    await persistQueueOrder(ids);
  };

  const handleResetOrder = async () => {
    await persistQueueOrder([], 'Queue reset to Top Sellers order');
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
    await reorderRestockIds(sourceId, targetId);
  };

  const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    if (!draggedId) return;
    const touch = e.touches[0];
    if (!touch) return;
    const el = document.elementFromPoint(touch.clientX, touch.clientY);
    const row = el?.closest<HTMLElement>('[data-restock-row-id]');
    const targetId = row?.dataset.restockRowId ?? null;
    if (targetId && targetId !== draggedId) {
      setDragOverId(targetId);
    }
  };

  const handleTouchEnd = () => {
    const sourceId = draggedId;
    const targetId = dragOverId;
    setDraggedId(null);
    setDragOverId(null);
    if (sourceId && targetId) {
      void reorderRestockIds(sourceId, targetId);
    }
  };

  const handleDragEnd = () => {
    setDraggedId(null);
    setDragOverId(null);
  };

  const handleConfirmQtyPrompt = async (qty: number) => {
    const product = qtyPrompt.product;
    if (!product) return;

    setBusyStockId(product.id);
    try {
      if (qtyPrompt.mode === 'assembly') {
        await adjustAssemblyQty(product.id, product.assemblyQty, qty, {
          clearPrinting: true,
        });
        onSuccess(`Moved ${qty}× "${product.name}" to Assembly Queue`);
      } else {
        await adjustProductStock(product.id, qty, { clearPrinting: true });
        onSuccess(`Added +${qty} finished stock to "${product.name}"`);
      }
      setQtyPrompt((prev) => ({ ...prev, open: false }));
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : qtyPrompt.mode === 'assembly'
            ? 'Failed to move to assembly queue.'
            : 'Failed to update stock.',
      );
    } finally {
      setBusyStockId(null);
    }
  };

  const handleMoveToPrintQueue = async (product: Product) => {
    setBusyStockId(product.id);
    try {
      await setProductPrinting(product.id, true);
      onSuccess(`Moved "${product.name}" to Priority Print Queue`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to move to print queue.');
    } finally {
      setBusyStockId(null);
    }
  };

  const handleUndoSale = async (sale: Sale) => {
    if (confirmUndoId !== sale.id) {
      setConfirmUndoId(sale.id);
      return;
    }

    setUndoingId(sale.id);
    try {
      const existingIds = new Set(products.map((p) => p.id));
      await undoSale(sale, existingIds);
      setConfirmUndoId(null);
      onSuccess(`Undid sale (${formatCurrency(sale.totalRevenue)})`);
    } catch (err) {
      console.error('Failed to undo sale:', err);
      onError(err instanceof Error ? err.message : 'Failed to undo sale.');
    } finally {
      setUndoingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <section aria-label="Sales performance overview">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Total Revenue
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
                <DollarSign className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2.5 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
              {formatCurrency(summary.totalRevenue)}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Total Cost (COGS)
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <Receipt className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2.5 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
              {formatCurrency(summary.totalCost)}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Net Profit
              </span>
              <span
                className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                  netProfit >= 0
                    ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400'
                    : 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400'
                }`}
              >
                <TrendingUp className="h-4 w-4" />
              </span>
            </div>
            <p
              className={`mt-2.5 text-2xl font-bold tabular-nums ${
                netProfit >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {formatCurrency(netProfit)}
            </p>
            {summary.totalRevenue > 0 && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {profitMargin}% margin
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Units Sold
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
                <PackageCheck className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2.5 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
              {summary.totalUnitsSold.toLocaleString()}
            </p>
          </div>
        </div>
      </section>

      {/* Daily Units Sold Chart */}
      <DailySalesChart sales={sales} />

      {/* Priority Restock Queue */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Priority Restock Queue
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {hasCustomRestockOrder
                ? 'Custom manual order — drag handle to reprioritize'
                : 'Low-stock prints not yet in Print or Assembly queues — drag handle to reorder'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {hasCustomRestockOrder && restockQueue.length > 1 && (
              <button
                type="button"
                disabled={savingOrder}
                onClick={handleResetOrder}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <ArrowDownWideNarrow className="h-3.5 w-3.5" />
                Reset to Top Sellers
              </button>
            )}
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold ${
                restockQueue.length > 0
                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                  : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
              }`}
            >
              {restockQueue.length} {restockQueue.length === 1 ? 'item' : 'items'}
            </span>
          </div>
        </div>

        {restockQueue.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-5 py-10 text-center">
            <CheckCircle2 className="mb-2 h-9 w-9 text-emerald-500" />
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              All active prints are stocked!
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Items will appear here automatically when stock drops to or below their threshold.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {restockQueue.map((product, index) => {
              const missingFilaments = product.requiredFilamentIds
                .map((fid) => ({ id: fid, filament: filamentsById.get(fid) }))
                .filter((entry) => !entry.filament || entry.filament.spoolCount <= 0);
              const allFilamentsInStock = missingFilaments.length === 0;
              const isBusy = busyStockId === product.id;
              const isDragging = draggedId === product.id;
              const isDragOver = dragOverId === product.id;
              const canReorder = restockQueue.length > 1;
              const safeModelUrl = sanitizeExternalUrl(product.modelUrl);

              return (
                <div
                  key={product.id}
                  data-restock-row-id={product.id}
                  draggable={canReorder}
                  onDragStart={(e) => handleDragStart(e, product.id)}
                  onDragOver={(e) => handleDragOver(e, product.id)}
                  onDrop={(e) => void handleDrop(e, product.id)}
                  onDragEnd={handleDragEnd}
                  className={`flex flex-col gap-3 px-4 py-4 transition sm:flex-row sm:items-center sm:justify-between sm:px-5 ${
                    isDragging ? 'opacity-40' : ''
                  } ${
                    isDragOver
                      ? 'bg-indigo-50/70 ring-2 ring-inset ring-indigo-500 dark:bg-indigo-950/40'
                      : ''
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    {canReorder && (
                      <div
                        onTouchStart={() => setDraggedId(product.id)}
                        onTouchMove={handleTouchMove}
                        onTouchEnd={handleTouchEnd}
                        className="mt-0.5 flex shrink-0 touch-none cursor-grab rounded-lg p-1 text-slate-400 active:cursor-grabbing dark:text-slate-500"
                        title="Drag to reorder"
                        aria-label={`Drag ${product.name} to reorder`}
                      >
                        <GripVertical className="h-5 w-5" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {index + 1}
                        </span>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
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
                        {product.isPrinting && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-700 dark:border-sky-700/60 dark:bg-sky-950/60 dark:text-sky-300">
                            <Printer className="h-3 w-3" />
                            {product.printRun && product.printRun.totalPlates > 1
                              ? `Printing · ${product.printRun.completedPlates.length}/${product.printRun.totalPlates} plates`
                              : 'Printing'}
                          </span>
                        )}
                        {product.assemblyQty > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/60 dark:text-amber-300">
                            <Wrench className="h-3 w-3" />
                            {product.assemblyQty} to assemble
                          </span>
                        )}
                        <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                          Stock: {product.stockQty}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {product.totalSold} sold
                        </span>
                      </div>

                      {/* Filament Availability Badge */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {allFilamentsInStock ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:border-emerald-700/60 dark:bg-emerald-950/60 dark:text-emerald-300">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            All filaments in stock
                          </span>
                        ) : (
                          <>
                            <span className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 dark:border-rose-700/60 dark:bg-rose-950/60 dark:text-rose-300">
                              <AlertTriangle className="h-3.5 w-3.5" />
                              Missing:
                            </span>
                            {missingFilaments.map((entry) => (
                              <FilamentChip
                                key={entry.id}
                                filament={entry.filament}
                                statusColored
                              />
                            ))}
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Restock Queue Actions */}
                  <div className="flex flex-wrap shrink-0 items-center gap-2 sm:justify-end">
                    {product.printFarm?.projectId && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setFarmProduct(product)}
                        title="Send standardized print request to my3DPrints"
                        className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 active:scale-95 disabled:opacity-50 sm:flex-none"
                      >
                        <Send className="h-3.5 w-3.5" />
                        my3DPrints
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleMoveToPrintQueue(product)}
                      className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 px-3 text-xs font-bold text-sky-700 transition hover:bg-sky-100 active:scale-95 disabled:opacity-50 dark:border-sky-700/60 dark:bg-sky-950/50 dark:text-sky-300 dark:hover:bg-sky-950 sm:flex-none"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      To Print
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        setQtyPrompt({ open: true, mode: 'assembly', product })
                      }
                      className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 text-xs font-bold text-amber-800 transition hover:bg-amber-100 active:scale-95 disabled:opacity-50 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-950 sm:flex-none"
                    >
                      <Wrench className="h-3.5 w-3.5" />
                      To Assembly
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        setQtyPrompt({ open: true, mode: 'stock', product })
                      }
                      className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700 active:scale-95 disabled:opacity-50 sm:flex-none"
                    >
                      <PackagePlus className="h-3.5 w-3.5" />
                      Add Stock
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Priority Print Queue */}
      <PrintQueueSection
        printQueue={printQueue}
        hasCustomPrintOrder={hasCustomPrintOrder}
        filamentsById={filamentsById}
        busyId={busyStockId}
        onPromptAssembly={(product) =>
          setQtyPrompt({ open: true, mode: 'assembly', product })
        }
        onPromptStock={(product) =>
          setQtyPrompt({ open: true, mode: 'stock', product })
        }
        onSuccess={onSuccess}
        onError={onError}
      />

      {/* Priority Assembly Queue */}
      <AssemblyQueueSection
        assemblyQueue={assemblyQueue}
        hasCustomAssemblyOrder={hasCustomAssemblyOrder}
        onSuccess={onSuccess}
        onError={onError}
      />

      {/* Recent Sales (Collapsible) */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <button
          type="button"
          onClick={() => setSalesExpanded((prev) => !prev)}
          className="flex w-full items-center justify-between px-5 py-4 text-left"
        >
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Recent Sales ({sales.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Edit items/dates or undo any transaction
            </p>
          </div>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {salesExpanded ? (
              <ChevronUp className="h-5 w-5" />
            ) : (
              <ChevronDown className="h-5 w-5" />
            )}
          </span>
        </button>

        {salesExpanded && (
          <div className="border-t border-slate-200 dark:border-slate-800">
            {sales.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-5 py-10 text-center">
                <ShoppingBag className="mb-2 h-8 w-8 text-slate-400" />
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  No sales recorded yet
                </p>
                <button
                  type="button"
                  onClick={onOpenLogSale}
                  className="mt-3 inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <ShoppingBag className="h-4 w-4" />
                  Log First Sale
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {sales.map((sale) => {
                  const saleProfit = roundCurrency(sale.totalRevenue - sale.totalCost);
                  const isConfirming = confirmUndoId === sale.id;
                  const isUndoing = undoingId === sale.id;

                  return (
                    <div
                      key={sale.id}
                      className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <span className="text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                            {formatCurrency(sale.totalRevenue)}
                          </span>
                          <span className="text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                            +{formatCurrency(saleProfit)} profit
                          </span>
                          <span className="text-xs text-slate-400">•</span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {formatSaleDate(sale.timestamp)}
                          </span>
                        </div>

                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                          {sale.items
                            .map((item) => `${item.qty}× ${item.productName}`)
                            .join(', ')}
                        </p>

                        {sale.notes && (
                          <p className="mt-0.5 text-xs italic text-slate-500 dark:text-slate-400">
                            &ldquo;{sale.notes}&rdquo;
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {!isConfirming && (
                          <button
                            type="button"
                            disabled={isUndoing}
                            onClick={() => onEditSale(sale)}
                            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/60 dark:hover:text-indigo-300"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </button>
                        )}
                        {isConfirming && (
                          <button
                            type="button"
                            disabled={isUndoing}
                            onClick={() => setConfirmUndoId(null)}
                            className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                          >
                            Cancel
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isUndoing}
                          onClick={() => handleUndoSale(sale)}
                          className={`inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition disabled:opacity-50 ${
                            isConfirming
                              ? 'bg-rose-600 text-white hover:bg-rose-700'
                              : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-rose-700 dark:hover:bg-rose-950/60 dark:hover:text-rose-300'
                          }`}
                        >
                          {isUndoing ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RotateCcw className="h-3.5 w-3.5" />
                          )}
                          {isConfirming ? 'Confirm Undo' : 'Undo'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>
      <QuantityPromptModal
        open={qtyPrompt.open}
        mode={qtyPrompt.mode}
        product={qtyPrompt.product}
        submitting={Boolean(qtyPrompt.product && busyStockId === qtyPrompt.product.id)}
        onClose={() => setQtyPrompt((prev) => ({ ...prev, open: false }))}
        onConfirm={handleConfirmQtyPrompt}
      />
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

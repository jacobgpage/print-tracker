import { useState, type DragEvent, type TouchEvent } from 'react';
import {
  Printer,
  CheckCircle2,
  GripVertical,
  RotateCcw,
  ExternalLink,
  Wrench,
  PackagePlus,
  X,
  AlertTriangle,
} from 'lucide-react';
import { savePrintQueueOrder, setProductPrinting } from '../lib/firestoreOps';
import { sanitizeExternalUrl } from '../lib/format';
import { FilamentChip } from './FilamentChip';
import type { Filament, Product } from '../types';

interface PrintQueueSectionProps {
  printQueue: Product[];
  hasCustomPrintOrder: boolean;
  filamentsById: Map<string, Filament>;
  busyId: string | null;
  onPromptAssembly: (product: Product) => void;
  onPromptStock: (product: Product) => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export function PrintQueueSection({
  printQueue,
  hasCustomPrintOrder,
  filamentsById,
  busyId,
  onPromptAssembly,
  onPromptStock,
  onSuccess,
  onError,
}: PrintQueueSectionProps) {
  const [localBusyId, setLocalBusyId] = useState<string | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);

  const persistOrder = async (nextIds: string[], toastMsg?: string) => {
    setSavingOrder(true);
    try {
      await savePrintQueueOrder(nextIds);
      if (toastMsg) onSuccess(toastMsg);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save print queue order.');
    } finally {
      setSavingOrder(false);
    }
  };

  const reorderIds = async (sourceId: string, targetId: string) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    const ids = printQueue.map((p) => p.id);
    const fromIndex = ids.indexOf(sourceId);
    const toIndex = ids.indexOf(targetId);
    if (fromIndex === -1 || toIndex === -1) return;
    const [moved] = ids.splice(fromIndex, 1);
    ids.splice(toIndex, 0, moved);
    await persistOrder(ids);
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
    await reorderIds(sourceId, targetId);
  };

  const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    if (!draggedId) return;
    const touch = e.touches[0];
    if (!touch) return;
    const el = document.elementFromPoint(touch.clientX, touch.clientY);
    const row = el?.closest<HTMLElement>('[data-print-row-id]');
    const targetId = row?.dataset.printRowId ?? null;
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
      void reorderIds(sourceId, targetId);
    }
  };

  const handleRemoveFromPrintQueue = async (product: Product) => {
    setLocalBusyId(product.id);
    try {
      await setProductPrinting(product.id, false);
      onSuccess(`Removed "${product.name}" from Print Queue`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update print queue.');
    } finally {
      setLocalBusyId(null);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400">
            <Printer className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Priority Print Queue
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Prints currently queued or on the printer — drag handle to reorder
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {hasCustomPrintOrder && printQueue.length > 1 && (
            <button
              type="button"
              disabled={savingOrder}
              onClick={() => void persistOrder([], 'Print queue order reset')}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Order
            </button>
          )}
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold ${
              printQueue.length > 0
                ? 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            {printQueue.length} {printQueue.length === 1 ? 'item' : 'items'}
          </span>
        </div>
      </div>

      {printQueue.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-5 py-9 text-center">
          <Printer className="mb-2 h-8 w-8 text-slate-300 dark:text-slate-600" />
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            Print queue is empty
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Tap <strong>To Print</strong> on a Restock Queue, Inventory, or Wishlist item to add it
            here.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {printQueue.map((product, index) => {
            const isBusy = busyId === product.id || localBusyId === product.id;
            const isDragging = draggedId === product.id;
            const isDragOver = dragOverId === product.id;
            const canReorder = printQueue.length > 1;
            const safeModelUrl = sanitizeExternalUrl(product.modelUrl);
            const missingFilaments = product.requiredFilamentIds
              .map((fid) => ({ id: fid, filament: filamentsById.get(fid) }))
              .filter((entry) => !entry.filament || entry.filament.spoolCount <= 0);

            return (
              <div
                key={product.id}
                data-print-row-id={product.id}
                draggable={canReorder}
                onDragStart={(e) => canReorder && handleDragStart(e, product.id)}
                onDragOver={(e) => canReorder && handleDragOver(e, product.id)}
                onDrop={(e) => canReorder && void handleDrop(e, product.id)}
                onDragEnd={() => {
                  setDraggedId(null);
                  setDragOverId(null);
                }}
                className={`flex flex-col gap-3 px-4 py-3.5 transition sm:flex-row sm:items-center sm:justify-between sm:px-5 ${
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

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-sky-100 text-xs font-bold text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">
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
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                      {product.printRun && product.printRun.totalPlates > 1 && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-700 dark:border-sky-700/60 dark:bg-sky-950/60 dark:text-sky-300">
                          <Printer className="h-3 w-3" />
                          {product.printRun.completedPlates.length}/{product.printRun.totalPlates} plates done
                        </span>
                      )}
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        In-stock: {product.stockQty}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {missingFilaments.length === 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:border-emerald-700/60 dark:bg-emerald-950/60 dark:text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" />
                          Filaments ready
                        </span>
                      ) : (
                        <>
                          <span className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:border-rose-700/60 dark:bg-rose-950/60 dark:text-rose-300">
                            <AlertTriangle className="h-3 w-3" />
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

                {/* Actions */}
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onPromptAssembly(product)}
                    className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 text-xs font-bold text-amber-800 transition hover:bg-amber-100 active:scale-95 disabled:opacity-50 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-950 sm:flex-none"
                  >
                    <Wrench className="h-3.5 w-3.5" />
                    To Assembly
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onPromptStock(product)}
                    className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700 active:scale-95 disabled:opacity-50 sm:flex-none"
                  >
                    <PackagePlus className="h-3.5 w-3.5" />
                    Add Stock
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleRemoveFromPrintQueue(product)}
                    aria-label={`Remove ${product.name} from Print Queue`}
                    title="Remove from Print Queue"
                    className="flex h-11 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

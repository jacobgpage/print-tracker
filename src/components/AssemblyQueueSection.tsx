import { useState, type DragEvent, type TouchEvent } from 'react';
import {
  Wrench,
  CheckCircle2,
  GripVertical,
  RotateCcw,
  ExternalLink,
  Plus,
  Check,
} from 'lucide-react';
import {
  adjustAssemblyQty,
  completeAssembly,
  saveAssemblyQueueOrder,
} from '../lib/firestoreOps';
import { sanitizeExternalUrl } from '../lib/format';
import type { Product } from '../types';

interface AssemblyQueueSectionProps {
  assemblyQueue: Product[];
  hasCustomAssemblyOrder: boolean;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export function AssemblyQueueSection({
  assemblyQueue,
  hasCustomAssemblyOrder,
  onSuccess,
  onError,
}: AssemblyQueueSectionProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);

  const totalPieces = assemblyQueue.reduce((sum, p) => sum + p.assemblyQty, 0);

  const persistOrder = async (nextIds: string[], toastMsg?: string) => {
    setSavingOrder(true);
    try {
      await saveAssemblyQueueOrder(nextIds);
      if (toastMsg) onSuccess(toastMsg);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save assembly order.');
    } finally {
      setSavingOrder(false);
    }
  };

  const reorderIds = async (sourceId: string, targetId: string) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    const ids = assemblyQueue.map((p) => p.id);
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
    const row = el?.closest<HTMLElement>('[data-assembly-row-id]');
    const targetId = row?.dataset.assemblyRowId ?? null;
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

  const handleAssemble = async (product: Product, count: number) => {
    setBusyId(product.id);
    try {
      await completeAssembly(product.id, product.assemblyQty, count);
      onSuccess(`Assembled ${count}× "${product.name}" → moved to In-stock`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to complete assembly.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAddPiece = async (product: Product) => {
    setBusyId(product.id);
    try {
      await adjustAssemblyQty(product.id, product.assemblyQty, 1);
      onSuccess(`Added +1 unassembled set to "${product.name}"`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to add pieces.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
            <Wrench className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Priority Assembly Queue
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Printed pieces waiting to be assembled — drag handle to reorder
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {hasCustomAssemblyOrder && assemblyQueue.length > 1 && (
            <button
              type="button"
              disabled={savingOrder}
              onClick={() => void persistOrder([], 'Assembly queue order reset')}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Order
            </button>
          )}
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold ${
              totalPieces > 0
                ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
            }`}
          >
            {totalPieces} {totalPieces === 1 ? 'piece' : 'pieces'}
          </span>
        </div>
      </div>

      {assemblyQueue.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-5 py-9 text-center">
          <CheckCircle2 className="mb-2 h-8 w-8 text-emerald-500" />
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            Nothing waiting for assembly
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Tap <strong>To Assembly</strong> on any print when a multi-part plate finishes printing.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {assemblyQueue.map((product, index) => {
            const isBusy = busyId === product.id;
            const isDragging = draggedId === product.id;
            const isDragOver = dragOverId === product.id;
            const canReorder = assemblyQueue.length > 1;
            const safeModelUrl = sanitizeExternalUrl(product.modelUrl);

            return (
              <div
                key={product.id}
                data-assembly-row-id={product.id}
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
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  {canReorder && (
                    <div
                      onTouchStart={() => setDraggedId(product.id)}
                      onTouchMove={handleTouchMove}
                      onTouchEnd={handleTouchEnd}
                      className="flex shrink-0 touch-none cursor-grab rounded-lg p-1 text-slate-400 active:cursor-grabbing dark:text-slate-500"
                      title="Drag to reorder"
                      aria-label={`Drag ${product.name} to reorder`}
                    >
                      <GripVertical className="h-5 w-5" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-amber-100 text-xs font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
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
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                        <Wrench className="h-3 w-3" />
                        {product.assemblyQty} to assemble
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        In-stock: {product.stockQty}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-1 items-center gap-1.5 sm:flex-none">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleAddPiece(product)}
                    title="Add another unassembled set"
                    className="inline-flex h-11 items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-95 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Piece
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleAssemble(product, 1)}
                    className="inline-flex h-11 flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 active:scale-95 disabled:opacity-50 sm:flex-none"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Assembled +1
                  </button>

                  {product.assemblyQty > 1 && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleAssemble(product, product.assemblyQty)}
                      className="inline-flex h-11 items-center rounded-xl border border-emerald-300 bg-emerald-50 px-2.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100 active:scale-95 disabled:opacity-50 dark:border-emerald-700/70 dark:bg-emerald-950/60 dark:text-emerald-300"
                    >
                      All ({product.assemblyQty})
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

import { useEffect, useState, type FormEvent } from 'react';
import { X, Minus, Plus, Wrench, PackagePlus, Loader2 } from 'lucide-react';
import type { Product } from '../types';

export type QuantityPromptMode = 'assembly' | 'stock';

interface QuantityPromptModalProps {
  open: boolean;
  mode: QuantityPromptMode;
  product: Product | null;
  submitting: boolean;
  onClose: () => void;
  onConfirm: (qty: number) => Promise<void>;
}

const QUICK_PRESETS = [1, 2, 3, 5, 10];

export function QuantityPromptModal({
  open,
  mode,
  product,
  submitting,
  onClose,
  onConfirm,
}: QuantityPromptModalProps) {
  const [qtyInput, setQtyInput] = useState('1');

  useEffect(() => {
    if (open) {
      setQtyInput('1');
    }
  }, [open, product, mode]);

  if (!open || !product) return null;

  const isAssembly = mode === 'assembly';
  const parsedQty = Number.parseInt(qtyInput, 10);
  const validQty = Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : 0;

  const stepQty = (delta: number) => {
    const next = Math.max(1, (validQty || 1) + delta);
    setQtyInput(String(next));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (validQty <= 0 || submitting) return;
    await onConfirm(validQty);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qty-prompt-title"
    >
      <div className="w-full max-w-sm overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 sm:rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                isAssembly
                  ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
                  : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300'
              }`}
            >
              {isAssembly ? (
                <Wrench className="h-4 w-4" />
              ) : (
                <PackagePlus className="h-4 w-4" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="qty-prompt-title"
                className="text-base font-bold text-slate-900 dark:text-white"
              >
                {isAssembly ? 'Move to Assembly' : 'Add to Inventory'}
              </h2>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                {product.name}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={(e) => void handleSubmit(e)} className="safe-bottom space-y-4 px-5 pt-5 sm:pb-5">
          <div>
            <label
              htmlFor="prompt-qty-input"
              className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
            >
              {isAssembly
                ? 'How many printed sets need assembly?'
                : 'How many finished units to add to stock?'}
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={validQty <= 1 || submitting}
                onClick={() => stepQty(-1)}
                aria-label="Decrease quantity"
                className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 transition hover:bg-slate-100 active:scale-95 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Minus className="h-4 w-4" />
              </button>
              <input
                id="prompt-qty-input"
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                autoFocus
                required
                value={qtyInput}
                onChange={(e) => setQtyInput(e.target.value)}
                className="h-12 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 text-center text-xl font-bold tabular-nums text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:bg-slate-900"
              />
              <button
                type="button"
                disabled={submitting}
                onClick={() => stepQty(1)}
                aria-label="Increase quantity"
                className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 transition hover:bg-slate-100 active:scale-95 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            {/* Quick Presets */}
            <div className="mt-2.5 flex items-center justify-between gap-1.5">
              {QUICK_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setQtyInput(String(preset))}
                  className={`h-9 flex-1 rounded-lg border text-xs font-bold tabular-nums transition ${
                    validQty === preset
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="h-11 flex-1 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={validQty <= 0 || submitting}
              className={`inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-bold text-white shadow-xs transition active:scale-[0.99] disabled:opacity-50 ${
                isAssembly
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-indigo-600 hover:bg-indigo-700'
              }`}
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isAssembly ? `Move ${validQty || ''}` : `Add ${validQty || ''}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

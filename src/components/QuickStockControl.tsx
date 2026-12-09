import { useState, type FormEvent } from 'react';
import { Check, Hash, X } from 'lucide-react';

interface QuickStockControlProps {
  disabled?: boolean;
  onAddStock: (qty: number) => void;
}

export function QuickStockControl({ disabled = false, onAddStock }: QuickStockControlProps) {
  const [customOpen, setCustomOpen] = useState(false);
  const [qtyInput, setQtyInput] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseInt(qtyInput, 10);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    onAddStock(parsed);
    setQtyInput('');
    setCustomOpen(false);
  };

  if (customOpen) {
    return (
      <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
        <input
          type="number"
          inputMode="numeric"
          min="1"
          step="1"
          autoFocus
          value={qtyInput}
          onChange={(e) => setQtyInput(e.target.value)}
          placeholder="Qty"
          aria-label="Custom stock quantity to add"
          className="h-11 w-20 rounded-xl border border-indigo-400 bg-white px-2.5 text-center text-sm font-bold tabular-nums text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500/25 dark:border-indigo-500 dark:bg-slate-900 dark:text-white"
        />
        <button
          type="submit"
          disabled={disabled || !qtyInput.trim() || (Number.parseInt(qtyInput, 10) || 0) <= 0}
          aria-label="Confirm add stock quantity"
          className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs transition hover:bg-emerald-700 active:scale-95 disabled:opacity-45"
        >
          <Check className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            setCustomOpen(false);
            setQtyInput('');
          }}
          aria-label="Cancel custom quantity"
          className="flex h-11 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
        >
          <X className="h-4 w-4" />
        </button>
      </form>
    );
  }

  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        disabled={disabled}
        onClick={() => onAddStock(1)}
        className="h-11 min-w-[48px] rounded-xl border border-slate-300 bg-white px-2.5 text-sm font-bold text-slate-800 transition hover:bg-slate-100 active:scale-95 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
      >
        +1
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onAddStock(5)}
        className="h-11 min-w-[48px] rounded-xl bg-indigo-600 px-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-indigo-700 active:scale-95 disabled:opacity-50"
      >
        +5
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setCustomOpen(true)}
        title="Add custom quantity"
        aria-label="Add custom stock quantity"
        className="inline-flex h-11 items-center gap-1 rounded-xl border border-slate-300 bg-slate-50 px-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 active:scale-95 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
      >
        <Hash className="h-3.5 w-3.5" />
        Qty
      </button>
    </div>
  );
}

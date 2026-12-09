import { useEffect, useState, type FormEvent } from 'react';
import { Layers, Loader2, Printer, Send, Sparkles, X } from 'lucide-react';
import { sendPrintRequestToFarm } from '../lib/firestoreOps';
import type { Product } from '../types';

interface PrintInFarmModalProps {
  open: boolean;
  product: Product | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

const TARGET_PRINTERS = [
  { id: 'auto', label: 'Auto (Smart Planner picks best printer & window)' },
  { id: 'p3c', label: 'Bambu P3C' },
  { id: 'x2d', label: 'Bambu X2D' },
  { id: 'a1', label: 'Bambu A1' },
];

export function PrintInFarmModal({
  open,
  product,
  onClose,
  onSuccess,
  onError,
}: PrintInFarmModalProps) {
  const [copies, setCopies] = useState(1);
  const [targetPrinter, setTargetPrinter] = useState('auto');
  const [priority, setPriority] = useState<'normal' | 'urgent'>('normal');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !product) return;
    setCopies(Math.max(1, product.printFarm?.defaultCopies ?? 1));
    setTargetPrinter('auto');
    setPriority('normal');
    setSubmitting(false);
  }, [open, product]);

  if (!open || !product || !product.printFarm?.projectId) return null;

  const pf = product.printFarm;
  const plateIndices = pf.plateIndices && pf.plateIndices.length > 0 ? pf.plateIndices : [1];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await sendPrintRequestToFarm({
        productId: product.id,
        productName: product.name,
        projectId: pf.projectId,
        plateIndices,
        copies: Math.max(1, Math.round(copies)),
        targetPrinter,
        priority,
      });
      onSuccess(
        `Sent "${product.name}" (×${copies}) to my3DPrints${targetPrinter === 'auto' ? ' Smart Planner' : ` (${targetPrinter.toUpperCase()})`}!`,
      );
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to send print request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
              <Printer className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Print in my3DPrints
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Standardized print dispatch to your local farm
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
            <div className="text-sm font-bold text-slate-900 dark:text-white">{product.name}</div>
            <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Layers className="h-3.5 w-3.5 text-emerald-500" />
              <span>
                {pf.projectName || 'Linked .3mf'} • {plateIndices.length}{' '}
                {plateIndices.length === 1 ? 'plate' : 'plates'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Copies / Sets
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={copies}
                onChange={(e) => setCopies(Math.max(1, Number(e.target.value) || 1))}
                className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Priority
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {(['normal', 'urgent'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPriority(p)}
                    className={`h-10 rounded-xl border text-xs font-bold capitalize transition ${
                      priority === p
                        ? p === 'urgent'
                          ? 'border-rose-500 bg-rose-500/15 text-rose-600 dark:text-rose-300'
                          : 'border-indigo-500 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                        : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Target Printer
            </label>
            <select
              value={targetPrinter}
              onChange={(e) => setTargetPrinter(e.target.value)}
              className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              {TARGET_PRINTERS.map((tp) => (
                <option key={tp.id} value={tp.id}>
                  {tp.label}
                </option>
              ))}
            </select>
          </div>

          <p className="flex items-start gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
            As plates finish in my3DPrints, progress syncs back here automatically and moves the finished print into Needs Assembly.
          </p>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              Send to my3DPrints
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

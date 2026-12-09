import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  increment,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from './firebase';
import { roundCurrency } from './format';
import type { FilamentInput, PrintRequestInput, ProductInput, ProductStatus, Sale, SaleItem } from '../types';

function requireDb() {
  if (!db) {
    throw new Error('Firebase is not configured. Check your VITE_FIREBASE_* environment variables.');
  }
  return db;
}

function cleanOptionalString(value?: string): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

// ---------- Settings ----------

export async function saveAvgSpoolCost(avgSpoolCost: number): Promise<void> {
  const firestore = requireDb();
  const safeCost = Math.max(0, roundCurrency(avgSpoolCost));
  await setDoc(
    doc(firestore, 'settings', 'pricing'),
    { avgSpoolCost: safeCost },
    { merge: true },
  );
}

export async function saveRestockQueueOrder(productIds: string[]): Promise<void> {
  const firestore = requireDb();
  const deduped = Array.from(new Set(productIds));
  await setDoc(
    doc(firestore, 'settings', 'queue'),
    { order: deduped },
    { merge: true },
  );
}

export async function saveWishlistOrder(productIds: string[]): Promise<void> {
  const firestore = requireDb();
  const deduped = Array.from(new Set(productIds));
  await setDoc(
    doc(firestore, 'settings', 'queue'),
    { wishlistOrder: deduped },
    { merge: true },
  );
}

export async function saveAssemblyQueueOrder(productIds: string[]): Promise<void> {
  const firestore = requireDb();
  const deduped = Array.from(new Set(productIds));
  await setDoc(
    doc(firestore, 'settings', 'queue'),
    { assemblyOrder: deduped },
    { merge: true },
  );
}

export async function savePrintQueueOrder(productIds: string[]): Promise<void> {
  const firestore = requireDb();
  const deduped = Array.from(new Set(productIds));
  await setDoc(
    doc(firestore, 'settings', 'queue'),
    { printOrder: deduped },
    { merge: true },
  );
}

// ---------- Filaments ----------

export async function createFilament(input: FilamentInput): Promise<string> {
  const firestore = requireDb();
  const brand = cleanOptionalString(input.brand);
  const reorderUrl = cleanOptionalString(input.reorderUrl);

  const docRef = await addDoc(collection(firestore, 'filaments'), {
    name: input.name.trim(),
    material: input.material.trim(),
    colorHex: input.colorHex.trim() || '#6366f1',
    spoolCount: Math.max(0, Math.round(input.spoolCount * 10) / 10),
    ...(brand ? { brand } : {}),
    ...(reorderUrl ? { reorderUrl } : {}),
  });

  return docRef.id;
}

export async function updateFilament(id: string, input: FilamentInput): Promise<void> {
  const firestore = requireDb();
  const brand = cleanOptionalString(input.brand);
  const reorderUrl = cleanOptionalString(input.reorderUrl);

  await updateDoc(doc(firestore, 'filaments', id), {
    name: input.name.trim(),
    material: input.material.trim(),
    colorHex: input.colorHex.trim() || '#6366f1',
    spoolCount: Math.max(0, Math.round(input.spoolCount * 10) / 10),
    brand: brand ?? deleteField(),
    reorderUrl: reorderUrl ?? deleteField(),
  });
}

export async function adjustFilamentSpools(
  id: string,
  currentCount: number,
  delta: number,
): Promise<void> {
  const firestore = requireDb();
  const nextCount = Math.max(0, Math.round((currentCount + delta) * 10) / 10);
  await updateDoc(doc(firestore, 'filaments', id), {
    spoolCount: nextCount,
  });
}

export async function deleteFilament(id: string): Promise<void> {
  const firestore = requireDb();
  await deleteDoc(doc(firestore, 'filaments', id));
}

// ---------- Products ----------

export async function createProduct(input: ProductInput): Promise<void> {
  const firestore = requireDb();
  const notes = cleanOptionalString(input.notes);
  const modelUrl = cleanOptionalString(input.modelUrl);
  const hasGrams =
    typeof input.filamentGrams === 'number' &&
    Number.isFinite(input.filamentGrams) &&
    input.filamentGrams >= 0;

  await addDoc(collection(firestore, 'products'), {
    name: input.name.trim(),
    status: input.status,
    stockQty: Math.max(0, Math.round(input.stockQty)),
    assemblyQty: Math.max(0, Math.round(input.assemblyQty ?? 0)),
    isPrinting: Boolean(input.isPrinting),
    lowStockThreshold: Math.max(0, Math.round(input.lowStockThreshold)),
    totalSold: Math.max(0, Math.round(input.totalSold)),
    unitCost: Math.max(0, roundCurrency(input.unitCost)),
    defaultPrice: Math.max(0, roundCurrency(input.defaultPrice)),
    requiredFilamentIds: Array.from(new Set(input.requiredFilamentIds)),
    useCustomCost: Boolean(input.useCustomCost),
    createdAt: input.createdAt ?? Date.now(),
    ...(hasGrams ? { filamentGrams: Math.round(input.filamentGrams! * 10) / 10 } : {}),
    ...(modelUrl ? { modelUrl } : {}),
    ...(notes ? { notes } : {}),
  });
}

export async function updateProduct(id: string, input: ProductInput): Promise<void> {
  const firestore = requireDb();
  const notes = cleanOptionalString(input.notes);
  const modelUrl = cleanOptionalString(input.modelUrl);
  const hasGrams =
    typeof input.filamentGrams === 'number' &&
    Number.isFinite(input.filamentGrams) &&
    input.filamentGrams >= 0;

  await updateDoc(doc(firestore, 'products', id), {
    name: input.name.trim(),
    status: input.status,
    stockQty: Math.max(0, Math.round(input.stockQty)),
    assemblyQty: Math.max(0, Math.round(input.assemblyQty ?? 0)),
    isPrinting: Boolean(input.isPrinting),
    lowStockThreshold: Math.max(0, Math.round(input.lowStockThreshold)),
    totalSold: Math.max(0, Math.round(input.totalSold)),
    unitCost: Math.max(0, roundCurrency(input.unitCost)),
    defaultPrice: Math.max(0, roundCurrency(input.defaultPrice)),
    requiredFilamentIds: Array.from(new Set(input.requiredFilamentIds)),
    useCustomCost: Boolean(input.useCustomCost),
    filamentGrams: hasGrams ? Math.round(input.filamentGrams! * 10) / 10 : deleteField(),
    modelUrl: modelUrl ?? deleteField(),
    notes: notes ?? deleteField(),
  });
}

export async function adjustProductStock(
  id: string,
  delta: number,
  options?: { clearPrinting?: boolean },
): Promise<void> {
  const firestore = requireDb();
  await updateDoc(doc(firestore, 'products', id), {
    stockQty: increment(delta),
    ...(options?.clearPrinting ? { isPrinting: false, status: 'active' } : {}),
  });
}

export async function setProductPrinting(
  id: string,
  isPrinting: boolean,
  promoteToActive = false,
): Promise<void> {
  const firestore = requireDb();
  await updateDoc(doc(firestore, 'products', id), {
    isPrinting,
    ...(promoteToActive ? { status: 'active' } : {}),
  });
}

export async function adjustAssemblyQty(
  id: string,
  currentAssemblyQty: number,
  delta: number,
  options?: { clearPrinting?: boolean },
): Promise<void> {
  const firestore = requireDb();
  const nextQty = Math.max(0, Math.round(currentAssemblyQty + delta));
  await updateDoc(doc(firestore, 'products', id), {
    assemblyQty: nextQty,
    ...(options?.clearPrinting ? { isPrinting: false, status: 'active' } : {}),
  });
}

export async function completeAssembly(
  id: string,
  currentAssemblyQty: number,
  qtyToAssemble: number,
): Promise<void> {
  const firestore = requireDb();
  const count = Math.min(Math.max(0, Math.round(qtyToAssemble)), Math.max(0, currentAssemblyQty));
  if (count <= 0) return;

  await updateDoc(doc(firestore, 'products', id), {
    assemblyQty: Math.max(0, currentAssemblyQty - count),
    stockQty: increment(count),
    status: 'active',
  });
}

export async function setProductStatus(id: string, status: ProductStatus): Promise<void> {
  const firestore = requireDb();
  await updateDoc(doc(firestore, 'products', id), {
    status,
  });
}

export async function deleteProduct(id: string): Promise<void> {
  const firestore = requireDb();
  await deleteDoc(doc(firestore, 'products', id));
}

// ---------- Sales & Summary (Atomic Batches) ----------

export interface LogSalePayload {
  items: SaleItem[];
  totalRevenue: number;
  notes?: string;
  saleDate?: Date;
}

export async function logSale(payload: LogSalePayload): Promise<void> {
  const firestore = requireDb();
  if (payload.items.length === 0) {
    throw new Error('Select at least one product to log a sale.');
  }

  const totalRevenue = Math.max(0, roundCurrency(payload.totalRevenue));
  const totalCost = roundCurrency(
    payload.items.reduce((sum, item) => sum + item.qty * item.unitCostSnapshot, 0),
  );
  const totalUnitsSold = payload.items.reduce((sum, item) => sum + item.qty, 0);

  const batch = writeBatch(firestore);

  // 1. Create /sales document with unitCostSnapshot on each item
  const saleRef = doc(collection(firestore, 'sales'));
  const saleData: Record<string, unknown> = {
    timestamp: payload.saleDate ? Timestamp.fromDate(payload.saleDate) : serverTimestamp(),
    totalRevenue,
    totalCost,
    items: payload.items.map((item) => ({
      productId: item.productId,
      productName: item.productName,
      qty: item.qty,
      unitCostSnapshot: roundCurrency(item.unitCostSnapshot),
    })),
  };

  const notes = cleanOptionalString(payload.notes);
  if (notes) {
    saleData.notes = notes;
  }

  batch.set(saleRef, saleData);

  // 2. Decrement stockQty and increment totalSold on each sold product
  for (const item of payload.items) {
    const productRef = doc(firestore, 'products', item.productId);
    batch.update(productRef, {
      stockQty: increment(-item.qty),
      totalSold: increment(item.qty),
    });
  }

  // 3. Increment stats/summary atomically with { merge: true }
  const summaryRef = doc(firestore, 'stats', 'summary');
  batch.set(
    summaryRef,
    {
      totalRevenue: increment(totalRevenue),
      totalCost: increment(totalCost),
      totalUnitsSold: increment(totalUnitsSold),
    },
    { merge: true },
  );

  await batch.commit();
}

export async function updateSale(
  originalSale: Sale,
  payload: LogSalePayload,
  existingProductIds: Set<string>,
): Promise<void> {
  const firestore = requireDb();
  if (payload.items.length === 0) {
    throw new Error('A sale must include at least one item. Use Undo Sale to delete it.');
  }

  const nextTotalRevenue = Math.max(0, roundCurrency(payload.totalRevenue));
  const nextTotalCost = roundCurrency(
    payload.items.reduce((sum, item) => sum + item.qty * item.unitCostSnapshot, 0),
  );
  const nextTotalUnits = payload.items.reduce((sum, item) => sum + item.qty, 0);
  const prevTotalUnits = originalSale.items.reduce((sum, item) => sum + item.qty, 0);

  const oldQtyMap = new Map<string, number>();
  for (const item of originalSale.items) {
    oldQtyMap.set(item.productId, (oldQtyMap.get(item.productId) ?? 0) + item.qty);
  }

  const newQtyMap = new Map<string, number>();
  for (const item of payload.items) {
    newQtyMap.set(item.productId, (newQtyMap.get(item.productId) ?? 0) + item.qty);
  }

  const allProductIds = new Set([...oldQtyMap.keys(), ...newQtyMap.keys()]);
  const batch = writeBatch(firestore);

  // 1. Update /sales document
  const notes = cleanOptionalString(payload.notes);
  batch.update(doc(firestore, 'sales', originalSale.id), {
    ...(payload.saleDate ? { timestamp: Timestamp.fromDate(payload.saleDate) } : {}),
    totalRevenue: nextTotalRevenue,
    totalCost: nextTotalCost,
    items: payload.items.map((item) => ({
      productId: item.productId,
      productName: item.productName,
      qty: item.qty,
      unitCostSnapshot: roundCurrency(item.unitCostSnapshot),
    })),
    notes: notes ?? deleteField(),
  });

  // 2. Apply exact net stockQty and totalSold diffs to affected products
  for (const productId of allProductIds) {
    const qtyDelta = (newQtyMap.get(productId) ?? 0) - (oldQtyMap.get(productId) ?? 0);
    if (qtyDelta !== 0 && existingProductIds.has(productId)) {
      batch.update(doc(firestore, 'products', productId), {
        stockQty: increment(-qtyDelta),
        totalSold: increment(qtyDelta),
      });
    }
  }

  // 3. Apply exact net summary diffs
  const revenueDelta = roundCurrency(nextTotalRevenue - originalSale.totalRevenue);
  const costDelta = roundCurrency(nextTotalCost - originalSale.totalCost);
  const unitsDelta = nextTotalUnits - prevTotalUnits;

  if (revenueDelta !== 0 || costDelta !== 0 || unitsDelta !== 0) {
    batch.set(
      doc(firestore, 'stats', 'summary'),
      {
        totalRevenue: increment(revenueDelta),
        totalCost: increment(costDelta),
        totalUnitsSold: increment(unitsDelta),
      },
      { merge: true },
    );
  }

  await batch.commit();
}

export async function undoSale(sale: Sale, existingProductIds: Set<string>): Promise<void> {
  const firestore = requireDb();
  const totalUnitsSold = sale.items.reduce((sum, item) => sum + item.qty, 0);

  const batch = writeBatch(firestore);

  // 1. Delete the sale document
  batch.delete(doc(firestore, 'sales', sale.id));

  // 2. Restore stockQty and decrement totalSold for products that still exist
  for (const item of sale.items) {
    if (existingProductIds.has(item.productId)) {
      const productRef = doc(firestore, 'products', item.productId);
      batch.update(productRef, {
        stockQty: increment(item.qty),
        totalSold: increment(-item.qty),
      });
    }
  }

  // 3. Reverse stats/summary totals atomically
  const summaryRef = doc(firestore, 'stats', 'summary');
  batch.set(
    summaryRef,
    {
      totalRevenue: increment(-roundCurrency(sale.totalRevenue)),
      totalCost: increment(-roundCurrency(sale.totalCost)),
      totalUnitsSold: increment(-totalUnitsSold),
    },
    { merge: true },
  );

  await batch.commit();
}

// ---------- Standardized Print Bridge (myPrintTracker -> my3DPrints) ----------

export async function sendPrintRequestToFarm(input: PrintRequestInput): Promise<string> {
  const firestore = requireDb();
  const docRef = await addDoc(collection(firestore, 'print_requests'), {
    productId: input.productId,
    productName: input.productName.trim(),
    projectId: input.projectId,
    plateIndices: input.plateIndices.length > 0 ? input.plateIndices : [1],
    copies: Math.max(1, Math.round(input.copies || 1)),
    targetPrinter: input.targetPrinter || 'auto',
    priority: input.priority === 'urgent' ? 'urgent' : 'normal',
    status: 'pending',
    requestedBy: 'myPrintTracker',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...(input.note?.trim() ? { note: input.note.trim() } : {}),
  });
  return docRef.id;
}

import type { Timestamp } from 'firebase/firestore';

export type ProductStatus =
  | 'active'
  | 'wishlist'
  | 'printing'
  | 'needs_assembly'
  | 'archived';

export const PRODUCT_STATUS_LABELS: Record<ProductStatus, string> = {
  active: 'In-stock',
  wishlist: 'Wishlisted',
  printing: 'Printing',
  needs_assembly: 'Needs Assembly',
  archived: 'Archived',
};

export interface Filament {
  id: string;
  name: string;
  brand?: string;
  material: string;
  colorHex: string;
  spoolCount: number;
  reorderUrl?: string;
}

export type FilamentInput = Omit<Filament, 'id'>;

export interface ProductPrintFarmLink {
  projectId: string;
  projectSha256?: string;
  projectName?: string;
  plateIndices?: number[];
  requiresAssembly?: boolean;
  defaultCopies?: number;
  maxBatchCopies?: number;
  spacingMm?: number;
  preferredPrinters?: string[];
}

export interface ProductPrintRun {
  runId: string;
  copies: number;
  totalPlates: number;
  plateIndices: number[];
  completedPlates: number[];
  activePlates: number[];
  failedPlates: number[];
  status: string;
  updatedAt?: number;
}

export interface PrintRequestInput {
  productId: string;
  productName: string;
  projectId: string;
  plateIndices: number[];
  copies: number;
  targetPrinter: string; // 'auto' | 'p3c' | 'x2d' | 'a1' | printerId
  priority: 'normal' | 'urgent';
  note?: string;
}

export interface Product {
  id: string;
  name: string;
  status: ProductStatus;
  stockQty: number;
  assemblyQty: number;
  isPrinting: boolean;
  lowStockThreshold: number;
  totalSold: number;
  filamentGrams?: number;
  useCustomCost?: boolean;
  unitCost: number;
  defaultPrice: number;
  requiredFilamentIds: string[];
  modelUrl?: string;
  createdAt?: number;
  notes?: string;
  printFarm?: ProductPrintFarmLink;
  printRun?: ProductPrintRun;
}

export type ProductInput = Omit<Product, 'id'>;

export interface PricingSettings {
  avgSpoolCost: number;
}

export interface SaleItem {
  productId: string;
  productName: string;
  qty: number;
  unitCostSnapshot: number;
}

export interface Sale {
  id: string;
  timestamp: Timestamp | null;
  totalRevenue: number;
  totalCost: number;
  notes?: string;
  items: SaleItem[];
}

export interface SummaryStats {
  totalRevenue: number;
  totalCost: number;
  totalUnitsSold: number;
}

export interface ShoppingListEntry {
  filament: Filament;
  neededBy: Array<{
    id: string;
    name: string;
    source: 'restock' | 'wishlist';
  }>;
}

export type TabId = 'dashboard' | 'inventory' | 'wishlist' | 'filaments';

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'error' | 'info';
}

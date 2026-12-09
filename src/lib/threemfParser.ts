import type { Filament } from '../types';

export interface DetectedThreeMfFilament {
  key: string;
  suggestedName: string;
  material: string;
  brand?: string;
  colorHex: string;
  usedGrams?: number;
  matchedFilamentId?: string;
  matchedFilamentName?: string;
}

export interface ParsedThreeMfResult {
  name?: string;
  totalGrams?: number;
  plateCount: number;
  isSliced: boolean;
  filaments: DetectedThreeMfFilament[];
}

interface ZipEntry {
  name: string;
  compressionMethod: number;
  compressedSize: number;
  localHeaderOffset: number;
}

const textDecoder = new TextDecoder('utf-8');

function normalizeHexColor(raw?: string): string {
  if (!raw) return '#6366f1';
  const cleaned = raw.trim();
  const match = cleaned.match(/^#?([0-9a-fA-F]{6})(?:[0-9a-fA-F]{2})?$/);
  if (!match) return '#6366f1';
  return `#${match[1].toLowerCase()}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = normalizeHexColor(hex).slice(1);
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

function colorDistance(hexA: string, hexB: string): number {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  // Weighted RGB distance closer to human perception
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(2 * dr * dr + 4 * dg * dg + 3 * db * db);
}

const NAMED_COLORS: Array<{ name: string; hex: string }> = [
  { name: 'Black', hex: '#141414' },
  { name: 'Charcoal', hex: '#374151' },
  { name: 'Gray', hex: '#808080' },
  { name: 'Silver', hex: '#c0c0c0' },
  { name: 'White', hex: '#f8fafc' },
  { name: 'Ivory', hex: '#f5f0dc' },
  { name: 'Red', hex: '#dc2626' },
  { name: 'Crimson', hex: '#991b1b' },
  { name: 'Pink', hex: '#f472b6' },
  { name: 'Hot Pink', hex: '#ec4899' },
  { name: 'Coral', hex: '#fb7185' },
  { name: 'Orange', hex: '#f97316' },
  { name: 'Peach', hex: '#fdba74' },
  { name: 'Yellow', hex: '#facc15' },
  { name: 'Gold', hex: '#d4af37' },
  { name: 'Lime', hex: '#84cc16' },
  { name: 'Green', hex: '#16a34a' },
  { name: 'Forest Green', hex: '#166534' },
  { name: 'Mint', hex: '#6ee7b7' },
  { name: 'Teal', hex: '#14b8a6' },
  { name: 'Cyan', hex: '#06b6d4' },
  { name: 'Sky Blue', hex: '#38bdf8' },
  { name: 'Blue', hex: '#2563eb' },
  { name: 'Navy', hex: '#1e3a8a' },
  { name: 'Purple', hex: '#7c3aed' },
  { name: 'Lavender', hex: '#c4b5fd' },
  { name: 'Magenta', hex: '#d946ef' },
  { name: 'Brown', hex: '#78350f' },
  { name: 'Tan', hex: '#d2b48c' },
];

function guessColorName(hex: string): string {
  let best = NAMED_COLORS[0];
  let bestDist = Number.POSITIVE_INFINITY;
  for (const candidate of NAMED_COLORS) {
    const dist = colorDistance(hex, candidate.hex);
    if (dist < bestDist) {
      bestDist = dist;
      best = candidate;
    }
  }
  return best.name;
}

function getBaseMaterialFamily(material: string): string {
  const upper = material.toUpperCase();
  if (upper.includes('PETG')) return 'PETG';
  if (upper.includes('TPU') || upper.includes('TPE')) return 'TPU';
  if (upper.includes('ABS')) return 'ABS';
  if (upper.includes('ASA')) return 'ASA';
  if (upper.includes('RESIN')) return 'RESIN';
  if (upper.includes('PLA')) return 'PLA';
  return upper.split(/\s+/)[0] || 'PLA';
}

function refineMaterialName(settingsId?: string, baseType?: string): string {
  const combined = `${settingsId ?? ''} ${baseType ?? ''}`.trim();
  const upper = combined.toUpperCase();

  if (upper.includes('PLA')) {
    if (upper.includes('MATTE')) return 'Matte PLA';
    if (upper.includes('SILK')) return 'Silk PLA';
    if (upper.includes('SPARKLE') || upper.includes('GLITTER') || upper.includes('GALAXY')) {
      return 'PLA Sparkle';
    }
    if (upper.includes('WOOD')) return 'PLA Wood';
    if (upper.includes('CF') || upper.includes('CARBON')) return 'PLA-CF';
    if (upper.includes('BASIC')) return 'PLA Basic';
    return 'PLA Basic';
  }
  if (upper.includes('PETG')) {
    if (upper.includes('HF')) return 'PETG HF';
    if (upper.includes('TRANSLUCENT')) return 'PETG Translucent';
    return 'PETG';
  }
  if (upper.includes('TPU')) return 'TPU';
  if (upper.includes('ABS')) return 'ABS';
  if (upper.includes('ASA')) return 'ASA';
  if (upper.includes('RESIN')) return 'Resin';

  return baseType?.trim() || 'PLA Basic';
}

function cleanFileTitle(filename: string): string {
  const withoutExt = filename.replace(/\.3mf$/i, '');
  const cleaned = withoutExt
    .replace(/[-_+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned
    .split(' ')
    .map((word) => {
      if (/^[A-Z0-9]{2,}$/.test(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

// ---------- Zero-dependency ZIP Reader (supports Store + Deflate via Web DecompressionStream) ----------

function readZipCentralDirectory(buffer: ArrayBuffer): Map<string, ZipEntry> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  // Locate End of Central Directory (0x06054b50)
  const minOffset = Math.max(0, bytes.length - 65557);
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= minOffset; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset === -1) {
    throw new Error('Not a valid .3mf (ZIP) archive.');
  }

  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const cdEnd = Math.min(bytes.length, cdOffset + cdSize);

  const entries = new Map<string, ZipEntry>();
  let pos = cdOffset;

  while (pos + 46 <= cdEnd) {
    if (view.getUint32(pos, true) !== 0x02014b50) break;

    const compressionMethod = view.getUint16(pos + 10, true);
    let compressedSize = view.getUint32(pos + 20, true);
    const uncompressedSize = view.getUint32(pos + 24, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    let localHeaderOffset = view.getUint32(pos + 42, true);

    const name = textDecoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));

    // Handle ZIP64 extended information extra field if needed
    if (compressedSize === 0xffffffff || localHeaderOffset === 0xffffffff) {
      let extraPos = pos + 46 + nameLen;
      const extraEnd = extraPos + extraLen;
      while (extraPos + 4 <= extraEnd) {
        const headerId = view.getUint16(extraPos, true);
        const dataSize = view.getUint16(extraPos + 2, true);
        if (headerId === 0x0001) {
          let cursor = extraPos + 4;
          if (uncompressedSize === 0xffffffff) cursor += 8;
          if (compressedSize === 0xffffffff && cursor + 8 <= extraEnd) {
            compressedSize = Number(view.getBigUint64(cursor, true));
            cursor += 8;
          }
          if (localHeaderOffset === 0xffffffff && cursor + 8 <= extraEnd) {
            localHeaderOffset = Number(view.getBigUint64(cursor, true));
          }
          break;
        }
        extraPos += 4 + dataSize;
      }
    }

    entries.set(name.toLowerCase(), {
      name,
      compressionMethod,
      compressedSize,
      localHeaderOffset,
    });

    pos += 46 + nameLen + extraLen + commentLen;
  }

  return entries;
}

async function readZipEntryText(
  buffer: ArrayBuffer,
  entry: ZipEntry,
): Promise<string | null> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  if (entry.localHeaderOffset + 30 > bytes.length) return null;
  if (view.getUint32(entry.localHeaderOffset, true) !== 0x04034b50) return null;

  const localNameLen = view.getUint16(entry.localHeaderOffset + 26, true);
  const localExtraLen = view.getUint16(entry.localHeaderOffset + 28, true);
  const dataStart = entry.localHeaderOffset + 30 + localNameLen + localExtraLen;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > bytes.length) return null;

  const compressedSlice = new Uint8Array(bytes.subarray(dataStart, dataEnd));

  if (entry.compressionMethod === 0) {
    return textDecoder.decode(compressedSlice);
  }

  if (entry.compressionMethod === 8) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('This browser does not support native ZIP decompression.');
    }
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    const writePromise = writer.write(compressedSlice).then(() => writer.close());
    const [decompressed] = await Promise.all([
      new Response(ds.readable).arrayBuffer(),
      writePromise,
    ]);
    return textDecoder.decode(decompressed);
  }

  return null;
}

// ---------- 3MF Metadata Parsers ----------

interface ProjectSettingsData {
  colours: string[];
  types: string[];
  settingsIds: string[];
  vendors: string[];
}

function parseProjectSettings(jsonText: string): ProjectSettingsData {
  try {
    const parsed = JSON.parse(jsonText) as Record<string, unknown>;
    const toStringArray = (val: unknown): string[] =>
      Array.isArray(val) ? val.map((v) => String(v ?? '')) : [];

    return {
      colours: toStringArray(parsed.filament_colour),
      types: toStringArray(parsed.filament_type),
      settingsIds: toStringArray(parsed.filament_settings_id),
      vendors: toStringArray(parsed.filament_vendor),
    };
  } catch {
    return { colours: [], types: [], settingsIds: [], vendors: [] };
  }
}

function parseSliceInfoXml(
  xmlText: string,
  projectSettings: ProjectSettingsData | null,
): {
  totalGrams?: number;
  plateCount: number;
  filaments: Array<{
    key: string;
    material: string;
    brand?: string;
    colorHex: string;
    usedGrams: number;
  }>;
} {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const plates = Array.from(doc.getElementsByTagName('plate'));

  let metadataWeightSum = 0;
  let filamentGramsSum = 0;

  const aggregated = new Map<
    string,
    {
      key: string;
      material: string;
      brand?: string;
      colorHex: string;
      usedGrams: number;
    }
  >();

  for (const plate of plates) {
    const metadataNodes = Array.from(plate.getElementsByTagName('metadata'));
    for (const meta of metadataNodes) {
      if (meta.getAttribute('key') === 'weight') {
        const w = Number.parseFloat(meta.getAttribute('value') ?? '');
        if (Number.isFinite(w) && w > 0) {
          metadataWeightSum += w;
        }
      }
    }

    const filamentNodes = Array.from(plate.getElementsByTagName('filament'));
    for (const node of filamentNodes) {
      const usedG = Number.parseFloat(node.getAttribute('used_g') ?? '0');
      const usedM = Number.parseFloat(node.getAttribute('used_m') ?? '0');
      if ((!Number.isFinite(usedG) || usedG <= 0) && (!Number.isFinite(usedM) || usedM <= 0)) {
        continue;
      }

      const idAttr = Number.parseInt(node.getAttribute('id') ?? '', 10);
      const slotIdx = Number.isFinite(idAttr) && idAttr >= 1 ? idAttr - 1 : -1;

      const rawColor =
        node.getAttribute('color') ||
        (slotIdx >= 0 ? projectSettings?.colours[slotIdx] : undefined);
      const colorHex = normalizeHexColor(rawColor);

      const rawType =
        node.getAttribute('type') ||
        (slotIdx >= 0 ? projectSettings?.types[slotIdx] : undefined);
      const settingsId =
        slotIdx >= 0 ? projectSettings?.settingsIds[slotIdx] : undefined;
      const vendor =
        slotIdx >= 0 ? projectSettings?.vendors[slotIdx]?.trim() : undefined;

      const material = refineMaterialName(settingsId, rawType);
      const brand =
        vendor && !/^generic$/i.test(vendor) ? vendor : undefined;
      const grams = Number.isFinite(usedG) && usedG > 0 ? usedG : 0;

      filamentGramsSum += grams;

      const key = `${material.toLowerCase()}|${colorHex}`;
      const existing = aggregated.get(key);
      if (existing) {
        existing.usedGrams = Math.round((existing.usedGrams + grams) * 10) / 10;
        if (!existing.brand && brand) existing.brand = brand;
      } else {
        aggregated.set(key, {
          key,
          material,
          brand,
          colorHex,
          usedGrams: Math.round(grams * 10) / 10,
        });
      }
    }
  }

  const rawTotal = filamentGramsSum > 0 ? filamentGramsSum : metadataWeightSum;
  const totalGrams = rawTotal > 0 ? Math.round(rawTotal * 10) / 10 : undefined;

  return {
    totalGrams,
    plateCount: plates.length,
    filaments: Array.from(aggregated.values()).sort((a, b) => b.usedGrams - a.usedGrams),
  };
}

function parsePrusaSlicerConfig(configText: string): {
  totalGrams?: number;
  filaments: Array<{ key: string; material: string; colorHex: string; usedGrams?: number }>;
} {
  let totalGrams: number | undefined;
  const gramsMatch = configText.match(/filament used \[g\]\s*=\s*([^\r\n]+)/i);
  if (gramsMatch) {
    const nums = gramsMatch[1]
      .split(',')
      .map((s) => Number.parseFloat(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (nums.length > 0) {
      totalGrams = Math.round(nums.reduce((a, b) => a + b, 0) * 10) / 10;
    }
  }

  const coloursMatch = configText.match(/^filament_colour\s*=\s*([^\r\n]+)/im);
  const typesMatch = configText.match(/^filament_type\s*=\s*([^\r\n]+)/im);
  const colours = coloursMatch ? coloursMatch[1].split(';').map((s) => s.trim()) : [];
  const types = typesMatch ? typesMatch[1].split(';').map((s) => s.trim()) : [];

  const filaments: Array<{ key: string; material: string; colorHex: string }> = [];
  const count = Math.max(colours.length, types.length);
  for (let i = 0; i < count; i += 1) {
    if (!colours[i] && !types[i]) continue;
    const colorHex = normalizeHexColor(colours[i]);
    const material = refineMaterialName(undefined, types[i]);
    const key = `${material.toLowerCase()}|${colorHex}`;
    if (!filaments.some((f) => f.key === key)) {
      filaments.push({ key, material, colorHex });
    }
  }

  return { totalGrams, filaments };
}

function extractTitleFrom3dModelXml(xmlText: string): string | undefined {
  // Only scan the header metadata (first 16KB) to avoid parsing huge mesh geometry
  const head = xmlText.slice(0, 16384);
  const match = head.match(/<metadata\s+name=["']Title["'][^>]*>([^<]+)<\/metadata>/i);
  const title = match?.[1]?.trim();
  if (!title || /^untitled$/i.test(title)) return undefined;
  return title;
}

function matchExistingFilament(
  detected: { material: string; colorHex: string },
  existingFilaments: Filament[],
): Filament | undefined {
  if (existingFilaments.length === 0) return undefined;

  const targetFamily = getBaseMaterialFamily(detected.material);
  let best: Filament | undefined;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const candidate of existingFilaments) {
    const dist = colorDistance(detected.colorHex, candidate.colorHex);
    const sameFamily = getBaseMaterialFamily(candidate.material) === targetFamily;

    // Require close color match (slightly stricter if different material family)
    const maxAllowed = sameFamily ? 145 : 70;
    if (dist > maxAllowed) continue;

    // Prefer same material family + exact material match
    const materialPenalty = sameFamily
      ? candidate.material.toLowerCase() === detected.material.toLowerCase()
        ? 0
        : 15
      : 60;
    const score = dist + materialPenalty;

    if (score < bestScore) {
      bestScore = score;
      best = candidate;
    }
  }

  return best;
}

export async function parseThreeMfFile(
  file: File,
  existingFilaments: Filament[],
): Promise<ParsedThreeMfResult> {
  const buffer = await file.arrayBuffer();
  const entries = readZipCentralDirectory(buffer);

  const projectSettingsEntry = entries.get('metadata/project_settings.config');
  const sliceInfoEntry = entries.get('metadata/slice_info.config');
  const modelXmlEntry = entries.get('3d/3dmodel.model');
  const prusaEntry =
    entries.get('metadata/prusa_slicer.config') ??
    entries.get('metadata/slic3r_pe.config');

  const projectSettingsText = projectSettingsEntry
    ? await readZipEntryText(buffer, projectSettingsEntry)
    : null;
  const projectSettings = projectSettingsText
    ? parseProjectSettings(projectSettingsText)
    : null;

  let totalGrams: number | undefined;
  let plateCount = 0;
  let isSliced = false;
  let rawFilaments: Array<{
    key: string;
    material: string;
    brand?: string;
    colorHex: string;
    usedGrams?: number;
  }> = [];

  if (sliceInfoEntry) {
    const sliceXml = await readZipEntryText(buffer, sliceInfoEntry);
    if (sliceXml) {
      const parsedSlice = parseSliceInfoXml(sliceXml, projectSettings);
      totalGrams = parsedSlice.totalGrams;
      plateCount = parsedSlice.plateCount;
      isSliced = parsedSlice.totalGrams !== undefined || parsedSlice.filaments.length > 0;
      rawFilaments = parsedSlice.filaments;
    }
  }

  // Fallback for PrusaSlicer .3mf
  if (!isSliced && prusaEntry) {
    const prusaText = await readZipEntryText(buffer, prusaEntry);
    if (prusaText) {
      const parsedPrusa = parsePrusaSlicerConfig(prusaText);
      totalGrams = parsedPrusa.totalGrams;
      isSliced = parsedPrusa.totalGrams !== undefined;
      rawFilaments = parsedPrusa.filaments;
    }
  }

  // Fallback for unsliced Bambu / MakerWorld project .3mf (extract filament colors/types from project_settings.config)
  if (rawFilaments.length === 0 && projectSettings) {
    const slotCount = Math.max(
      projectSettings.colours.length,
      projectSettings.types.length,
    );
    const seen = new Set<string>();
    for (let i = 0; i < slotCount; i += 1) {
      const colorHex = normalizeHexColor(projectSettings.colours[i]);
      const material = refineMaterialName(
        projectSettings.settingsIds[i],
        projectSettings.types[i],
      );
      const vendor = projectSettings.vendors[i]?.trim();
      const brand = vendor && !/^generic$/i.test(vendor) ? vendor : undefined;
      const key = `${material.toLowerCase()}|${colorHex}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rawFilaments.push({ key, material, brand, colorHex });
    }
  }

  // Try extracting embedded Title from 3D/3dmodel.model only if relatively small (< 2MB compressed)
  let embeddedTitle: string | undefined;
  if (modelXmlEntry && modelXmlEntry.compressedSize < 2 * 1024 * 1024) {
    const modelXml = await readZipEntryText(buffer, modelXmlEntry);
    if (modelXml) {
      embeddedTitle = extractTitleFrom3dModelXml(modelXml);
    }
  }

  const name = embeddedTitle || cleanFileTitle(file.name) || undefined;

  const filaments: DetectedThreeMfFilament[] = rawFilaments.map((f) => {
    const matched = matchExistingFilament(f, existingFilaments);
    const colorWord = guessColorName(f.colorHex);
    const prefix = f.material.startsWith('Matte ')
      ? 'Matte '
      : f.material.startsWith('Silk ')
        ? 'Silk '
        : '';
    return {
      key: f.key,
      suggestedName: `${prefix}${colorWord}`,
      material: f.material,
      brand: f.brand,
      colorHex: f.colorHex,
      usedGrams: f.usedGrams,
      matchedFilamentId: matched?.id,
      matchedFilamentName: matched?.name,
    };
  });

  return {
    name,
    totalGrams,
    plateCount,
    isSliced,
    filaments,
  };
}

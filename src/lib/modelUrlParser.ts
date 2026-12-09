import { sanitizeExternalUrl } from './format';

export interface ParsedModelInfo {
  normalizedUrl: string;
  source: string;
  name?: string;
  filamentGrams?: number;
  notes?: string;
  usedLiveMetadata: boolean;
}

const KNOWN_SOURCES: Array<{ match: RegExp; label: string }> = [
  { match: /makerworld\.com/i, label: 'MakerWorld' },
  { match: /printables\.com/i, label: 'Printables' },
  { match: /thingiverse\.com/i, label: 'Thingiverse' },
  { match: /cults3d\.com/i, label: 'Cults3D' },
  { match: /thangs\.com/i, label: 'Thangs' },
  { match: /myminifactory\.com/i, label: 'MyMiniFactory' },
  { match: /patreon\.com/i, label: 'Patreon' },
  { match: /n3d|nomad3d/i, label: 'N3D' },
  { match: /cpl|cinderwing|cults/i, label: 'CPL' },
];

const SITE_SUFFIX_PATTERNS: RegExp[] = [
  /\s*[-–|·]\s*Free 3D Print Model\s*[-–|·]\s*MakerWorld.*$/i,
  /\s*[-–|·]\s*MakerWorld.*$/i,
  /\s*[-–|·]\s*Printables\.com.*$/i,
  /\s*[-–|·]\s*Thingiverse.*$/i,
  /\s*[-–|·]\s*Cults3D.*$/i,
  /\s*[-–|·]\s*Thangs.*$/i,
  /\s*[-–|·]\s*MyMiniFactory.*$/i,
  /\s*[-–|·]\s*Patreon.*$/i,
  /\s+by\s+[^-–|·]+$/i,
];

function detectSource(hostname: string): string {
  for (const entry of KNOWN_SOURCES) {
    if (entry.match.test(hostname)) {
      return entry.label;
    }
  }
  return hostname.replace(/^www\./i, '');
}

function titleCase(str: string): string {
  return str
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      if (/^[A-Z0-9]{2,}$/.test(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

function extractNameFromUrl(parsed: URL): string | undefined {
  const segments = parsed.pathname
    .split('/')
    .map((s) => decodeURIComponent(s).trim())
    .filter(Boolean);

  if (segments.length === 0) return undefined;

  const ignored = new Set([
    'en',
    'us',
    'models',
    'model',
    '3d-model',
    '3d-models',
    'thing',
    'posts',
    'post',
    'products',
    'product',
    'files',
    'file',
    'stl',
    'library',
    'catalog',
    'shop',
    'download',
  ]);

  // Walk from the end to find the most descriptive slug segment
  for (let i = segments.length - 1; i >= 0; i -= 1) {
    let seg = segments[i].replace(/\.(stl|3mf|obj|zip|html?)$/i, '');
    if (ignored.has(seg.toLowerCase())) continue;

    // Strip leading numeric IDs like "123456-crystal-dragon" or "thing:123456"
    seg = seg.replace(/^(?:thing:)?\d+[-_]+/i, '');
    // Strip trailing pure numeric IDs like "crystal-dragon-123456"
    seg = seg.replace(/[-_]+\d{4,}$/i, '');

    if (!seg || /^\d+$/.test(seg)) continue;

    const cleaned = seg.replace(/[-_+]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (cleaned.length >= 2) {
      return titleCase(cleaned);
    }
  }

  return undefined;
}

function cleanPageTitle(rawTitle: string): string {
  let title = rawTitle.trim();
  for (const pattern of SITE_SUFFIX_PATTERNS) {
    title = title.replace(pattern, '').trim();
  }
  // Remove leading "Download free STL file " style prefixes
  title = title.replace(/^Download\s+(?:free\s+)?(?:3D\s+model\s+|STL\s+file\s+)/i, '').trim();
  return title;
}

function extractGramsFromText(text: string): number | undefined {
  // Match patterns like "45g", "45.5 g", "120 grams", "Weight: 68g"
  const match = text.match(/(?:weight[:\s]+|filament[:\s]+|uses?\s+)?(\d+(?:\.\d+)?)\s*(?:g\b|grams?\b)/i);
  if (!match) return undefined;
  const val = Number.parseFloat(match[1]);
  if (!Number.isFinite(val) || val <= 0 || val > 5000) return undefined;
  return Math.round(val * 10) / 10;
}

export function parseModelUrlLocal(rawUrl: string): ParsedModelInfo | null {
  const safe = sanitizeExternalUrl(rawUrl);
  if (!safe) return null;

  const parsed = new URL(safe);
  const source = detectSource(parsed.hostname);
  const slugName = extractNameFromUrl(parsed);

  return {
    normalizedUrl: safe,
    source,
    name: slugName,
    notes: `Source: ${source}`,
    usedLiveMetadata: false,
  };
}

export async function fetchModelMetadata(rawUrl: string): Promise<ParsedModelInfo | null> {
  const local = parseModelUrlLocal(rawUrl);
  if (!local) return null;

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 5500);

  try {
    const endpoint = `https://api.microlink.io/?url=${encodeURIComponent(local.normalizedUrl)}`;
    const response = await fetch(endpoint, { signal: controller.signal });
    if (!response.ok) return local;

    const json = (await response.json()) as {
      status?: string;
      data?: { title?: string; description?: string; publisher?: string };
    };

    if (json.status !== 'success' || !json.data) return local;

    const rawTitle = json.data.title?.trim() ?? '';
    const description = json.data.description?.trim() ?? '';

    // Ignore generic bot-check / login wall page titles
    const looksBlocked =
      !rawTitle ||
      /just a moment|attention required|access denied|sign in|log in|403|404|cloudflare/i.test(
        rawTitle,
      );

    const cleanedTitle = looksBlocked ? local.name : cleanPageTitle(rawTitle) || local.name;
    const extractedGrams = extractGramsFromText(`${rawTitle} ${description}`);
    const sourceLabel = local.source;

    return {
      normalizedUrl: local.normalizedUrl,
      source: sourceLabel,
      name: cleanedTitle,
      filamentGrams: extractedGrams,
      notes: `Source: ${sourceLabel}`,
      usedLiveMetadata: !looksBlocked,
    };
  } catch {
    // Offline, CORS, or timeout — return local URL parse gracefully
    return local;
  } finally {
    window.clearTimeout(timeout);
  }
}

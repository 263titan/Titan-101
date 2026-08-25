// ─────────────────────────────────────────────────────────────────────────────
// Cut-by-Color Separation Staging
// Groups vector items by colour into sequential vinyl-loading stages with
// operator prompts. Pure planning — the caller owns physical dispatch.
// ─────────────────────────────────────────────────────────────────────────────

export type ColorStrategy = 'input-order' | 'dark-first' | 'light-first';

export interface ColorItem {
  id: string;
  /** Any CSS-ish colour string; grouping is exact-match. */
  color: string;
}

export interface ColorStage {
  color: string;
  itemIds: string[];
  prompt: string;
}

/** Perceptual rough luminance 0..1 for ordering strategies. */
function luminance(color: string): number {
  const hex = color.replace('#', '');
  const full =
    hex.length === 3
      ? hex.split('').map((c) => c + c).join('')
      : hex.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  return Number.isNaN(r + g + b) ? 0.5 : 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Plan sequential cut stages. Dark-first is the vinyl-shop default (dark
 * inks hide registration drift better under lighter layers).
 */
export function planColorStages(items: ColorItem[], strategy: ColorStrategy = 'dark-first'): ColorStage[] {
  const byColor = new Map<string, string[]>();
  const firstSeen: string[] = [];
  for (const item of items) {
    if (!byColor.has(item.color)) {
      byColor.set(item.color, []);
      firstSeen.push(item.color);
    }
    byColor.get(item.color)!.push(item.id);
  }

  let order: string[];
  switch (strategy) {
    case 'input-order':
      order = firstSeen;
      break;
    case 'light-first':
      order = [...firstSeen].sort((a, b) => luminance(b) - luminance(a));
      break;
    case 'dark-first':
    default:
      // Darkest ink goes down first (ascending luminance).
      order = [...firstSeen].sort((a, b) => luminance(a) - luminance(b));
      break;
  }

  return order.map((color, index) => {
    const itemIds = byColor.get(color)!;
    return {
      color,
      itemIds,
      prompt:
        index === 0
          ? `Load ${color} vinyl · cut ${itemIds.length} object(s)`
          : `Unload previous · load ${color} vinyl · cut ${itemIds.length} object(s)`,
    };
  });
}

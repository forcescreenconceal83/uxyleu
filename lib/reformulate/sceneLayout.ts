// Chapter ①'s geometry, in CSS pixels (components/desk/reformulate/EarningsScene.tsx draws it): the
// cards in a column, the tax card on its own lane below them, the "kept out" rows under it, the NOPAT
// box on the right. The heights of the tax card and of the kept-out block are measured (their text
// wraps); the scene grows to hold them, so the caption below never overlaps them. Fitted to the screen:
// cards shrink to their minimum, then the whole drawing is scaled down. Pure, unit-tested.

export const SCENE = { top: 72, card: 56, cardMin: 36, gap: 10, openExtra: 34, taxH: 60, minH: 330 } as const;
/** Space between the last card and the tax lane (a thin rule sits in it). */
const TAX_GAP = 26;
/** Between the tax card and the kept-out block, and under the last element. */
const PAD = 12;

export interface SceneLayoutInput {
  /** Measured width of the scene. */
  width: number;
  /** Height the screen leaves for the drawing (stepper, chapter title and caption taken out). */
  avail: number;
  cards: { open: boolean }[];
  /** Measured heights (the minimum before the first measure). */
  taxH: number;
  /** 0 when nothing is kept out. */
  keptH: number;
}

export interface SceneLayout {
  W: number;
  cardW: number;
  boxX: number;
  boxW: number;
  card: number;
  gap: number;
  small: boolean;
  heights: number[];
  tops: number[];
  taxY: number;
  keptY: number;
  /** Unscaled drawing height. */
  H: number;
  /** ≤ 1: the drawing is scaled when even the smallest cards do not fit. */
  scale: number;
  /** The height the drawing takes on screen (H × scale): the caption starts below it. */
  shownH: number;
}

export function sceneLayout(input: SceneLayoutInput): SceneLayout {
  const L = layout(input);
  // Scaled: drawn wider by 1 / scale, so that once scaled it still fills the width (heights do not depend on it).
  return L.scale < 1 ? { ...layout({ ...input, width: input.width / L.scale }), scale: L.scale, shownH: L.shownH } : L;
}

function layout({ width, avail, cards, taxH, keptH }: SceneLayoutInput): SceneLayout {
  const n = cards.length;
  const W = Math.max(640, width);
  const cardW = Math.min(420, W * 0.36);
  const boxX = W * 0.6;
  const taxLane = Math.max(SCENE.taxH, taxH);
  const keptBlock = keptH > 0 ? PAD + keptH : 0;
  const extra = cards.filter((c) => c.open).length * SCENE.openExtra;
  const fixed = SCENE.top + extra + (n ? TAX_GAP : 4) + taxLane + keptBlock + PAD;
  const fullH = fixed + n * (SCENE.card + SCENE.gap);
  // Cards shrink first (to 36 px at least) so the scene and its caption fit the screen.
  const card = fullH > avail && n > 0 ? Math.max(SCENE.cardMin, Math.min(SCENE.card, Math.floor((avail - fixed) / n) - 6)) : SCENE.card;
  const gap = card < SCENE.card ? 6 : SCENE.gap;
  const heights = cards.map((c) => card + (c.open ? SCENE.openExtra : 0));
  const tops = heights.map((_, i) => SCENE.top + heights.slice(0, i).reduce((a, x) => a + x + gap, 0));
  const cardsBottom = n ? tops[n - 1] + heights[n - 1] : SCENE.top;
  const taxY = cardsBottom + (n ? TAX_GAP : 4);
  const keptY = taxY + taxLane + PAD;
  const H = Math.max(taxY + taxLane + keptBlock + PAD, SCENE.minH);
  // Then the whole drawing, when it still does not fit (at most 7 cards: the figures stay readable).
  const scale = avail > 0 && H > avail ? avail / H : 1;
  return { W, cardW, boxX, boxW: W - boxX, card, gap, small: card < 44, heights, tops, taxY, keptY, H, scale, shownH: H * scale };
}

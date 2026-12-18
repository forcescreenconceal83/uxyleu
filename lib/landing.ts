// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
// Landing-page content, drawn from the verified NVIDIA FY2015 reference items.

import { NVDA_FY2015, REFERENCE_ITEMS, type SentenceSource } from "./reference/nvda-fy2015";

export { NVDA_FY2015, REFERENCE_ITEMS };
export type { ReferenceItem } from "./reference/nvda-fy2015";

const inventory = REFERENCE_ITEMS.find((i) => i.id === "inv-sold")!;
const source = inventory.source as SentenceSource;

export const INVENTORY_QUOTE = {
  ...NVDA_FY2015,
  section: source.section,
  page: source.page,
  amount: inventory.amount,
  text: source.text,
  highlights: source.highlights,
};

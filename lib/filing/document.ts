// HTML → pages → sections, in one call. Pure; the server caches the result.

import { htmlToBlocks } from "./html";
import { assignPages, type ContentBlock, type PageInfo } from "./pages";
import { findSections, type Section } from "./sections";

export interface FilingDocument {
  blocks: ContentBlock[];
  pages: PageInfo[];
  sections: Section[];
  stats: { pages: number; numberedPages: number; blocks: number; tables: number; sections: number };
}

export function parseFiling(html: string): FilingDocument {
  const { blocks, pages } = assignPages(htmlToBlocks(html));
  const sections = findSections(blocks);
  return {
    blocks,
    pages,
    sections,
    stats: {
      pages: pages.length,
      numberedPages: pages.filter((p) => p.label !== null).length,
      blocks: blocks.length,
      tables: blocks.filter((b) => b.kind === "table").length,
      sections: sections.length,
    },
  };
}

/** Index of the section containing block `i` with the narrowest span (a Note inside Item 8 wins). */
export function sectionAt(sections: Section[], i: number): Section | null {
  let best: Section | null = null;
  for (const s of sections) {
    if (i >= s.start && i < s.end && (!best || s.end - s.start < best.end - best.start)) best = s;
  }
  return best;
}

// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// The filing as a sheet of paper on the paper desk (a 1px rule, no heavy
// shadow). It settles in from a slight tilt on first load (CSS
// `sheet-settle`, off under reduced motion). While the AI reads, a soft
// yellow band moves down the visible sheet: a reading cue, not a progress bar.
export function Sheet({ children, reading = false }: { children: React.ReactNode; reading?: boolean }) {
  return (
    <div className="w-full min-w-0 max-w-[780px] [perspective:1400px]">
      <article data-sheet className="sheet-settle relative min-h-full rounded-[3px] border border-line bg-canvas px-5 shadow-[0_1px_2px_rgb(15_23_42/0.04),0_8px_24px_rgb(15_23_42/0.04)] py-8 text-ink [color-scheme:light] sm:px-10 md:py-12 md:pr-14 md:pl-20">
        {reading && (
          <div aria-hidden="true" className="pointer-events-none sticky top-0 z-10 -mx-5 -mt-8 h-0 sm:-mx-10 md:-mt-12 md:-mr-14 md:-ml-20">
            <div className="absolute inset-x-0 top-0 h-[calc(100dvh-6rem)] overflow-hidden">
              <div data-reading-band className="reading-band" />
            </div>
          </div>
        )}
        {children}
      </article>
    </div>
  );
}

/** Scroll the sheet to an item's passage and flash it. Used by the ledger. */
export function scrollToPassage(id: string) {
  const el = document.getElementById(`passage-${id}`);
  if (!el) return;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
  el.classList.remove("passage-flash");
  void el.offsetWidth; // restart the animation
  el.classList.add("passage-flash");
}

/** Scroll the sheet to a filing block (an AI item's source) and flash it. */
export function scrollToBlock(blockIndex: number) {
  const block = document.getElementById(`blk-${blockIndex}`);
  if (!block) return false;
  // In a table, aim at the highlighted row rather than the middle of the table.
  const el = block.querySelector<HTMLElement>("[data-marked]") ?? block;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
  el.classList.remove("passage-flash");
  void el.offsetWidth;
  el.classList.add("passage-flash");
  return true;
}

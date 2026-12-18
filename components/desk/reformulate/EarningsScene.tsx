// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
"use client";

import { AnimatePresence, useInView, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useRef, useState } from "react";
import type { Treatment } from "@/lib/ai/prompts/classify";
import { outcomeEffect, type EarningsScene as Scene, type SceneCard } from "@/lib/reformulate/scene";
import { SCENE, sceneLayout } from "@/lib/reformulate/sceneLayout";
import { bigUnit, bigValue, num, type Headline } from "@/lib/reformulate/story";
import { AnimatedNumber, signed } from "./shared";

/** Scene amounts: B$ above 10,000 M$, as in the headline (the table keeps M$). */
const sceneSigned = (n: number) => (Math.abs(n) > 10_000 ? `${signed(n / 1000)} B$` : signed(n));
const sceneAbs = (n: number) => (Math.abs(n) > 10_000 ? `${num(Math.abs(n) / 1000)} B$` : num(Math.abs(n)));

// Geometry in CSS pixels, from the measured width and heights (lib/reformulate/sceneLayout.ts).
const EASE = [0.22, 1, 0.36, 1] as const;
/** Height kept under the scene for its caption, and over it for the sticky stepper, when the scene is fitted to the screen. */
const CAPTION_H = 68;
const STEPPER_H = 56;

/** Seconds of the timeline (≈6 s): reported line, cards, tax, NOPAT. */
const AT = { reported: 0, cards: 1, cardsEnd: 3.5, tax: 3.5, nopat: 4.5, done: 5.5 };

const RAISE = "#16794c";
const LOWER = "#c2412d";

function Particles({ pathId, count, color, start, play }: { pathId: string; count: number; color: string; start: number; play: number }) {
  // SMIL animations, started when the scene reaches this card (begin="indefinite").
  const refs = useRef<(SVGElement | null)[]>([]);
  const fades = useRef<(SVGElement | null)[]>([]);
  useEffect(() => {
    if (!play) return;
    const timers = refs.current.map((el, i) =>
      setTimeout(() => {
        try {
          (el as SVGAnimationElement | null)?.beginElement();
          (fades.current[i] as SVGAnimationElement | null)?.beginElement();
        } catch {}
      }, (start + i * 0.16) * 1000),
    );
    return () => timers.forEach(clearTimeout);
  }, [play, start]);
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <circle key={i} r="5" fill={color} opacity="0">
          <animateMotion ref={(el) => void (refs.current[i] = el)} begin="indefinite" dur="1.1s" fill="remove">
            <mpath href={`#${pathId}`} />
          </animateMotion>
          <animate ref={(el) => void (fades.current[i] = el)} attributeName="opacity" begin="indefinite" dur="1.1s" values="0;0.9;0.9;0" fill="remove" />
        </circle>
      ))}
    </>
  );
}

function OpenButtons({ card, onSettle }: { card: SceneCard; onSettle: (id: string, t: Treatment, reason: string) => string | null }) {
  const o = card.open!;
  const adjusting = o.outcomes.find((x) => outcomeEffect(x.treatment, o.amountM) !== 0)?.treatment ?? (o.outcomes.some((x) => x.treatment === "reclassify (e.g. tax, not operating)") ? "reclassify (e.g. tax, not operating)" : "add back to operating income");
  const [pick, setPick] = useState<Treatment | null>(null);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  // A location question: inside operating income (the item's treatment) or below it (already excluded).
  const word = (t: Treatment) => (o.location ? (t === "no adjustment" ? "Below op. income" : "Inside op. income") : t === "no adjustment" ? "Keep as reported" : t === "remove from operating income" ? "Remove" : t === "reclassify (e.g. tax, not operating)" ? "Take out of tax" : "Add back");
  return (
    <div className="relative mt-1.5">
      <div className="flex flex-wrap gap-2">
        {([adjusting, "no adjustment"] as Treatment[]).map((t) => (
          <button key={t} type="button" aria-pressed={pick === t} onClick={() => (setPick(t), setErr(null))} className={`rounded-full border px-3 py-0.5 text-[15px] ${pick === t ? "border-ink bg-human" : "border-ink/30 bg-canvas"}`}>
            {word(t)}
          </button>
        ))}
      </div>
      {pick && (
        <form
          className="absolute top-full left-0 z-20 mt-1 w-[min(24rem,90vw)] rounded-md border border-line bg-canvas p-2.5 shadow-[0_8px_24px_rgb(15_23_42/0.12)]"
          onSubmit={(e) => {
            e.preventDefault();
            const r = onSettle(o.id, pick, reason);
            setErr(r);
            if (!r) setPick(null);
          }}
        >
          <input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (required, kept in the journal)" className="w-full rounded-md border border-line px-2 py-1 text-[15px]" />
          <div className="mt-2 flex items-center gap-2">
            <button type="submit" className="rounded-full bg-human px-3 py-0.5 text-[15px] font-medium">
              {word(pick)}
            </button>
            <button type="button" onClick={() => setPick(null)} className="text-[14px] text-muted underline underline-offset-4">
              Cancel
            </button>
          </div>
          {err && <p className="mt-1 text-[13px] text-bad">{err}</p>}
        </form>
      )}
    </div>
  );
}

/**
 * Chapter ①: "converge". Reported operating income at the top; one card per
 * adjustment, its path converging into the NOPAT box; the tax card on its own
 * lane below; NOPAT pops in and counts up. Plays once (~6 s) when half in
 * view; afterwards only an open item's dashed path pulses. Reduced motion: the
 * final state at once. Sized in pixels from the measured width and the measured
 * tax card and kept-out rows (lib/reformulate/sceneLayout.ts), and fitted to the
 * screen's height: cards shrink to 36 px, then the drawing is scaled; the caption
 * always starts below it.
 */
export function EarningsScene({
  scene,
  headline,
  hoverId,
  onHover,
  onPick,
  onSettle,
  provisional,
}: {
  scene: Scene;
  headline: Headline | null;
  hoverId: string | null;
  onHover: (id: string | null) => void;
  onPick: (id: string) => void;
  onSettle: (id: string, t: Treatment, reason: string) => string | null;
  provisional: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.5 });
  const reduced = useReducedMotion();
  // Run n of the timeline: 1 when half in view, +1 per replay.
  const [replays, setReplays] = useState(0);
  const play = inView ? replays + 1 : 0;
  const [shownFor, setShownFor] = useState(0);
  const [doneFor, setDoneFor] = useState(0);
  const nopatShown = !!play && (reduced || shownFor === play);
  const [otherOpen, setOtherOpen] = useState(false);
  // Figures that change after a run has finished replay at once (their own keys), not on the timeline.
  const played = reduced || (play > 0 && doneFor === play);
  useEffect(() => {
    if (!play || reduced) return;
    const a = setTimeout(() => setShownFor(play), AT.nopat * 1000 + 200);
    const b = setTimeout(() => setDoneFor(play), AT.done * 1000);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [play, reduced]);

  // The width to draw in, and the height the screen leaves for the scene.
  const [size, setSize] = useState({ w: 1100, avail: 900 });
  useEffect(() => {
    const el = ref.current;
    const main = el?.closest("main");
    if (!el || !main) return;
    // What the screen leaves for the drawing once the chapter is scrolled to (stepper, chapter title, caption).
    const measure = () => {
      const section = el.closest("section");
      const header = section ? el.getBoundingClientRect().top - section.getBoundingClientRect().top : 0;
      setSize({ w: el.clientWidth, avail: main.clientHeight - STEPPER_H - header - CAPTION_H });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    ro.observe(main);
    return () => ro.disconnect();
  }, []);
  // The tax card and the kept-out rows wrap: their measured heights size the scene, so the caption never overlaps them.
  const taxRef = useRef<HTMLDivElement>(null);
  const keptRef = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState<{ tax: number; kept: number }>({ tax: SCENE.taxH, kept: 0 });
  useEffect(() => {
    const read = () => setMeasured((m) => {
      const tax = taxRef.current?.offsetHeight ?? SCENE.taxH;
      const kept = keptRef.current?.offsetHeight ?? 0;
      return m.tax === tax && m.kept === kept ? m : { tax, kept };
    });
    read();
    const ro = new ResizeObserver(read);
    if (taxRef.current) ro.observe(taxRef.current);
    if (keptRef.current) ro.observe(keptRef.current);
    return () => ro.disconnect();
  }, [scene.keptOut.length]);

  const cards = scene.cards;
  const n = cards.length;
  const L = sceneLayout({ width: size.w, avail: size.avail, cards: cards.map((c) => ({ open: !!c.open })), taxH: measured.tax, keptH: scene.keptOut.length ? measured.kept : 0 });
  const { W, cardW, boxX, boxW, small, tops, taxY, keptY, H } = L;
  const shrink = L.card;
  const taxMid = taxY + Math.max(SCENE.taxH, measured.tax) / 2;
  const boxTop = 8;
  const boxH = H - 16;
  const entry = (i: number, total: number) => boxTop + 120 + ((boxH - 170) * (i + 0.5)) / Math.max(1, total);
  const pathOf = (y: number, target: number) => `M ${cardW} ${y + shrink / 2} C ${cardW + (boxX - cardW) * 0.45} ${y + shrink / 2}, ${boxX - (boxX - cardW) * 0.45} ${target}, ${boxX} ${target}`;
  const delay = (s: number) => (played ? 0 : s);
  const stepFor = (i: number) => AT.cards + (n > 1 ? ((AT.cardsEnd - AT.cards - 0.6) * i) / (n - 1) : 0);
  const nopatShownValue = Math.abs(scene.nopatM) > 10_000 ? scene.nopatM / 1000 : scene.nopatM;

  return (
    <div ref={ref} className="relative mt-4">
      {/* Scaled down only when even the smallest cards do not fit the screen; the caption starts below the drawing. */}
      <div className="relative w-full" style={{ height: L.shownH }}>
      <div className="relative w-full origin-top-left" style={{ height: H, ...(L.scale < 1 ? { transform: `scale(${L.scale})`, width: W } : {}) }}>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="absolute inset-0" aria-hidden="true">
          {/* Reported operating income: the thick arrow into NOPAT (the starting point). */}
          <m.path
            key={`rep${play}`}
            d={`M ${cardW + 16} 44 L ${boxX - 18} 44`}
            stroke="var(--color-ai)"
            strokeWidth="10"
            strokeLinecap="round"
            fill="none"
            initial={reduced ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.8, delay: delay(AT.reported + 0.2), ease: EASE }}
          />
          <m.path key={`head${play}`} d={`M ${boxX - 30} 28 L ${boxX - 4} 44 L ${boxX - 30} 60`} fill="var(--color-ai)" initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: delay(0.9) }} />
          {cards.map((c, i) => {
            const y = tops[i];
            const id = `p-${c.id.replace(/[^a-z0-9]/gi, "")}`;
            const target = entry(i, n + 1);
            const color = c.raises ? RAISE : LOWER;
            const k = `${c.id}:${c.by}:${c.amountM.toFixed(3)}:${play}`;
            return (
              <g key={k}>
                <m.path
                  id={id}
                  d={pathOf(y, target)}
                  fill="none"
                  stroke={c.by === "open" ? "rgb(15 23 42 / 0.45)" : color}
                  strokeOpacity={c.by === "open" ? 1 : 0.55}
                  strokeWidth={c.id === hoverId ? 4 : 2.5}
                  strokeDasharray={c.by === "open" ? "7 7" : undefined}
                  initial={reduced ? false : { pathLength: 0 }}
                  animate={c.by === "open" && !reduced ? { pathLength: 1, opacity: [1, 0.35, 1] } : { pathLength: 1 }}
                  transition={
                    c.by === "open" && !reduced
                      ? { pathLength: { duration: 0.7, delay: delay(stepFor(i) + 0.3) }, opacity: { duration: 1.8, repeat: Infinity, delay: delay(AT.done), ease: "easeInOut" } }
                      : { duration: 0.7, delay: delay(stepFor(i) + 0.3), ease: EASE }
                  }
                />
                {c.by !== "open" && !reduced && play > 0 && <Particles pathId={id} count={c.particles} color={color} start={delay(stepFor(i) + 0.6)} play={play} />}
              </g>
            );
          })}
          {/* The tax lane, below a thin rule. */}
          {n > 0 && <line x1={0} x2={cardW} y1={taxY - 16} y2={taxY - 16} stroke="var(--color-line)" />}
          <m.path
            key={`tax${scene.tax.totalM.toFixed(3)}:${play}`}
            d={`M ${cardW} ${taxMid} C ${cardW + (boxX - cardW) * 0.45} ${taxMid}, ${boxX - (boxX - cardW) * 0.45} ${entry(n, n + 1)}, ${boxX} ${entry(n, n + 1)}`}
            fill="none"
            stroke={scene.tax.totalM >= 0 ? LOWER : RAISE}
            strokeOpacity="0.55"
            strokeWidth={hoverId === "tax" ? 4 : 2.5}
            initial={reduced ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.7, delay: delay(AT.tax + 0.3), ease: EASE }}
          />
        </svg>

        {/* Reported operating income. */}
        <m.div key={`r${play}`} className="absolute top-0 left-0" style={{ width: cardW }} initial={reduced ? false : { opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: delay(AT.reported) }}>
          <p className="text-[14px] text-muted">Reported operating income</p>
          <p className="num text-[44px] leading-none text-ink">
            {bigValue(scene.reportedM)} <span className="text-[16px] text-muted">{bigUnit(scene.reportedM)}</span>
          </p>
        </m.div>

        {/* The adjustment cards. */}
        <AnimatePresence>
          {cards.map((c, i) => (
            <m.div
              key={`${c.id}:${c.by}:${c.amountM.toFixed(3)}:${play}`}
              className="absolute left-0"
              style={{ top: tops[i], width: cardW }}
              initial={reduced ? false : { opacity: 0, x: -40 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.6 } }}
              transition={{ duration: 0.6, delay: delay(stepFor(i)), ease: EASE }}
              onMouseEnter={() => onHover(c.members ? null : c.id)}
              onMouseLeave={() => onHover(null)}
            >
              <div
                role="button"
                tabIndex={0}
                onClick={() => (c.members ? setOtherOpen((x) => !x) : onPick(c.id))}
                onKeyDown={(e) => e.key === "Enter" && (c.members ? setOtherOpen((x) => !x) : onPick(c.id))}
                style={{ height: shrink }}
                className={`relative flex cursor-pointer items-center justify-between gap-3 rounded-lg px-4 ${small ? "text-[18px]" : "text-[20px]"} ${
                  c.by === "open" ? "border border-dashed border-ink/50 bg-[repeating-linear-gradient(135deg,rgb(15_23_42/0.08)_0_4px,transparent_4px_8px)] text-ink" : c.by === "analyst" ? "bg-human text-ink" : "bg-ai text-white"
                } ${hoverId === c.id ? "ring-2 ring-ink/60" : ""}`}
              >
                <span className="leading-tight font-medium">
                  {c.name}
                  {c.by === "open" && <span className="ml-2 text-[14px] font-normal">to decide</span>}
                </span>
                <span className="num shrink-0">{sceneSigned(c.amountM)}</span>
              </div>
              {c.open && <OpenButtons card={c} onSettle={onSettle} />}
              {c.members && otherOpen && (
                <ul className="absolute top-full left-0 z-20 mt-1 w-full rounded-md border border-line bg-canvas p-2 text-[15px] shadow-[0_8px_24px_rgb(15_23_42/0.12)]">
                  {c.members.map((x) => (
                    <li key={x.id}>
                      <button type="button" onClick={() => onPick(x.id)} className="flex w-full justify-between gap-2 text-left hover:underline">
                        <span>{x.name}</span>
                        <span className="num">{sceneSigned(x.amountM)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </m.div>
          ))}
        </AnimatePresence>

        {/* Tax card. */}
        <m.div
          key={`t${scene.tax.totalM.toFixed(3)}:${play}`}
          className="absolute left-0"
          style={{ top: taxY, width: cardW }}
          initial={reduced ? false : { opacity: 0, x: -40 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.6, delay: delay(AT.tax), ease: EASE }}
          onMouseEnter={() => onHover("tax")}
          onMouseLeave={() => onHover(null)}
        >
          <div ref={taxRef} role="button" tabIndex={0} onClick={() => onPick("tax")} onKeyDown={(e) => e.key === "Enter" && onPick("tax")} style={{ minHeight: SCENE.taxH }} className={`cursor-pointer rounded-lg bg-ai px-4 py-1.5 text-white ${hoverId === "tax" ? "ring-2 ring-ink/60" : ""}`}>
            <span className="flex items-center justify-between gap-3 text-[20px]">
              <span className="font-medium">{scene.tax.label}</span>
              <span className="num">{sceneSigned(-scene.tax.totalM)}</span>
            </span>
            <span className="block text-[16px] leading-snug text-white/90 tabular-nums">
              {sceneAbs(scene.tax.onReportedM)} on reported income
              {scene.tax.taxItemsM - scene.tax.provisionalM !== 0 && <> · {sceneSigned(-(scene.tax.taxItemsM - scene.tax.provisionalM))} one-off tax items taken out</>}
              {scene.tax.provisionalM !== 0 && <> · {sceneSigned(-scene.tax.provisionalM)} provisional (rate unusual)</>} · {sceneSigned(scene.tax.onAdjustmentsM)} on the adjustments
            </span>
          </div>
        </m.div>

        {/* Items reported below operating income: already out of NOPAT, listed with where they sit (no arrow). */}
        {scene.keptOut.length > 0 && (
          <div ref={keptRef} className="absolute left-0 rounded-lg border border-line px-3 py-1.5 text-ink/70" style={{ top: keptY, width: cardW }}>
            <p className="text-[13px] tracking-wide text-muted uppercase">Kept out · already below operating income</p>
            <ul className="mt-0.5 space-y-0.5 text-[15px] leading-snug">
              {scene.keptOut.map((k) => (
                <li key={k.id}>
                  <button type="button" onClick={() => onPick(k.id)} onMouseEnter={() => onHover(k.id)} onMouseLeave={() => onHover(null)} className={`flex w-full justify-between gap-2 text-left hover:underline ${hoverId === k.id ? "underline" : ""}`}>
                    <span>
                      {k.name}
                      {k.line && <span className="text-muted"> · in {k.line}</span>}
                    </span>
                    <span className="num shrink-0 text-muted">{sceneAbs(k.amountM)} · 0.0</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* NOPAT box. */}
        <m.div
          key={`n${play}`}
          className="absolute flex flex-col justify-center rounded-xl border-2 border-ai bg-canvas px-6 py-5"
          style={{ left: boxX, top: boxTop, width: boxW, height: boxH }}
          initial={reduced ? false : { opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.6, delay: delay(AT.nopat), ease: EASE }}
        >
          <p className="text-[15px] text-muted">NOPAT (economic)</p>
          <p className="num text-[72px] leading-none text-ai">
            <AnimatedNumber value={nopatShown ? nopatShownValue : 0} format={(v) => num(v)} duration={0.9} />
            <span className="ml-1.5 text-[18px] text-muted">{bigUnit(scene.nopatM)}</span>
          </p>
          {provisional && headline?.rangeText && <p className="mt-3 w-fit rounded-sm bg-human/45 px-2 py-0.5 text-[16px] text-ink">{headline.rangeText}</p>}
          {headline && <p className="mt-4 font-serif text-[20px] leading-snug text-ink">{headline.sentence}</p>}
        </m.div>
      </div>
      </div>
      <div className="mt-3 flex items-start justify-between gap-4">
        <p className="max-w-[70ch] text-[20px] leading-snug text-ink" aria-live="polite">
          {scene.caption}
          {scene.roundingNote && <span className="mt-1 block text-[13px] text-muted">display rounded to 0.1</span>}
        </p>
        <button type="button" onClick={() => setReplays((r) => r + 1)} className="shrink-0 rounded-full border border-line px-3 py-0.5 text-[13px] text-muted hover:text-ink">
          ↻ Replay
        </button>
      </div>
    </div>
  );
}

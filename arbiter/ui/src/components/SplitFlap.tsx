import { useEffect, useRef } from "react";

/**
 * Split-flap (Solari) board. Renders a string as mechanical flip tiles that
 * physically flip on mount and whenever `value` changes. Ported from the chosen
 * design direction; driven imperatively so the flip animation isn't disturbed
 * by React reconciliation.
 */
const DIGITS = "0123456789".split("");
const rand = () => DIGITS[(Math.random() * 10) | 0];
const reduced = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export type FlapGlow = "g" | "a" | "";
export type FlapSize = "lg" | "sm" | "mini" | "xs";

const SIZE_CLASS: Record<FlapSize, string> = { lg: "", sm: "sm", mini: "mini", xs: "xs" };

/** A `.fh` half (top/bottom) carrying a char span — built with textContent only. */
function half(cls: string, ch: string): HTMLDivElement {
  const h = document.createElement("div");
  h.className = cls;
  const s = document.createElement("span");
  s.textContent = ch;
  h.append(s);
  return h;
}

function buildFlap(ch: string, cls: string): HTMLDivElement {
  const el = document.createElement("div");
  el.className = "flap" + (cls ? " " + cls : "");
  el.dataset.ch = ch;
  el.append(half("fh ft", ch), half("fh fb", ch));
  return el;
}

function flipOnce(el: HTMLDivElement, newCh: string, dur: number): Promise<void> {
  return new Promise((res) => {
    const oldCh = el.dataset.ch ?? "";
    if (oldCh === newCh) return res();
    const topSpan = el.querySelector<HTMLSpanElement>(".ft span")!;
    const botSpan = el.querySelector<HTMLSpanElement>(".fb span")!;
    topSpan.textContent = newCh;
    const front = half("fh ft fold-front", oldCh);
    const back = half("fh fb fold-back", newCh);
    el.append(front, back);
    el.classList.add("flipping");
    setTimeout(() => {
      botSpan.textContent = newCh;
      front.remove();
      back.remove();
      el.classList.remove("flipping");
      el.dataset.ch = newCh;
      res();
    }, dur);
  });
}

async function flipTo(el: HTMLDivElement, target: string, scramble: number) {
  if (reduced()) {
    el.dataset.ch = target;
    el.querySelectorAll<HTMLSpanElement>("span").forEach((s) => (s.textContent = target));
    return;
  }
  for (let i = 0; i < scramble; i++) await flipOnce(el, rand(), 110);
  await flipOnce(el, target, 230);
}

interface RenderOpts {
  glow: FlapGlow;
  sizeCls: string;
  animate: boolean;
  stagger?: number;
  scramble?: number;
  delay?: number;
}

function renderBoard(container: HTMLElement, str: string, opts: RenderOpts) {
  container.innerHTML = "";
  const base = [opts.glow ? "glow-" + opts.glow : "", opts.sizeCls].filter(Boolean).join(" ");
  const flaps: { f: HTMLDivElement; target: string }[] = [];
  for (const ch of str) {
    if (ch === " ") {
      const g = document.createElement("span");
      g.className = "flap-gap" + (opts.sizeCls === "mini" || opts.sizeCls === "xs" ? " mini" : "");
      container.append(g);
      continue;
    }
    const start = /[0-9]/.test(ch) ? rand() : ch;
    const f = buildFlap(start, base);
    container.append(f);
    flaps.push({ f, target: ch });
  }
  if (!opts.animate || reduced()) {
    flaps.forEach((o) => {
      o.f.dataset.ch = o.target;
      o.f.querySelectorAll<HTMLSpanElement>("span").forEach((s) => (s.textContent = o.target));
    });
    return;
  }
  const stagger = opts.stagger ?? 60;
  const scramble = opts.scramble ?? 2;
  flaps.forEach((o, i) => {
    setTimeout(() => void flipTo(o.f, o.target, /[0-9]/.test(o.target) ? scramble : 1), (opts.delay ?? 0) + i * stagger);
  });
}

/** Flip only the tiles whose char changed (same-length update). */
function updateBoard(container: HTMLElement, str: string) {
  const flaps = Array.from(container.querySelectorAll<HTMLDivElement>(".flap"));
  // structural change (length/separators differ) -> ignore here; caller rebuilds
  const chars = [...str].filter((c) => c !== " ");
  if (flaps.length !== chars.length) return false;
  chars.forEach((ch, i) => {
    if (flaps[i].dataset.ch !== ch) void flipTo(flaps[i], ch, /[0-9]/.test(ch) ? 1 : 1);
  });
  return true;
}

export function SplitFlap({
  value,
  glow = "",
  size = "lg",
  delay = 0,
}: {
  value: string;
  glow?: FlapGlow;
  size?: FlapSize;
  delay?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const mounted = useRef(false);
  const prevLen = useRef<number>(-1);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const sizeCls = SIZE_CLASS[size];
    const sameStructure = mounted.current && value.length === prevLen.current;
    if (sameStructure && updateBoard(el, value)) {
      prevLen.current = value.length;
      return;
    }
    renderBoard(el, value, {
      glow,
      sizeCls,
      animate: true,
      delay: mounted.current ? 0 : delay,
      scramble: mounted.current ? 2 : 3,
      stagger: mounted.current ? 35 : 70,
    });
    mounted.current = true;
    prevLen.current = value.length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, glow, size]);

  return <span className="board" ref={ref} aria-label={value} />;
}

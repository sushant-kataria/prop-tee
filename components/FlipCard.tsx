import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { MoveHorizontal } from 'lucide-react';
import { feedback } from '../lib/feedback';

const TURN = 520;
const LEARNED = 'flip-learned';
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const learned = () => { try { return localStorage.getItem(LEARNED) === '1'; } catch { return false; } };

// Lucide's refresh-cw as a single path: this sits on every row of a long list.
const arrows = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M8 16H3v5"/>
</svg>;

type Drag = { id: number; x: number; y: number; width: number; live: boolean; x0: number; from: number; at: number; dx: number; v: number; lastX: number; lastT: number };

/**
 * A card with a second side. Swipe it either way (or press its small button on a computer) to turn it.
 * The back is only drawn, and 3D only switched on, while a card is turning or showing its back, so a
 * long list costs the same as plain cards.
 */
export default function FlipCard({ name, back, onOpen, children, className = '', backClassName = '' }: {
  /** What the card is about, for screen readers. */
  name: string;
  back: () => React.ReactNode;
  /** A tap on the back opens the same details as a tap on the front. */
  onOpen: () => void;
  children: React.ReactNode;
  className?: string;
  backClassName?: string;
}) {
  const [live, setLive] = useState(false);
  const [turned, setTurned] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const turn = useRef<HTMLDivElement>(null);
  const backFace = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  // Resting angle: an odd number of half turns shows the back.
  const angle = useRef(0);
  const frontHeight = useRef(0);
  const swiped = useRef(false);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);

  const showsBack = () => Math.abs(angle.current / 180) % 2 === 1;
  const fit = () => {
    if (turn.current && backFace.current) turn.current.style.height =
      (showsBack() ? Math.max(frontHeight.current, backFace.current.offsetHeight) : frontHeight.current) + 'px';
  };
  // The back can grow after a payment is saved or the phone is rotated.
  useLayoutEffect(() => { if (live && turned) fit(); });

  /** Draws the back and turns 3D on, just before the card moves. */
  const wake = () => {
    clearTimeout(timer.current);
    if (live) return;
    const el = turn.current!;
    frontHeight.current = el.offsetHeight;
    el.style.height = frontHeight.current + 'px';
    flushSync(() => setLive(true));
  };
  const settle = (to: number, ms: number) => {
    const el = turn.current!;
    angle.current = to;
    const on = showsBack();
    void el.offsetWidth;
    el.style.transition = `transform ${ms}ms cubic-bezier(.32,.62,.24,1), height ${ms}ms ease`;
    el.style.transform = `rotateY(${to}deg)`;
    fit();
    setTurned(on);
    clearTimeout(timer.current);
    if (!on) timer.current = window.setTimeout(() => {
      angle.current = 0;
      el.removeAttribute('style');
      setLive(false);
    }, ms + 60);
  };
  const flipped = () => {
    feedback();
    if (learned()) return;
    try { localStorage.setItem(LEARNED, '1'); } catch { /* private browsing */ }
    window.dispatchEvent(new Event(LEARNED));
  };
  /** Where the card is right now, even if it is still turning. */
  const angleNow = () => {
    const rest = angle.current;
    const m = getComputedStyle(turn.current!).transform.match(/^matrix3d\((.+)\)/);
    if (!m) return rest;
    const v = m[1].split(',').map(Number);
    const seen = Math.atan2(-v[2], v[0]) * 180 / Math.PI;
    return rest + ((seen - rest) % 360 + 540) % 360 - 180;
  };

  const down = (e: React.PointerEvent) => {
    if (!e.isPrimary || e.button) return;
    swiped.current = false;
    // The outer 20px of a phone screen belongs to the browser's own back and forward swipe.
    if (e.pointerType === 'touch' && (e.clientX < 20 || e.clientX > window.innerWidth - 20)) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, width: root.current!.offsetWidth || 340,
      live: false, x0: 0, from: 0, at: 0, dx: 0, v: 0, lastX: e.clientX, lastT: e.timeStamp };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    if (!d.live) {
      const x = Math.abs(e.clientX - d.x), y = Math.abs(e.clientY - d.y);
      // Scrolling the page wins over turning the card.
      if (e.buttons === 0 || (y > 10 && y >= x)) { drag.current = null; return; }
      if (x < 10 || x < y * 1.2) return;
      wake();
      d.live = swiped.current = true;
      d.x0 = e.clientX;
      d.from = d.at = angleNow();
      try { root.current!.setPointerCapture(d.id); } catch { /* the finger already left */ }
      turn.current!.style.transition = 'none';
    }
    const dt = e.timeStamp - d.lastT;
    if (dt > 0) {
      d.v = .6 * (e.clientX - d.lastX) / dt + .4 * d.v;
      d.lastX = e.clientX;
      d.lastT = e.timeStamp;
    }
    d.dx = e.clientX - d.x0;
    d.at = Math.max(angle.current - 180, Math.min(angle.current + 180, d.from + d.dx / d.width * 200));
    if (!still()) turn.current!.style.transform = `rotateY(${d.at}deg)`;
  };
  const release = (e: React.PointerEvent, cancelled = false) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    drag.current = null;
    if (!d.live) return;
    if (e.timeStamp - d.lastT > 90) d.v = 0;
    const go = !cancelled && (Math.abs(d.dx) > d.width * .3
      || (Math.abs(d.dx) > 24 && Math.abs(d.v) > .35 && d.v * d.dx > 0));
    const to = angle.current + (go ? 180 * Math.sign(d.dx) : 0);
    settle(to, Math.max(200, TURN * Math.min(1, Math.abs(to - d.at) / 180)));
    if (go) flipped();
    window.setTimeout(() => { swiped.current = false; }, 350);
  };
  const press = (e: React.MouseEvent) => {
    e.stopPropagation();
    const on = !showsBack();
    wake();
    flushSync(() => settle(angle.current + (on ? 180 : -180), TURN));
    root.current!.querySelector<HTMLElement>(on ? '.flip-back > .flip-cue' : '.flip-front > .flip-cue')?.focus({ preventScroll: true });
    flipped();
  };

  const extras = (label: string) => <>
    <button type="button" className="flip-cue" aria-label={name + ': ' + label} onClick={press}>{arrows}</button>
    <span className="flip-dots" aria-hidden="true"/>
  </>;
  return <div ref={root} className={'flip ' + className} data-live={live || undefined} data-turned={turned || undefined}
    onPointerDown={down} onPointerMove={move} onPointerUp={release} onPointerCancel={e => release(e, true)}
    onDragStart={e => e.preventDefault()}
    onClickCapture={e => {
      // A swipe that started on Call, Remind or Record must not press it.
      if (swiped.current && e.detail) { swiped.current = false; e.stopPropagation(); e.preventDefault(); }
    }}>
    <div ref={turn} className="flip-turn">
      <div className="flip-front" inert={turned}>{children}{extras('show the back')}</div>
      {live && <div ref={backFace} className={'flip-back paper ' + backClassName} inert={!turned}
        onClick={e => { if (!(e.target as HTMLElement).closest('button,a')) onOpen(); }}>
        {back()}{extras('turn back')}
      </div>}
    </div>
  </div>;
}

/** One line of figures on a card's back. */
export function BackLine({ label, value, tone = '' }: { label: React.ReactNode; value: React.ReactNode; tone?: string }) {
  return <p className="flip-line"><span>{label}</span><b className={tone}>{value}</b></p>;
}

/** Shows how to turn a card until the first time someone does it. */
export function FlipHint() {
  const [show, setShow] = useState(() => !learned());
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!show) return;
    const hide = () => setShow(false);
    window.addEventListener(LEARNED, hide);
    const nudge = window.setTimeout(() => {
      const card = ref.current?.closest('.workspace-page')?.querySelector('.flip:not([data-live]) .flip-turn');
      if (still() || !card?.animate) return;
      const at = (deg: number, offset: number) => ({ transform: `perspective(900px) rotateY(${deg}deg)`, offset });
      card.animate([at(0, 0), at(-16, .35), at(9, .7), at(0, 1)], { duration: 1100, easing: 'ease-in-out' });
    }, 1200);
    return () => { window.removeEventListener(LEARNED, hide); clearTimeout(nudge); };
  }, [show]);
  if (!show) return null;
  return <p ref={ref} className="flex items-center gap-2 text-sm text-muted-foreground">
    <MoveHorizontal className="size-4 shrink-0"/>
    <span className="flip-touch">Swipe a card left or right to flip it.</span>
    <span className="flip-mouse">Drag a card sideways, or press its arrows, to flip it.</span>
  </p>;
}

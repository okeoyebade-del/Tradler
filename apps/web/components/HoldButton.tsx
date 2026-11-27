"use client";

import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";

const HOLD_MS = 900;

/**
 * Press-and-hold to confirm a money-moving action (release, cancel & refund).
 * Keyboard: hold Space/Enter. Fallback: "tap twice" mode for anyone who can't hold.
 */
export function HoldButton({
  label,
  onConfirm,
  disabled,
  danger = false,
}: {
  label: string;
  onConfirm: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  const progress = useMotionValue(0);
  const dash = useTransform(progress, (p) => 62.8 * (1 - p));
  const ctrl = useRef<ReturnType<typeof animate> | null>(null);
  const [twoStep, setTwoStep] = useState(false);
  const [armed, setArmed] = useState(false);
  const hintId = useId();

  // Never let a hold that started on an older screen complete: stop it when the button
  // is disabled (a transaction started) or unmounted (the order moved on).
  useEffect(() => {
    if (!disabled) return;
    ctrl.current?.stop();
    progress.set(0);
  }, [disabled, progress]);
  useEffect(() => () => ctrl.current?.stop(), []);

  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);

  const start = () => {
    if (disabled) return;
    ctrl.current?.stop();
    ctrl.current = animate(progress, 1, {
      duration: (HOLD_MS / 1000) * (1 - progress.get()),
      ease: "linear",
      onComplete: () => {
        progress.set(0);
        onConfirm();
      },
    });
  };
  const cancel = () => {
    if (progress.get() >= 1) return;
    ctrl.current?.stop();
    ctrl.current = animate(progress, 0, { duration: 0.25 * progress.get() + 0.05, ease: "easeOut" });
  };

  const color = danger ? "bg-red-solid" : "bg-accent-solid";

  if (twoStep) {
    return (
      <div className="flex flex-col gap-1.5">
        <button
          type="button"
          disabled={disabled}
          onClick={() => (armed ? (setArmed(false), onConfirm()) : setArmed(true))}
          className={`h-14 w-full rounded-full text-base font-medium text-white disabled:opacity-40 ${color}`}
        >
          {armed ? "Tap again to confirm" : label.replace(/^Hold to /, "").replace(/^./, (c) => c.toUpperCase())}
        </button>
        <button type="button" onClick={() => setTwoStep(false)} className="self-center p-2 text-[12.5px] text-subtle hover:text-text">
          Use press and hold
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      <motion.button
        type="button"
        disabled={disabled}
        aria-describedby={hintId}
        onPointerDown={start}
        onPointerUp={cancel}
        onPointerLeave={cancel}
        onPointerCancel={cancel}
        onBlur={cancel}
        onKeyDown={(e) => {
          if ((e.key === " " || e.key === "Enter") && !e.repeat) {
            e.preventDefault();
            start();
          }
        }}
        onKeyUp={(e) => (e.key === " " || e.key === "Enter") && cancel()}
        whileTap={{ scale: 0.97 }}
        className={`flex h-14 w-full touch-none select-none items-center justify-center gap-2.5 rounded-full text-base font-medium text-white shadow-[inset_0_1px_0_#FFFFFF1F] disabled:opacity-40 ${color}`}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" className="-rotate-90">
          <circle cx="12" cy="12" r="10" fill="none" stroke="#FFFFFF40" strokeWidth="2.5" />
          <motion.circle cx="12" cy="12" r="10" fill="none" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="62.8" style={{ strokeDashoffset: dash }} />
        </svg>
        {label}
      </motion.button>
      <span id={hintId} className="text-center text-xs text-subtle">Press and hold for about a second</span>
      <button type="button" onClick={() => setTwoStep(true)} className="self-center p-2 text-[12.5px] text-accent hover:text-accent-hover">
        Can&apos;t hold? Tap twice instead
      </button>
    </div>
  );
}

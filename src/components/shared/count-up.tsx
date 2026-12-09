"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Angka menghitung naik saat tampil. HTML awal tetap berisi nilai final
 * (benar tanpa JavaScript), animasi baru dimulai setelah mount.
 */
export function CountUp({ value, duration = 900 }: { value: number; duration?: number }) {
  const [mounted, setMounted] = useState(false);
  const [display, setDisplay] = useState(value);
  const frame = useRef<number | null>(null);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setMounted(true);
    if (reduce || value === 0) {
      setDisplay(value);
      return;
    }

    const start = performance.now();
    function tick(now: number) {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(value * eased));
      if (progress < 1) frame.current = requestAnimationFrame(tick);
    }
    frame.current = requestAnimationFrame(tick);
    return () => {
      if (frame.current) cancelAnimationFrame(frame.current);
    };
  }, [value, duration]);

  return (
    <span className="tabular" data-mounted={mounted ? "true" : undefined}>
      {display.toLocaleString("id-ID")}
    </span>
  );
}

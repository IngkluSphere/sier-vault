"use client";

import { useEffect, useRef } from "react";

/**
 * Lapisan interaktif untuk panel login: sorotan mengikuti kursor, ring dengan
 * jeda halus, dan tilt kartu pratinjau. Dekoratif (aria-hidden), nonaktif pada
 * perangkat sentuh.
 */
export function LoginBackdrop() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const layer = ref.current;
    const host = layer?.parentElement;
    if (!layer || !host) return;

    const ring = layer.querySelector<HTMLElement>("[data-ring]");
    const dot = layer.querySelector<HTMLElement>("[data-dot]");

    function handleMove(event: PointerEvent) {
      if (!host || !ring || !dot) return;
      const rect = host.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;

      host.style.setProperty("--mx", `${x.toFixed(1)}px`);
      host.style.setProperty("--my", `${y.toFixed(1)}px`);

      const rx = (0.5 - y / rect.height) * 4;
      const ry = (x / rect.width - 0.5) * 4;
      host.style.setProperty("--rx", `${rx.toFixed(2)}deg`);
      host.style.setProperty("--ry", `${ry.toFixed(2)}deg`);

      ring.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      dot.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      host.dataset.cursor = "visible";

      const target = (event.target as Element | null)?.closest?.("[data-cursor-hover]");
      host.dataset.cursorState = target ? "hover" : "idle";
    }

    function handleLeave() {
      if (!host) return;
      host.dataset.cursor = "hidden";
      host.dataset.cursorState = "idle";
      host.style.setProperty("--rx", "0deg");
      host.style.setProperty("--ry", "0deg");
    }

    host.addEventListener("pointermove", handleMove);
    host.addEventListener("pointerleave", handleLeave);
    return () => {
      host.removeEventListener("pointermove", handleMove);
      host.removeEventListener("pointerleave", handleLeave);
    };
  }, []);

  return (
    <div ref={ref} aria-hidden="true" className="pointer-events-none absolute inset-0">
      <div className="login-spotlight absolute inset-0" />
      <div data-ring className="login-cursor-ring" />
      <div data-dot className="login-cursor-dot" />
    </div>
  );
}

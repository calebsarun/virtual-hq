"use client";

import { useEffect, useState } from "react";
import { useWorld } from "@/state/world-store";

/** Brief location/event notice, e.g. "Entering AI Content Studio". */
export function Toast() {
  const toast = useWorld((s) => s.toast);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!toast) return;
    setVisible(true);
    const t = setTimeout(() => setVisible(false), 2200);
    return () => clearTimeout(t);
  }, [toast]);
  if (!toast) return null;
  return (
    <div
      className={`pointer-events-none absolute left-1/2 top-20 -translate-x-1/2 rounded-full px-5 py-2 text-sm tracking-wide transition-all duration-500 glass ${visible ? "opacity-100" : "-translate-y-2 opacity-0"}`}
      data-testid="toast"
    >
      {toast.text}
    </div>
  );
}

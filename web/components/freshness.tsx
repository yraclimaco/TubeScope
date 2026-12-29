"use client";

import { useEffect, useState } from "react";
import { longDate, shortDate } from "@/lib/format";
import { age, isDelayed } from "@/lib/freshness";

interface Meta {
  data_through: string;
  captured_at: string;
}

// Pages are static, so how old the data is has to be worked out in the visitor's browser.
function useNow(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** "Live · data through Dec 27, 2026 · updated 3 hours ago" */
export function Freshness({ meta }: { meta: Meta }) {
  const now = useNow();
  const delayed = now != null && isDelayed(meta.captured_at, now);
  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-white/[0.06] px-2.5 py-1 text-xs text-ink-2"
      title={`Chart captured ${new Date(meta.captured_at).toUTCString()}`} suppressHydrationWarning>
      <span className={`size-1.5 shrink-0 rounded-full ${now == null || delayed ? "bg-ink-3" : "bg-[#0ca30c]"}`} />
      {now != null && `${delayed ? "Delayed" : "Live"} · `}
      {now == null ? "Data" : "data"} through {longDate(meta.data_through)}
      {now != null && ` · updated ${age(meta.captured_at, now)}`}
    </span>
  );
}

/** Shown above every page only while the daily update is late. */
export function StaleNotice({ meta }: { meta: Meta }) {
  const now = useNow();
  if (now == null || !isDelayed(meta.captured_at, now)) return null;
  return (
    <p role="status" className="mx-auto mt-3 max-w-[1800px] rounded-lg bg-surface-2 px-4 py-2 text-sm text-ink-2">
      Today&apos;s update is late. You&apos;re seeing saved data through {shortDate(meta.data_through)}, last updated{" "}
      {age(meta.captured_at, now)}.
    </p>
  );
}

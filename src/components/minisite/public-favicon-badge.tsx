"use client";

import { useState, type ReactNode } from "react";

export function PublicFaviconBadge({ faviconUrl, children }: {
  faviconUrl?: string | null;
  children: ReactNode;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  return (
    <div aria-hidden="true" className="mx-auto grid size-12 place-items-center rounded-2xl border border-slate-200 bg-white p-2 text-[var(--primary)] shadow-xs">
      {faviconUrl && faviconUrl !== failedUrl ? (
        <img src={faviconUrl} alt="" width={28} height={28} className="size-7 object-contain" referrerPolicy="no-referrer" onError={() => setFailedUrl(faviconUrl)} />
      ) : children}
    </div>
  );
}

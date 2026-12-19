"use client";

import { useEffect, useRef } from "react";

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

const publisherId = process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID ?? "";
const slotId = process.env.NEXT_PUBLIC_ADSENSE_INLINE_SLOT_ID ?? "";

export default function InlineRightAdUnit() {
  const requestedRef = useRef(false);

  useEffect(() => {
    if (requestedRef.current || !publisherId || !slotId) return;
    requestedRef.current = true;
    window.adsbygoogle = window.adsbygoogle ?? [];
    window.adsbygoogle.push({});
  }, []);

  return (
    <aside aria-label="Advertisement" className="hidden h-[250px] w-[250px] shrink-0 items-center justify-center self-start overflow-hidden rounded-md border border-ink-200 bg-paper-50 lg:flex">
      <ins className="adsbygoogle" style={{ display: "inline-block", width: 250, height: 250 }} data-ad-client={publisherId} data-ad-slot={slotId} />
    </aside>
  );
}

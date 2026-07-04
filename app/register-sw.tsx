"use client";

import { useEffect } from "react";

// Registers the PWA service worker on the client. No-op where unsupported.
export default function RegisterSW() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);
  return null;
}

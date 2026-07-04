// Bridge to the native PencilKit plugin (Part B). Inside the Capacitor iPad app
// this calls the on-device recognizer; in a plain browser it's unavailable, so
// the UI hides the handwrite action. No web fallback here — Scribble in the
// note textarea already covers basic handwriting on iPadOS.

export type HandwritingCapture = { text: string; pngBase64: string };

interface CapacitorGlobal {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: { Handwriting?: { capture: () => Promise<HandwritingCapture> } };
  };
}

function plugin() {
  if (typeof window === "undefined") return null;
  const cap = (window as unknown as CapacitorGlobal).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap.Plugins?.Handwriting ?? null;
}

export function handwritingAvailable(): boolean {
  return plugin() !== null;
}

/** Present the PencilKit canvas and return the on-device recognition + ink PNG. */
export async function captureHandwriting(): Promise<HandwritingCapture | null> {
  const p = plugin();
  if (!p) return null;
  return p.capture();
}

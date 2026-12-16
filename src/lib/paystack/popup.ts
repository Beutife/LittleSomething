"use client";

/** Paystack InlineJS v2 (Popup). Loaded on demand from Paystack's CDN. */
const SRC = "https://js.paystack.co/v2/inline.js";

export interface PopupCallbacks {
  onSuccess?: (tx: { reference?: string; status?: string; message?: string }) => void;
  onCancel?: () => void;
  onError?: (err: { message?: string }) => void;
  onLoad?: () => void;
}
interface PaystackPopInstance {
  resumeTransaction(accessCode: string, callbacks?: PopupCallbacks): unknown;
}
type PaystackPopCtor = new () => PaystackPopInstance;

declare global {
  interface Window {
    PaystackPop?: PaystackPopCtor;
  }
}

let loading: Promise<PaystackPopCtor> | null = null;

export function loadPaystackPopup(timeoutMs = 10_000): Promise<PaystackPopCtor> {
  if (typeof window === "undefined") return Promise.reject(new Error("Popup needs a browser"));
  if (window.PaystackPop) return Promise.resolve(window.PaystackPop);
  if (loading) return loading;
  loading = new Promise<PaystackPopCtor>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Paystack took too long to load")), timeoutMs);
    const done = () => {
      clearTimeout(timer);
      if (window.PaystackPop) resolve(window.PaystackPop);
      else reject(new Error("Paystack failed to load"));
    };
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${SRC}"]`);
    const script = existing ?? document.createElement("script");
    script.addEventListener("load", done, { once: true });
    script.addEventListener("error", () => { clearTimeout(timer); reject(new Error("Paystack failed to load")); }, { once: true });
    if (!existing) {
      script.src = SRC;
      script.async = true;
      document.head.appendChild(script);
    }
  }).catch((e) => {
    loading = null; // allow a retry
    throw e;
  });
  return loading;
}

/**
 * Open Paystack Popup for a transaction initialised on our server.
 * The browser never sees the secret key; we only pass the access code.
 */
export async function openPaystackPopup(accessCode: string, callbacks: PopupCallbacks) {
  const Pop = await loadPaystackPopup();
  new Pop().resumeTransaction(accessCode, callbacks);
}

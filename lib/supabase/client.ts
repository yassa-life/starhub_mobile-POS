import { createBrowserClient } from "@supabase/ssr";

/** Tells components/Toasts whether the database answers. navigator.onLine only knows about the Wi-Fi, not the internet behind it. */
const watched: typeof fetch = async (input, init) => {
  try {
    const res = await fetch(input, init);
    dispatchEvent(new CustomEvent("connection", { detail: true }));
    return res;
  } catch (e) {
    if (!init?.signal?.aborted) dispatchEvent(new CustomEvent("connection", { detail: false }));
    throw e;
  }
};

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { fetch: watched } }
  );
}

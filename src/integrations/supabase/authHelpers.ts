import { createClient } from "@supabase/supabase-js";
import { createRecoverableAuthStorage } from "@/lib/authSession";
import { isGuestDocument } from "@/lib/site";
import type { Database } from "./types";
import { brokeredPreviewStorage } from "./previewAuthStorage";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const SUPABASE_PROJECT_ID = import.meta.env.VITE_SUPABASE_PROJECT_ID;
const GUEST_AUTH_STORAGE_KEY = "mmi:guest-auth:v1";

export const ACCOUNT_AUTH_STORAGE_KEY = `sb-${SUPABASE_PROJECT_ID}-auth-token`;

const accountStorage = createRecoverableAuthStorage(
  localStorage,
  ACCOUNT_AUTH_STORAGE_KEY,
);
const trialStorage = createRecoverableAuthStorage(
  sessionStorage,
  GUEST_AUTH_STORAGE_KEY,
);

function isNewSupabaseApiKey(value: string): boolean {
  return value.startsWith("sb_publishable_") || value.startsWith("sb_secret_");
}

function createSupabaseFetch(supabaseKey: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(
      typeof Request !== "undefined" && input instanceof Request
        ? input.headers
        : undefined,
    );
    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    }
    if (
      isNewSupabaseApiKey(supabaseKey) &&
      headers.get("Authorization") === `Bearer ${supabaseKey}`
    ) {
      headers.delete("Authorization");
    }
    headers.set("apikey", supabaseKey);
    return fetch(input, { ...init, headers });
  };
}

// Guest authentication stays in this tab and never overwrites an account session.
export const guestSupabase = createClient<Database>(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  {
    global: { fetch: createSupabaseFetch(SUPABASE_PUBLISHABLE_KEY) },
    auth: {
      storage: trialStorage,
      storageKey: GUEST_AUTH_STORAGE_KEY,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  },
);

export const clearLocalAuthSession = () => {
  const guest = isGuestDocument();
  const storage = guest ? trialStorage : accountStorage;
  storage.clearSession();

  if (!guest) {
    const previewStorage = brokeredPreviewStorage();
    for (const key of [
      ACCOUNT_AUTH_STORAGE_KEY,
      `${ACCOUNT_AUTH_STORAGE_KEY}-code-verifier`,
      `${ACCOUNT_AUTH_STORAGE_KEY}-user`,
    ]) {
      void previewStorage?.removeItem(key);
    }
  }
};

// Google sign-up cannot carry custom metadata through the OAuth round-trip the way email sign-up
// passes it via auth.signUp's options.data, so the consent ticked just before the redirect is
// stashed here and applied to the profile once AuthContext sees the resulting SIGNED_IN event.
const KEY = "intrvue:pending-consent:v1";

export interface PendingConsent {
  termsAcceptedVersion: string;
  privacyAcceptedVersion: string;
  marketingOptIn: boolean;
}

export function rememberPendingConsent(consent: PendingConsent) {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({ ...consent, expires: Date.now() + 10 * 60 * 1000 }),
    );
  } catch {
    /* Storage may be disabled; the server-side default (no marketing, no recorded version) applies. */
  }
}

/** Reads and clears the pending consent in one step — it must only ever be applied once. */
export function takePendingConsent(): PendingConsent | null {
  try {
    const raw = localStorage.getItem(KEY);
    localStorage.removeItem(KEY);
    const value = JSON.parse(raw || "null");
    if (!value || typeof value.expires !== "number" || value.expires < Date.now())
      return null;
    return {
      termsAcceptedVersion: String(value.termsAcceptedVersion || ""),
      privacyAcceptedVersion: String(value.privacyAcceptedVersion || ""),
      marketingOptIn: !!value.marketingOptIn,
    };
  } catch {
    return null;
  }
}

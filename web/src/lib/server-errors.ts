import { isApiError } from "../api/client";
import type { FieldErrors } from "./validation";

const sentence = (s: string) => {
  const t = s.trim().replace(/[.\s]+$/, "");
  return t.charAt(0).toUpperCase() + t.slice(1) + ".";
};

/**
 * Splits an api error into the field it belongs to, when it names one, and
 * whatever is left for the form-level alert.
 */
export function mapServerError(error: unknown): { fields: FieldErrors; form: unknown } {
  if (!error) return { fields: {}, form: null };
  if (isApiError(error, 409)) return { fields: { email: "Another user already uses this email." }, form: null };
  if (isApiError(error, 422) && error.detail) {
    // internal/user/user.go: "invalid user: name must be at most 50 characters", ...
    const d = error.detail.replace(/^invalid user:\s*/i, "");
    if (/^name and email/i.test(d)) return { fields: {}, form: error };
    if (/^name\b/i.test(d)) return { fields: { name: sentence(d) }, form: null };
    if (/^email\b/i.test(d) || /plain address/i.test(d)) return { fields: { email: sentence(d) }, form: null };
  }
  return { fields: {}, form: error };
}

// Mirrors validate() in internal/user/user.go, so most mistakes are caught
// before a round trip. The api stays the source of truth.

export const NAME_MAX = 50;
export const EMAIL_MAX = 200;

export interface UserDraft {
  name: string;
  email: string;
}

export type FieldErrors = Partial<Record<keyof UserDraft, string>>;

/** Same normalisation as the api: trimmed name, trimmed lowercase email. */
export function normalize(d: UserDraft): UserDraft {
  return { name: d.name.trim(), email: d.email.trim().toLowerCase() };
}

// Go counts runes, not UTF-16 units: spread iterates code points.
export const runes = (s: string) => [...s].length;

// A bare addr-spec: no display name, angle brackets, spaces or comments.
const plainAddress = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+$/;

export function validate(raw: UserDraft): FieldErrors {
  const d = normalize(raw);
  const errors: FieldErrors = {};

  if (d.name === "") errors.name = "Enter a name.";
  else if (runes(d.name) > NAME_MAX) errors.name = `Use at most ${NAME_MAX} characters.`;

  if (d.email === "") errors.email = "Enter an email address.";
  else if (runes(d.email) > EMAIL_MAX) errors.email = `Use at most ${EMAIL_MAX} characters.`;
  else if (!plainAddress.test(d.email) || d.email.startsWith(".") || d.email.includes("..")) {
    errors.email = "Use a plain address like name@example.com.";
  }

  return errors;
}

export const hasErrors = (e: FieldErrors) => Object.keys(e).length > 0;

/** The PATCH body: only fields whose normalised value differs from the stored one. */
export function diff(stored: UserDraft, draft: UserDraft): Partial<UserDraft> {
  const n = normalize(draft);
  const out: Partial<UserDraft> = {};
  if (n.name !== stored.name) out.name = n.name;
  if (n.email !== stored.email) out.email = n.email;
  return out;
}

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const date = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const relative = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));
export const formatDate = (iso: string) => date.format(new Date(iso));

const steps: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 31_536_000],
  ["month", 2_592_000],
  ["day", 86_400],
  ["hour", 3_600],
  ["minute", 60],
];

/** "3 hours ago", falling back to "just now" under a minute. */
export function formatRelative(iso: string, now = Date.now()): string {
  const secs = Math.round((new Date(iso).getTime() - now) / 1000);
  for (const [unit, size] of steps) {
    if (Math.abs(secs) >= size) return relative.format(Math.round(secs / size), unit);
  }
  return "just now";
}

export const formatCount = (n: number) => new Intl.NumberFormat().format(n);

/** Up to two initials for the monogram. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  // Spread by code point, so an emoji or accented initial stays whole.
  const head = (s: string | undefined) => (s ? ([...s][0] ?? "") : "");
  const first = head(parts[0]) || "?";
  const last = parts.length > 1 ? head(parts[parts.length - 1]) : "";
  return (first + last).toUpperCase();
}

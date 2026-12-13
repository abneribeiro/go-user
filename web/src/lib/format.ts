const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const relative = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));

// Each unit's size in seconds, and how many of it make the next one.
const steps: [Intl.RelativeTimeFormatUnit, number, number][] = [
  ["minute", 60, 60],
  ["hour", 3_600, 24],
  ["day", 86_400, 30],
  ["month", 2_592_000, 12],
  ["year", 31_536_000, Infinity],
];

/** "3 hours ago", falling back to "just now" under a minute. */
export function formatRelative(iso: string, now = Date.now()): string {
  const secs = Math.round((new Date(iso).getTime() - now) / 1000);
  if (Math.abs(secs) < 60) return "just now";
  // Rounded first, so 59m40s reads "1 hour ago", not "60 minutes ago".
  for (const [unit, size, next] of steps) {
    const n = Math.round(secs / size);
    if (Math.abs(n) < next) return relative.format(n, unit);
  }
  return "just now";
}

export const formatCount = (n: number) => new Intl.NumberFormat().format(n);

/** Up to two initials for the monogram. */
export function initials(name: string): string {
  // Words that start with a letter, digit or emoji: "(theirs)" gives no "(".
  const parts = name.match(/[\p{L}\p{N}\p{Extended_Pictographic}]\S*/gu) ?? [];
  // By code point, so an emoji initial is not cut in half.
  const head = (s: string | undefined) => (s ? ([...s][0] ?? "") : "");
  const first = head(parts[0]) || "?";
  const last = parts.length > 1 ? head(parts[parts.length - 1]) : "";
  return (first + last).toUpperCase();
}

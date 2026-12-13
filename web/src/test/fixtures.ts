import type { User } from "../api/types";

export const ana: User = {
  id: 1,
  name: "Ana",
  email: "ana@example.com",
  version: 3,
  created_at: "2026-01-01T10:00:00Z",
  updated_at: "2026-01-02T10:00:00Z",
};

/** Newest first, the way the api orders them; the newest is Ana Souza. */
export function makeUsers(n: number): User[] {
  return Array.from({ length: n }, (_, i) => {
    const id = n - i;
    return id === n ? { ...ana, id, name: "Ana Souza" } : { ...ana, id, name: `User ${id}`, email: `user${id}@example.com` };
  });
}

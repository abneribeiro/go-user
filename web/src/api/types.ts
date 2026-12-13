// Mirrors internal/user/user.go and the list envelope in internal/user/handler.go.

export interface User {
  id: number;
  name: string;
  email: string;
  /** Bumped on every update; the ETag is this number quoted. */
  version: number;
  created_at: string;
  updated_at: string;
}

export interface Page<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

/** RFC 9457 body written by internal/problem. */
export interface Problem {
  type: string;
  title: string;
  status: number;
  detail?: string;
}

export interface CreateUserInput {
  name: string;
  email: string;
}

/** PATCH body: only the fields that changed are sent. */
export type UpdateUserInput = Partial<CreateUserInput>;

/** A user together with the ETag that must go back in If-Match. */
export interface Versioned<T> {
  data: T;
  etag: string;
}

export const MAX_LIMIT = 100;
export const DEFAULT_LIMIT = 20;

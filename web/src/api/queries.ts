import { QueryClient, createMutation, createQuery, keepPreviousData, skipToken, useQueryClient } from "@tanstack/svelte-query";
import { ApiError, checkReady, createUser, deleteUser, getUser, listUsers, updateUser, type ListParams } from "./client";
import type { CreateUserInput, UpdateUserInput, User, Versioned } from "./types";

export const keys = {
  users: ["users"] as const,
  list: (p: ListParams) => ["users", "list", p.limit, p.offset] as const,
  detail: (id: number | null) => ["users", "detail", id] as const,
  ready: ["ready"] as const,
};

export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 10_000,
        // A 4xx will not change on retry; only the network and 5xx get one more try.
        retry: (count, err) => count < 1 && (!(err instanceof ApiError) || err.status === 0 || err.status >= 500),
      },
      mutations: { retry: false },
    },
  });
}

// Options are accessors so the queries follow reactive arguments ($state, $derived).

export function useUsers(params: () => ListParams) {
  return createQuery(() => {
    const p = params();
    return {
      queryKey: keys.list(p),
      queryFn: ({ signal }) => listUsers(p, signal),
      placeholderData: keepPreviousData,
    };
  });
}

export function useUser(id: () => number | null) {
  return createQuery(() => {
    const n = id();
    return {
      queryKey: keys.detail(n),
      queryFn: n === null ? skipToken : ({ signal }) => getUser(n, signal),
    };
  });
}

export function useReady() {
  return createQuery(() => ({
    queryKey: keys.ready,
    queryFn: ({ signal }) => checkReady(signal),
    refetchInterval: 15_000,
    retry: false,
  }));
}

function useStore() {
  const qc = useQueryClient();
  return {
    put: (v: Versioned<User>) => qc.setQueryData(keys.detail(v.data.id), v),
    dropLists: () => qc.invalidateQueries({ queryKey: [...keys.users, "list"] }),
    forget: (id: number) => qc.removeQueries({ queryKey: keys.detail(id) }),
  };
}

export function useCreateUser() {
  const s = useStore();
  return createMutation(() => ({
    mutationFn: (input: CreateUserInput) => createUser(input),
    onSuccess: (v: Versioned<User>) => {
      s.put(v);
      return s.dropLists();
    },
  }));
}

export interface UpdateVars {
  id: number;
  patch: UpdateUserInput;
  etag: string;
}

export function useUpdateUser() {
  const s = useStore();
  return createMutation(() => ({
    mutationFn: ({ id, patch, etag }: UpdateVars) => updateUser(id, patch, etag),
    onSuccess: (v: Versioned<User>) => {
      s.put(v);
      return s.dropLists();
    },
  }));
}

export function useDeleteUser() {
  const s = useStore();
  return createMutation(() => ({
    mutationFn: (id: number) => deleteUser(id),
    // A 404 means it is already gone: the cache is cleaned up either way.
    onSettled: (_data: void | undefined, err: Error | null, id: number) => {
      if (!err || (err instanceof ApiError && err.status === 404)) s.forget(id);
      return s.dropLists();
    },
  }));
}

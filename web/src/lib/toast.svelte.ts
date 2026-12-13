import { getContext, setContext } from "svelte";

interface Toast {
  id: number;
  text: string;
}

export class Toaster {
  items = $state<Toast[]>([]);
  #next = 0;

  push = (text: string) => {
    const id = ++this.#next;
    this.items = [...this.items.slice(-2), { id, text }];
    setTimeout(() => (this.items = this.items.filter((t) => t.id !== id)), 3500);
  };
}

const KEY = Symbol("toaster");

export function provideToaster(): Toaster {
  return setContext(KEY, new Toaster());
}

export function useToast(): Toaster["push"] {
  const t = getContext<Toaster | undefined>(KEY);
  if (!t) throw new Error("useToast must be used inside <App>");
  return t.push;
}

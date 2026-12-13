import { getContext, setContext } from "svelte";

export type Tone = "info" | "error";
export interface Toast {
  id: number;
  text: string;
  tone: Tone;
}

export class Toaster {
  items = $state<Toast[]>([]);
  #next = 0;

  push = (text: string, tone: Tone = "info") => {
    const id = ++this.#next;
    this.items = [...this.items.slice(-2), { id, text, tone }];
    setTimeout(() => (this.items = this.items.filter((t) => t.id !== id)), tone === "error" ? 6000 : 3500);
  };
}

const KEY = Symbol("toaster");

export function provideToaster(t = new Toaster()): Toaster {
  return setContext(KEY, t);
}

export function useToast(): Toaster["push"] {
  const t = getContext<Toaster | undefined>(KEY);
  if (!t) throw new Error("useToast must be used inside <App>");
  return t.push;
}

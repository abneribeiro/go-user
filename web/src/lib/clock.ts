import { createSubscriber } from "svelte/reactivity";

let now = Date.now();

// Ticks only while something on screen reads the time.
const subscribe = createSubscriber((update) => {
  now = Date.now();
  const timer = setInterval(() => {
    now = Date.now();
    update();
  }, 30_000);
  return () => clearInterval(timer);
});

/** The current time, re-read by effects every 30 seconds. */
export function currentTime(): number {
  subscribe();
  return now;
}

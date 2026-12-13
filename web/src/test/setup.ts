import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";

// @testing-library/svelte unmounts after each test on its own, vitest globals being on.
afterEach(() => vi.unstubAllGlobals());

// jsdom has no showModal/close on <dialog>: a minimal stand-in, only when missing.
if (typeof HTMLDialogElement !== "undefined") {
  const proto = HTMLDialogElement.prototype;
  if (typeof proto.showModal !== "function") {
    proto.showModal = function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
  }
  if (typeof proto.close !== "function") {
    proto.close = function (this: HTMLDialogElement) {
      if (!this.hasAttribute("open")) return;
      this.removeAttribute("open");
      this.dispatchEvent(new Event("close"));
    };
  }
}

// jsdom does not implement scrolling; the router scrolls to the top on push.
window.scrollTo = () => {};

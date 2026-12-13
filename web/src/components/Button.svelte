<script lang="ts">
  import type { HTMLButtonAttributes } from "svelte/elements";

  type Variant = "default" | "primary" | "danger" | "danger-solid" | "ghost";

  interface Props extends HTMLButtonAttributes {
    variant?: Variant;
    size?: "md" | "sm";
    pending?: boolean;
  }

  let { variant = "default", size = "md", pending = false, class: cls, type = "button", onclick, children, ...rest }: Props = $props();
</script>

<!-- Pending is aria-disabled, not disabled: disabling the focused button would drop its focus. -->
<button
  {type}
  class={["btn", variant !== "default" && `btn-${variant}`, size === "sm" && "btn-sm", cls]}
  aria-disabled={pending || undefined}
  aria-busy={pending || undefined}
  {...rest}
  onclick={(e) => {
    if (pending) e.preventDefault();
    else onclick?.(e);
  }}
>
  {#if pending}<span class="spinner" aria-hidden="true"></span>{/if}
  {@render children?.()}
</button>

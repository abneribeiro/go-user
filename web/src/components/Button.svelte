<script lang="ts">
  import type { HTMLButtonAttributes } from "svelte/elements";

  type Variant = "default" | "primary" | "danger" | "danger-solid" | "ghost";

  interface Props extends HTMLButtonAttributes {
    variant?: Variant;
    size?: "md" | "sm";
    pending?: boolean;
  }

  let {
    variant = "default",
    size = "md",
    pending = false,
    class: cls,
    type = "button",
    "aria-disabled": ariaDisabled,
    onclick,
    children,
    ...rest
  }: Props = $props();

  const inert = $derived(pending || ariaDisabled === true || ariaDisabled === "true");
</script>

<!-- Pending or aria-disabled, not disabled: a disabled button would drop the focus it has. -->
<button
  {type}
  class={["btn", variant !== "default" && `btn-${variant}`, size === "sm" && "btn-sm", cls]}
  aria-disabled={pending || ariaDisabled}
  aria-busy={pending || undefined}
  {...rest}
  onclick={(e) => {
    if (inert) e.preventDefault();
    else onclick?.(e);
  }}
>
  {#if pending}<span class="spinner" aria-hidden="true"></span>{/if}
  {@render children?.()}
</button>

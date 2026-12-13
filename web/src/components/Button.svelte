<script lang="ts">
  import type { HTMLButtonAttributes } from "svelte/elements";

  type Variant = "default" | "primary" | "danger" | "danger-solid" | "ghost";

  interface Props extends HTMLButtonAttributes {
    variant?: Variant;
    size?: "md" | "sm";
    /** Shows a spinner and disables the button while an action runs. */
    pending?: boolean;
  }

  let { variant = "default", size = "md", pending = false, disabled, class: cls, type = "button", children, ...rest }: Props = $props();
</script>

<button
  {type}
  class={["btn", variant !== "default" && `btn-${variant}`, size === "sm" && "btn-sm", cls]}
  disabled={disabled || pending}
  aria-busy={pending || undefined}
  {...rest}
>
  {#if pending}<span class="spinner" aria-hidden="true"></span>{/if}
  {@render children?.()}
</button>

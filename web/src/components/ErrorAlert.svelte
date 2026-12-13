<script lang="ts">
  import { isApiError } from "../api/client";
  import Button from "./Button.svelte";

  interface Props {
    error: unknown;
    title?: string;
    onretry?: () => void;
  }

  let { error, title, onretry }: Props = $props();

  // Shows what the api said, plus the request id to find it in the server log.
  const api = $derived(isApiError(error) ? error : null);
  const heading = $derived(title ?? api?.title ?? "Something went wrong");
  const detail = $derived(api ? api.detail : error instanceof Error ? error.message : undefined);
</script>

<div class="alert" role="alert">
  <p class="alert-title">{heading}</p>
  {#if detail && detail !== heading}<p>{detail}</p>{/if}
  {#if api?.requestId}<p class="request-id">Request ID: {api.requestId}</p>{/if}
  {#if onretry}
    <Button size="sm" class="alert-retry" onclick={onretry}>Try again</Button>
  {/if}
</div>

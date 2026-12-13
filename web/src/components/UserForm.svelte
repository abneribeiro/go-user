<script lang="ts">
  import type { Snippet } from "svelte";
  import { mapServerError } from "../lib/server-errors";
  import { EMAIL_MAX, NAME_MAX, hasErrors, normalize, validate, type UserDraft } from "../lib/validation";
  import Button from "./Button.svelte";
  import ErrorAlert from "./ErrorAlert.svelte";
  import Field from "./Field.svelte";

  type Key = keyof UserDraft;
  const order: Key[] = ["name", "email"];

  interface Props {
    value: UserDraft;
    onchange: (next: UserDraft) => void;
    /** Called with the normalised draft once it passes client validation. */
    onsubmit: (draft: UserDraft) => void;
    submitLabel: string;
    pending?: boolean;
    /** The last api error; field errors are mapped onto the inputs. */
    error?: unknown;
    errorTitle?: string;
    /** false disables the submit button (for example when nothing changed). */
    canSubmit?: boolean;
    /** Quiet text next to the actions, such as "No changes". */
    status?: string | null;
    /** Extra actions after the submit button. */
    secondary?: Snippet;
    /** Rendered between the fields and the actions. */
    children?: Snippet;
    autofocus?: boolean;
  }

  let {
    value,
    onchange,
    onsubmit,
    submitLabel,
    pending = false,
    error = null,
    errorTitle,
    canSubmit = true,
    status = null,
    secondary,
    children,
    autofocus = false,
  }: Props = $props();

  const inputs: Partial<Record<Key, HTMLInputElement>> = $state({});

  // Go counts runes; spread counts code points the same way.
  const runes = (s: string) => [...s].length;

  /** "42 of 50 characters", only once the value gets close to the limit. */
  function counter(v: string, max: number): string | undefined {
    const n = runes(v.trim());
    return n >= max - 10 ? `${n} of ${max} characters` : undefined;
  }

  // Client errors appear after the first submit attempt, then follow every keystroke.
  let attempted = $state(false);
  // A server field error stays until that field is edited; keyed by the error
  // object so a new response shows again.
  let edited = $state.raw<{ error: unknown; keys: Key[] }>({ error: null, keys: [] });

  const client = $derived(attempted ? validate(value) : {});
  const server = $derived(mapServerError(error));
  const cleared = $derived(edited.error === error ? edited.keys : []);
  const errorFor = (k: Key) => client[k] ?? (cleared.includes(k) ? undefined : server.fields[k]);

  // A 409 or 422 lands on a field: move focus there so it is announced.
  $effect(() => {
    const fields = mapServerError(error).fields;
    const k = order.find((key) => fields[key]);
    if (k) inputs[k]?.focus();
  });

  function change(k: Key, v: string) {
    edited = { error, keys: edited.error === error ? [...edited.keys, k] : [k] };
    onchange({ ...value, [k]: v });
  }

  function submit(e: SubmitEvent) {
    e.preventDefault();
    if (pending || !canSubmit) return;
    attempted = true;
    const errs = validate(value);
    if (hasErrors(errs)) {
      const first = order.find((k) => errs[k]);
      if (first) inputs[first]?.focus();
      return;
    }
    onsubmit(normalize(value));
  }
</script>

<form class="form user-form" onsubmit={submit} novalidate>
  <Field
    label="Name"
    name="name"
    bind:value={() => value.name, (v) => change("name", v)}
    bind:input={inputs.name}
    error={errorFor("name")}
    hint={counter(value.name, NAME_MAX)}
    autocomplete="name"
    autocapitalize="words"
    spellcheck={false}
    {autofocus}
  />
  <Field
    label="Email"
    name="email"
    type="email"
    inputmode="email"
    bind:value={() => value.email, (v) => change("email", v)}
    bind:input={inputs.email}
    error={errorFor("email")}
    hint={counter(value.email, EMAIL_MAX)}
    autocomplete="email"
    autocapitalize="none"
    spellcheck={false}
  />
  {#if server.form}<ErrorAlert error={server.form} title={errorTitle} />{/if}
  {@render children?.()}
  <div class="form-actions">
    <Button type="submit" variant="primary" {pending} disabled={!canSubmit}>{submitLabel}</Button>
    {@render secondary?.()}
    {#if status}<span class="form-status muted">{status}</span>{/if}
  </div>
</form>

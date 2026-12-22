<script lang="ts">
	import { m } from '#paraglide/messages.js';
	import CopyButton from './CopyButton.svelte';
	import { code, focusMark, mainButton, problem, quietButton } from './look';

	/** Null when the server does not show the codes. The second factor is set up all the same. */
	let { codes }: { codes: string[] | null } = $props();

	let saved = $state(false);
	let reminded = $state(false);
	let tick: HTMLInputElement | undefined = $state();

	const file = $derived(
		'data:text/plain;charset=utf-8,' +
			encodeURIComponent(['CISO Assistant', m.recoveryCodes(), '', ...(codes ?? []), ''].join('\n'))
	);

	// The codes are gone with the next page, so the way there is open only after the tick.
	function leave(event: MouseEvent) {
		if (!codes || saved) return;
		event.preventDefault();
		reminded = true;
		tick?.focus();
	}
</script>

{#if codes}
	<p>{m.forkMfaCodesWhy()}</p>
	<ul
		class="{code} grid grid-cols-[repeat(auto-fill,minmax(min(8.5rem,100%),1fr))] gap-x-6 gap-y-1 rounded-base border border-surface-500 p-2 sm:p-4 dark:border-surface-400"
	>
		{#each codes as one (one)}
			<li>{one}</li>
		{/each}
	</ul>
	<div class="flex flex-wrap items-center gap-2">
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- a file made on this page -->
		<a class={quietButton} href={file} download="ciso-assistant-recovery-codes.txt">
			<i class="fa-solid fa-download" aria-hidden="true"></i>
			{m.download()}
		</a>
		<CopyButton text={codes.join('\n')} />
	</div>
	<div class="space-y-1">
		<label class="flex min-h-11 w-fit cursor-pointer items-center gap-3 font-semibold">
			<input
				type="checkbox"
				class="checkbox {focusMark} size-6 shrink-0 border border-surface-500 dark:border-surface-400"
				bind:checked={saved}
				bind:this={tick}
				aria-describedby={reminded && !saved ? 'codes-error' : undefined}
			/>
			{m.forkMfaCodesSaved()}
		</label>
		{#if reminded && !saved}
			<p id="codes-error" class={problem} role="alert">{m.forkMfaCodesNotSaved()}</p>
		{/if}
	</div>
{:else}
	<p>{m.forkMfaCodesMissing()}</p>
{/if}

<!-- A full page load: nothing of this page stays in memory. -->
<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the start page -->
<a class={mainButton} href="/" data-sveltekit-reload onclick={leave}>{m.continue()}</a>

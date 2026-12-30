<script lang="ts">
	interface Props {
		text: string;
		actions: { label: string; run: () => unknown }[];
		/** Something went wrong, so it is read out at once. */
		isProblem?: boolean;
		testid: string;
	}

	let { text, actions, isProblem = false, testid }: Props = $props();
</script>

<!-- A problem stays in view, however far down in the text the writer is. On a wide
     screen it covers the version history, not the text. -->
<div
	role={isProblem ? 'alert' : 'status'}
	data-testid={testid}
	class="mx-6 mt-4 flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 text-sm compact:mx-3 {isProblem
		? 'fixed z-40 inset-x-0 bottom-[max(0.5rem,env(safe-area-inset-bottom))] shadow-lg md:left-auto md:w-72 border-red-300 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-950 dark:text-red-200'
		: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200'}"
>
	<p class="min-w-0 flex-1 basis-60">{text}</p>
	{#each actions as action (action.label)}
		<button
			type="button"
			class="btn btn-sm {isProblem ? 'preset-tonal-error' : 'preset-tonal-warning'}"
			onclick={() => action.run()}
		>
			{action.label}
		</button>
	{/each}
</div>

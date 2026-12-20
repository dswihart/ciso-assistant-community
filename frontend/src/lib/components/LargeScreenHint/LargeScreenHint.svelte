<script lang="ts">
	import { m } from '#paraglide/messages.js';

	/**
	 * Small dismissible hint shown below md on pan/zoom visualisation pages that are not
	 * designed for phones. Uses the `bestViewedOnLargerScreen` message; renders nothing until
	 * that key exists in messages/*.json (no hard-coded text).
	 */
	const message: (() => string) | undefined = (m as Record<string, any>).bestViewedOnLargerScreen;
	const closeLabel: (() => string) | undefined = (m as Record<string, any>).close;

	let dismissed = $state(false);
</script>

{#if message && !dismissed}
	<div
		class="md:hidden mb-2 flex items-start gap-2 rounded-lg border border-surface-200-800 bg-surface-100-900 px-3 py-2 text-sm text-surface-700-300"
		role="note"
		data-testid="large-screen-hint"
	>
		<i class="fa-solid fa-desktop mt-0.5 shrink-0"></i>
		<span class="flex-1">{message()}</span>
		<button
			type="button"
			class="shrink-0 min-w-11 min-h-11 -my-2 -mr-2 flex items-center justify-center rounded-lg hover:bg-surface-200-800"
			aria-label={closeLabel?.() ?? ''}
			onclick={() => (dismissed = true)}
		>
			<i class="fa-solid fa-xmark"></i>
		</button>
	</div>
{/if}

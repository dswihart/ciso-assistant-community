<script lang="ts">
	import { m } from '#paraglide/messages.js';
	import { askBeforeLeaving } from './leaving';
	import type { Saver } from './saver.svelte';

	interface Props {
		saver: Saver;
		/** Runs after "Try again" saved everything. */
		recovered?: () => void;
		class?: string;
	}

	let { saver, recovered, class: className = '' }: Props = $props();

	const failed = $derived(saver.failed);

	async function retry() {
		if (!failed.length) return;
		if (await saver.retry()) recovered?.();
	}

	askBeforeLeaving({
		unsaved: () => saver.unsaved,
		settle: () => saver.settle(),
		closing: () => saver.flush(true),
		dropped: () => saver.forget()
	});
</script>

<svelte:window ononline={retry} />
<!-- A phone may end a page in the background without a word. -->
<svelte:document
	onvisibilitychange={() => document.visibilityState === 'hidden' && saver.flush(true)}
/>

<div class={className} data-testid="save-state">
	<p role="status" class="text-right text-xs text-surface-600-400">
		{#if saver.saving}{m.saving()}{:else if !failed.length && saver.savedOnce}{m.saved()}{/if}
	</p>
	{#if failed.length}
		<!-- On a phone at the bottom of the window: the toolbar around this scrolls away there. -->
		<div
			role="alert"
			data-testid="save-problem"
			class="flex flex-wrap items-start gap-3 compact:fixed compact:inset-x-2 compact:bottom-[max(0.5rem,env(safe-area-inset-bottom))] compact:z-40 compact:shadow-lg rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950 dark:text-red-200"
		>
			<div class="min-w-0 flex-1 basis-60">
				<p class="font-semibold">
					<i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>
					{m.forkWorkNotSaved()}
				</p>
				<ul class="max-h-[min(10rem,30vh)] space-y-2 overflow-y-auto">
					{#each failed as item (item.key)}
						<li>
							<span class="font-medium">{item.label}</span>: {item.reason}
							<button type="button" class="underline" onclick={() => saver.undo(item.key)}>
								{m.forkWorkUndo()}
							</button>
						</li>
					{/each}
				</ul>
			</div>
			<button type="button" class="btn btn-sm preset-filled-error-500" onclick={retry}>
				<i class="fa-solid fa-rotate" aria-hidden="true"></i>
				{m.forkWorkTryAgain()}
			</button>
		</div>
	{/if}
</div>

<script lang="ts">
	import { page } from '$app/state';
	import { m } from '#paraglide/messages.js';
	import { getLocale } from '#paraglide/runtime.js';
	import { annualCost } from './annualCost.js';
	import { currencyOf } from './costOrder.js';

	interface Props {
		/** The record of the row. An old control can have a text as its cost. */
		meta?: { cost?: { currency?: string } | string | null };
		/** `0.00` is a control without a cost. Without a value the server gave no answer. */
		cell?: string | null;
	}
	let { meta, cell }: Props = $props();

	const currency = $derived(currencyOf(meta ?? {}, page.data?.settings?.currency));
	const text = $derived(annualCost(cell, currency, getLocale()));
</script>

<!-- Same type and same dashes as the plain cells of ModelTable.svelte. -->
<div data-testid="model-table-td-array-elem" class="font-typo-base">
	{#if text}
		{text}
	{:else if cell == null}
		<span class="text-surface-600-400">{m.informationNotAvailable()}</span>
	{:else}
		<span class="text-surface-400-600">--</span>
	{/if}
</div>

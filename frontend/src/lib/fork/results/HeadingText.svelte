<script lang="ts">
	import { page } from '$app/state';
	import { m } from '#paraglide/messages.js';
	import { currenciesOf } from './costOrder.js';

	interface Props {
		/** The column of a table. */
		column: string;
		text: string;
		rows?: { meta?: any }[];
	}
	let { column, text, rows = [] }: Props = $props();

	const several = $derived(
		column === 'annual_cost' &&
			currenciesOf(
				rows.map((row) => row.meta ?? {}),
				page.data?.settings?.currency
			) > 1
	);
</script>

{#if several}<span title={m.forkCostOrder()}>{text}</span>{:else}{text}{/if}

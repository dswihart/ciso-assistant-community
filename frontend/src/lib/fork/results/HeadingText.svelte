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

{#if several}
	<!-- A mouse shows the title. A finger cannot, so there the words stand below the heading as soon as
	     somebody sorts by it. -->
	<span title={m.forkCostOrder()}>{text} <small>{m.forkCostOrder()}</small></span>
{:else}{text}{/if}

<style>
	small {
		display: none;
	}
	@media screen and (hover: none) and (pointer: coarse) {
		:global(th:is([aria-sort='ascending'], [aria-sort='descending'])) small {
			display: block;
			width: 14rem;
			max-width: 60vw;
			font-size: 0.75rem;
			font-weight: 400;
			line-height: 1.3;
			white-space: normal;
			text-transform: none;
		}
	}
</style>

<script lang="ts">
	import { isDark } from '#lib/utils/helpers.js';
	import type { RiskMatrixJsonDefinition } from '#lib/utils/types.js';
	import { m } from '#paraglide/messages.js';

	interface Props {
		parsedRiskMatrix: RiskMatrixJsonDefinition;
	}

	let { parsedRiskMatrix }: Props = $props();

	let classesCellText = $derived((backgroundHexColor: string | undefined | null): string => {
		if (!backgroundHexColor) return '';
		return isDark(backgroundHexColor) ? 'text-white' : 'text-surface-950';
	});
</script>

<div class="w-full flex flex-col justify-start mt-4">
	<h3 class="flex font-semibold m-2 text-md">{m.riskLevels()}</h3>
	<div class="flex justify-start mx-2">
		<!-- svelte-ignore a11y_no_redundant_roles -->
		<table role="table" class="w-auto border-separate" style="border-spacing: 0 6px;">
			<tbody role="rowgroup">
				{#each parsedRiskMatrix.risk as riskItem}
					<tr role="row">
						<td
							role="cell"
							class="text-center px-3 py-1.5 font-semibold md:whitespace-nowrap print:whitespace-nowrap rounded-md {classesCellText(
								riskItem.hexcolor
							)}"
							style="background-color: {riskItem.hexcolor}"
						>
							{riskItem.name}
						</td>
						<td role="cell" class="italic pl-3 text-surface-700-300">
							{riskItem.description}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</div>

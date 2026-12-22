<script lang="ts">
	import { safeTranslate } from '#lib/utils/i18n.js';

	type ProcessedValue = string | number | boolean | null | Record<string, any> | Array<any>;

	interface Props {
		action: string;
		field: string;
		before: ProcessedValue;
		after: ProcessedValue;
	}

	let { action, field, before, after }: Props = $props();
</script>

<div class="grid grid-cols-[1fr_3fr] max-lg:grid-cols-1">
	<dt class="font-medium text-surface-900-100" data-testid="{field.replace('_', '-')}-field-title">
		{safeTranslate(field)}
	</dt>
	<dd
		class="text-surface-700-300 whitespace-pre-line grid grid-cols-4 max-lg:flex max-lg:flex-wrap max-lg:items-baseline max-lg:gap-x-2 max-lg:[overflow-wrap:anywhere]"
	>
		{#if ['update', 'delete'].includes(action)}
			<span class={action === 'delete' ? 'col-span-4' : ''}>
				{before}
			</span>
		{/if}

		{#if action === 'update' || (action === 'create' && after !== 'None')}
			<i class="fa-solid fa-arrow-right col-span-1 pt-1" aria-hidden="true"></i>
			<span class={action === 'update' ? 'col-span-2' : 'col-span-3'}>
				{after}
			</span>
		{/if}
	</dd>
</div>

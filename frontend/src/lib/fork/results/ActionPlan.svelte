<script lang="ts">
	import { page } from '$app/state';
	import Anchor from '#lib/components/Anchor/Anchor.svelte';
	import ModelTable from '#lib/components/ModelTable/ModelTable.svelte';
	import { m } from '#paraglide/messages.js';

	interface Props {
		/** What the plan belongs to, from the outside in. */
		path: { label: string; href: string; name: string }[];
		columnStateKey: string;
		leftOut: number;
		/** The filter of the flash mode for these controls. */
		flashFilter: string;
	}
	let { path, columnStateKey, leftOut, flashFilter }: Props = $props();

	const head = {
		name: 'name',
		status: 'status',
		priority: 'priority',
		category: 'category',
		csf_function: 'csfFunction',
		eta: 'eta',
		expiry_date: 'expiryDate',
		effort: 'effort',
		annual_cost: 'cost',
		created_at: 'createdAt',
		updated_at: 'updatedAt'
	};
	const fields = Object.keys(head).slice(0, 9);
</script>

<div
	class="bg-surface-50-950 p-2 shadow-sm rounded-lg flex flex-wrap gap-x-4 justify-center mb-2 font-semibold text-lg"
>
	{#each path as { label, href, name } (href)}
		<p>
			{label}:
			<a class="unstyled text-primary-500 hover:text-primary-700" {href}>{name}</a>
		</p>
	{/each}
</div>
<div class="flex flex-col space-y-4 bg-surface-50-950 p-4 shadow-sm rounded-lg">
	<div class="flex flex-wrap items-center justify-between gap-2">
		<p class="text-xl font-extrabold">{m.associatedAppliedControls()}</p>
		<Anchor
			breadcrumbAction="push"
			href={`/applied-controls/flash-mode?${flashFilter}=${page.params.id}&backUrl=${encodeURIComponent(page.url.pathname)}&backLabel=${encodeURIComponent(m.actionPlan())}`}
			class="btn btn-quiet h-fit"
			><i class="fa-solid fa-bolt mr-2 text-orange-500"></i> {m.flashMode()}</Anchor
		>
	</div>
	{#if leftOut}
		<p role="status">{m.forkPlanLeftOut({ count: leftOut })}</p>
	{/if}
	<ModelTable
		URLModel="applied-controls"
		source={{ head, body: [], meta: [] }}
		orderBy={{ identifier: 'eta', direction: 'desc' }}
		baseEndpoint={page.url.pathname}
		{columnStateKey}
		{fields}
	/>
</div>

<script lang="ts">
	import ActionPlan from '#lib/fork/results/ActionPlan.svelte';
	import { m } from '#paraglide/messages.js';
	let { data } = $props();
	const { id, name, version, perimeter, folder } = $derived(data.record);
</script>

<ActionPlan
	path={[
		// The backend sends {} for a related object the user cannot view.
		...(perimeter?.id
			? [{ label: m.perimeter(), href: `/perimeters/${perimeter.id}`, name: perimeter.str }]
			: folder?.id
				? [{ label: m.folder(), href: `/folders/${folder.id}`, name: folder.str }]
				: []),
		{
			label: m.businessImpactAnalysis(),
			href: `/business-impact-analysis/${id}`,
			name: version ? `${name} - ${version}` : name
		}
	]}
	leftOut={data.leftOut}
	flashFilter="business_impact_analyses"
	columnStateKey="applied-controls:bia-action-plan"
/>

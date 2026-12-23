<script lang="ts">
	import ActionPlan from '#lib/fork/results/ActionPlan.svelte';
	import { m } from '#paraglide/messages.js';
	let { data } = $props();
	const { id, asset, bia } = $derived(data.record);
</script>

<ActionPlan
	path={[
		{
			label: m.businessImpactAnalysis(),
			href: `/business-impact-analysis/${bia.id}`,
			name: bia.name
		},
		{ label: m.assetAssessment(), href: `/asset-assessments/${id}`, name: asset.str }
	]}
	leftOut={data.leftOut}
	columnStateKey="applied-controls:asset-action-plan"
/>

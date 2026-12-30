<script lang="ts">
	import ActionPlan from '#lib/fork/results/ActionPlan.svelte';
	import { m } from '#paraglide/messages.js';
	let { data } = $props();
	const { id, str, asset, bia } = $derived(data.record);
</script>

<ActionPlan
	path={[
		// The backend sends {} for a related object the user cannot view.
		...(bia?.id
			? [
					{
						label: m.businessImpactAnalysis(),
						href: `/business-impact-analysis/${bia.id}`,
						name: bia.name
					}
				]
			: []),
		{ label: m.assetAssessment(), href: `/asset-assessments/${id}`, name: asset?.str ?? str }
	]}
	leftOut={data.leftOut}
	flashFilter="asset_assessments"
	columnStateKey="applied-controls:asset-action-plan"
/>

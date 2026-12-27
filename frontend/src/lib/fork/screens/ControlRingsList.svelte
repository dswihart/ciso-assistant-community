<script lang="ts">
	import { byPriority, bySize, priorities, ringName, type RingNode } from './controlRings.js';

	/** What the rings of the applied controls say, as text below them. Only where a finger or a
	 *  narrow window leaves no other way to read the names (LISTED in controlRings.ts). */
	let { data }: { data: RingNode[] } = $props();
</script>

{#snippet counts(nodes: RingNode[])}
	<span class="counts">
		{#each nodes as node (node.name)}
			<span>{ringName(node.name)} <strong>{node.value}</strong></span>{' '}
		{/each}
	</span>
{/snippet}

<div data-ring-list>
	{#each bySize(data) as group (group.name)}
		<details>
			<summary>
				<i class="fa-solid fa-chevron-right" aria-hidden="true"></i>
				<span class="color" style:background={group.itemStyle?.color} aria-hidden="true"></span>
				<span class="text">
					<span class="name">{ringName(group.name)} <strong>{group.value}</strong></span>
					{@render counts(priorities(group))}
				</span>
			</summary>
			<ul>
				{#each bySize(group.children) as category (category.name)}
					<li>
						<span class="name">{ringName(category.name)} <strong>{category.value}</strong></span>
						<ul>
							{#each byPriority(category.children) as priority (priority.name)}
								<li class="priority">
									<span>{ringName(priority.name)} <strong>{priority.value}</strong></span>
									{@render counts(bySize(priority.children))}
								</li>
							{/each}
						</ul>
					</li>
				{/each}
			</ul>
		</details>
	{/each}
</div>

<style>
	[data-ring-list] {
		display: none;
	}
	@media screen and (width < 80rem), screen and (hover: none) and (pointer: coarse) {
		[data-ring-list] {
			display: block;
			margin-top: 0.75rem;
			font-size: 0.875rem;
			color: var(--color-surface-800-200);
		}
		/* The box is as high as the drawing and the list, and the drawing as high as it is wide. */
		:global(main :has(> [data-ring-list])) {
			height: auto;
		}
		:global(main :has(+ [data-ring-list])) {
			height: auto;
			min-height: 0;
			max-height: calc(var(--spacing) * 96);
			aspect-ratio: 1;
			margin-inline: auto;
		}
	}
	details {
		border-top: 1px solid var(--color-surface-200-800);
	}
	summary {
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
		min-height: 44px;
		padding-block: 0.625rem;
		cursor: pointer;
		list-style: none;
	}
	summary::-webkit-details-marker {
		display: none;
	}
	summary i {
		flex: none;
		width: 0.75em;
		font-size: 0.75em;
		transition: rotate 150ms;
	}
	details[open] summary i {
		rotate: 90deg;
	}
	.color {
		flex: none;
		width: 0.75em;
		height: 0.75em;
		border-radius: 0.2em;
	}
	.text {
		flex: 1;
		min-width: 0;
	}
	.name {
		display: block;
		font-weight: 600;
	}
	.counts {
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.875rem;
	}
	details > ul {
		padding: 0 0 0.75rem 1.25rem;
	}
	details > ul > li + li {
		margin-top: 0.5rem;
	}
	.priority {
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.875rem;
		padding-left: 0.75rem;
	}
	.priority > .counts {
		color: var(--color-surface-600-400);
	}
	@media (prefers-reduced-motion: reduce) {
		summary i {
			transition: none;
		}
	}
</style>

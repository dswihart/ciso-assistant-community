<script lang="ts">
	/**
	 * Fresh, controlled segmented control (no superForm dependency).
	 * Inactive options stay neutral; hovering washes them with a translucent tint of
	 * the option color (so it reads on both light and dark surfaces), and the
	 * selected one fills with that color. `colorMap` maps a value to a hex color.
	 */
	import { inkOn } from '#lib/fork/screens/ink.js';

	interface Option {
		value: string;
		label: string;
	}
	interface Props {
		options: Option[];
		value?: string | null;
		onChange?: (value: string) => void;
		/** Per-value hex color used for the hover wash and the selected fill. */
		colorMap?: Record<string, string>;
		disabled?: boolean;
		size?: 'sm' | 'md';
		ariaLabel?: string;
		class?: string;
	}
	let {
		options,
		value = null,
		onChange = () => {},
		colorMap = {},
		disabled = false,
		size = 'md',
		ariaLabel,
		class: className = ''
	}: Props = $props();

	const sizeClasses = $derived(size === 'sm' ? 'text-xs px-3 py-1' : 'text-sm px-3.5 py-1.5');

	let hovered = $state<string | null>(null);

	// Filled-segment label color
	function selectedFg(hex: string): string {
		return inkOn(hex);
	}
</script>

<div
	role="radiogroup"
	aria-label={ariaLabel}
	class="inline-flex flex-wrap items-center gap-1 rounded-lg bg-surface-100-900 p-1 ring-1 ring-surface-200-800/80 {disabled
		? 'opacity-50 pointer-events-none'
		: ''} {className}"
>
	{#each options as option (option.value)}
		{@const selected = option.value === value}
		{@const tint = colorMap[option.value]}
		{@const hover = hovered === option.value && !selected}
		<button
			type="button"
			role="radio"
			aria-checked={selected}
			{disabled}
			onclick={() => onChange(option.value)}
			onpointerenter={() => (hovered = option.value)}
			onpointerleave={() => (hovered = null)}
			style:background-color={tint && selected
				? tint
				: tint && hover
					? `color-mix(in srgb, ${tint} 18%, transparent)`
					: undefined}
			style:color={tint && selected
				? selectedFg(tint)
				: tint && hover
					? `color-mix(in srgb, ${tint} 60%, currentColor)`
					: undefined}
			class="rounded-md font-medium whitespace-nowrap transition-colors duration-150 {sizeClasses} {tint
				? selected
					? 'shadow-sm'
					: 'text-surface-500'
				: selected
					? 'preset-filled-primary-500 shadow-sm'
					: 'text-surface-500 hover:preset-tonal-primary'}"
		>
			{option.label}
		</button>
	{/each}
</div>

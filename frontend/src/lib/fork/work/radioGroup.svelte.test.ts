import { fireEvent, render, screen } from '@testing-library/svelte';
import { expect, it, vi } from 'vitest';
import RadioGroup from '#lib/components/Forms/RadioGroup.svelte';

// Invisible inputs are left out by the keyboard and by screen readers.
it('offers its choices to the keyboard and to a screen reader', async () => {
	const onChange = vi.fn();
	const { container } = render(RadioGroup, {
		possibleOptions: [
			{ id: 'no', label: 'No' },
			{ id: 'yes', label: 'Yes' }
		],
		field: 'result',
		key: 'id',
		labelKey: 'label',
		ariaLabel: 'Result',
		initialValue: 'no',
		onChange
	});
	expect(screen.getByRole('radiogroup', { name: 'Result' })).toBeTruthy();
	expect(screen.getAllByRole('radio')).toHaveLength(2);
	expect(container.querySelector('.invisible')).toBeNull();
	await fireEvent.click(screen.getByRole('radio', { name: 'Yes' }));
	expect(onChange).toHaveBeenCalledWith('yes');
});

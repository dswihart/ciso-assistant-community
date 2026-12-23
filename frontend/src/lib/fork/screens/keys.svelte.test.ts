import { fireEvent, render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TableRowActions from '#lib/components/TableRowActions/TableRowActions.svelte';

const trigger = vi.hoisted(() => vi.fn());
// The generated translations are tens of MB.
vi.mock('#paraglide/messages.js', () => ({
	m: new Proxy({}, { get: (_, key) => () => String(key), has: () => true })
}));
vi.mock('#lib/components/Modals/stores.js', () => ({ getModalStore: () => ({ trigger }) }));
vi.mock('#lib/components/Modals/DeleteConfirmModal.svelte', () => ({ default: {} }));
vi.mock('#lib/components/Modals/PromptConfirmModal.svelte', () => ({ default: {} }));
vi.mock('#lib/components/Anchor/Anchor.svelte', () => ({ default: () => {} }));
vi.mock('#lib/utils/access-control.js', () => ({ canPerformActionOnObject: () => true }));

describe('the delete button of a table row', () => {
	beforeEach(() => {
		trigger.mockReset();
		render(TableRowActions, {
			props: {
				row: { id: '1', name: 'Backup', meta: { id: '1', str: 'Backup' } },
				model: { name: 'appliedcontrol' } as any,
				detailURL: '/x',
				deleteForm: {} as any,
				URLModel: 'applied-controls'
			}
		});
	});

	it.each(['Tab', 'Shift', 'Escape', 'ArrowDown', 'a'])(
		'does nothing on the key %s',
		async (key) => {
			await fireEvent.keyDown(screen.getByTestId('tablerow-delete-button'), { key });
			expect(trigger).not.toHaveBeenCalled();
		}
	);

	it('opens one dialog on a click', async () => {
		await fireEvent.click(screen.getByTestId('tablerow-delete-button'));
		expect(trigger).toHaveBeenCalledTimes(1);
	});
});

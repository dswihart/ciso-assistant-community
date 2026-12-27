import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CommandPalette from '#lib/components/CommandPalette/CommandPalette.svelte';

const goto = vi.hoisted(() => vi.fn());
// The generated translations are tens of MB.
vi.mock('#paraglide/messages.js', () => ({
	m: new Proxy({}, { get: (_, key) => () => String(key), has: () => true })
}));
vi.mock('#lib/utils/i18n.js', () => ({ safeTranslate: (key: string) => key }));
vi.mock('#lib/utils/breadcrumbs.js', () => ({ goto }));
vi.mock('#lib/utils/create-intent.js', () => ({ createIntentHref: (href: string) => href }));
vi.mock('#lib/components/ChatWidget/chatStore.svelte.js', () => ({}));
vi.mock('#lib/components/utils/Kbd.svelte', () => ({ default: () => {} }));
vi.mock('#lib/components/CommandPalette/commands.js', () => ({
	awaitingArgument: () => false,
	buildCreateCommands: () => [],
	buildNavigationCommands: () => [],
	matchCommands: () => ({ items: [{ label: 'Risks', group: 'navigation', href: '/risks' }] })
}));

describe('Enter in the search palette', () => {
	beforeEach(async () => {
		goto.mockReset();
		const { component } = render(CommandPalette);
		(component as any).toggle();
		await screen.findByRole('dialog');
	});

	// Closing gives the focus back to the button in the header. A browser would press that button with
	// the rest of the same Enter, and the palette would be open again.
	it('opens the result and is used up', async () => {
		const goesOn = await fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' });
		expect(goto).toHaveBeenCalledTimes(1);
		expect(goesOn).toBe(false);
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
	});

	it('belongs to the close button when that has the focus', async () => {
		const goesOn = await fireEvent.keyDown(screen.getByRole('button', { name: 'close' }), {
			key: 'Enter'
		});
		expect(goto).not.toHaveBeenCalled();
		expect(goesOn).toBe(true);
	});
});

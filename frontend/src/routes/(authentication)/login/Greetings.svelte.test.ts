import { render, screen } from '@testing-library/svelte';
import { expect, it } from 'vitest';
import Greetings from './Greetings.svelte';

// A script loaded late can be cancelled while the browser leaves for the provider. Safari then
// reports an error and the whole page turns into "Error 500".
it('shows the whole greeting at once and loads nothing for it later', () => {
	render(Greetings);
	expect(screen.getByText('This is CISO Assistant.')).toBeInTheDocument();
	expect(screen.getByText('one-stop shop')).toBeInTheDocument();
});

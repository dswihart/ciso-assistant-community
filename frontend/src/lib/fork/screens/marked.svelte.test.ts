import { cleanup, render } from '@testing-library/svelte';
import { afterEach, expect, it } from 'vitest';
import Marked from './Marked.svelte';

afterEach(cleanup);
const html = (text: string) =>
	render(Marked, { text }).container.innerHTML.replace(/<!--.*?-->| class="[^"]*"/g, '');

it('shows strong words, emphasis and code, without a space of its own', () => {
	expect(html('New **strong**, then *in_review* and `ENABLE_CHAT`.')).toBe(
		'New <strong>strong</strong>, then <em>in_review</em> and <code>ENABLE_CHAT</code>.'
	);
});

it('never makes HTML of a text', () => {
	expect(html('**<img src=x>** <b>')).toBe('<strong>&lt;img src=x&gt;</strong> &lt;b&gt;');
});

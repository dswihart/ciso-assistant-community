import { render } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Dropdown from '#lib/components/Dropdown/Dropdown.svelte';

/** jsdom draws nothing: a field is seen when no box around it is hidden. */
beforeEach(() => {
	vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function (this: Element) {
		return (this.closest('[hidden]') ? [] : [{}]) as unknown as DOMRectList;
	});
	HTMLInputElement.prototype.reportValidity = vi.fn(() => false);
});
afterEach(() => {
	vi.restoreAllMocks();
	document.body.innerHTML = '';
});

function section(before = '') {
	const form = document.createElement('form');
	form.innerHTML = before;
	document.body.append(form);
	const children = createRawSnippet(() => ({
		render: () => '<input id="days" type="number" min="0" step="0.5" value="0.3" />'
	}));
	render(Dropdown, { target: form, props: { header: 'Cost', icon: '', style: '', children } });
	const field = document.getElementById('days') as HTMLInputElement;
	const isOpen = () => !field.closest('[hidden]');
	return { form, field, isOpen };
}

it('opens a closed section when a field in it is refused, and shows the message there', async () => {
	const { form, field, isOpen } = section();
	expect(isOpen()).toBe(false);
	expect(form.checkValidity()).toBe(false);
	await vi.waitFor(() => expect(isOpen()).toBe(true));
	await vi.waitFor(() => expect(field.reportValidity).toHaveBeenCalledOnce());
});

it('leaves the message to an earlier field that is refused too', async () => {
	const { form, field, isOpen } = section('<input required />');
	form.checkValidity();
	await vi.waitFor(() => expect(isOpen()).toBe(true));
	await new Promise((done) => setTimeout(done, 60));
	expect(field.reportValidity).not.toHaveBeenCalled();
});

it('stays closed when nothing in it is refused', async () => {
	const { form, field, isOpen } = section('<input required />');
	field.value = '12.5';
	form.checkValidity();
	await new Promise((done) => setTimeout(done, 60));
	expect(isOpen()).toBe(false);
});

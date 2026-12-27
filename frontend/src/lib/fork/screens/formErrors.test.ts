import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writable } from 'svelte/store';
import { formErrors } from './formErrors';

vi.mock('#paraglide/messages.js', () => ({
	m: {
		forkFormCheck: ({ names }: { names: string }) => `check: ${names}`,
		customFieldsLoadError: () => 'The custom fields could not be loaded.'
	}
}));

const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(null)));

let form: HTMLFormElement;
let action: { destroy(): void };
let submitting: ReturnType<typeof writable<boolean>>;
let options: { scrollToError?: unknown };

beforeEach(() => {
	document.body.innerHTML = `<form>
		<div><label for="a">Name *</label><div class="errors"></div><input id="a" aria-describedby="hint" /></div>
		<div><label for="b">Domain</label><div class="errors"></div>
			<div><input class="form-control" aria-hidden="true" /><input id="b" role="combobox" /></div></div>
		<button>Save</button></form>`;
	form = document.querySelector('form')!;
	submitting = writable(false);
	options = { scrollToError: 'smooth' };
	action = formErrors(form, { submitting, options });
});
afterEach(() => action.destroy());

const fail = (index: number, text: string) => {
	form.querySelectorAll('.errors')[index].innerHTML = `<p class="text-error-500">${text}</p>`;
};
const field = (id: string) => document.getElementById(id)!;

describe('the errors of a form', () => {
	it('belong to their field and are announced', async () => {
		fail(0, 'Enter a name.');
		await frame();
		const [hint, message] = field('a').getAttribute('aria-describedby')!.split(' ');
		expect(hint).toBe('hint');
		expect(document.getElementById(message)!.textContent).toBe('Enter a name.');
		expect(field('a').getAttribute('aria-invalid')).toBe('true');
		expect(form.querySelector('[role=status]')!.textContent).toBe('check: Name');
	});

	it('find the visible part of a list field', async () => {
		fail(1, 'Choose a domain.');
		await frame();
		expect(field('b').getAttribute('aria-invalid')).toBe('true');
	});

	it('are taken back when the entry is right', async () => {
		fail(0, 'Enter a name.');
		await frame();
		form.querySelector('.errors')!.innerHTML = '';
		await frame();
		await frame();
		expect(field('a').getAttribute('aria-describedby')).toBe('hint');
		expect(field('a').hasAttribute('aria-invalid')).toBe(false);
		expect(form.querySelector('[role=status]')!.textContent).toBe('');
	});

	/** A save, from the button to the answer. */
	const save = async (between = () => {}) => {
		submitting.set(true);
		between();
		submitting.set(false);
		await new Promise((resolve) => setTimeout(resolve, 20));
	};

	it('move the focus to the first field after a save only', async () => {
		fail(1, 'Choose a domain.');
		await frame();
		expect(document.activeElement).toBe(document.body);
		await save();
		expect(document.activeElement).toBe(field('b'));
	});

	it('leave the first message to one mover: the form library does not scroll as well', async () => {
		const scroll = (Element.prototype.scrollIntoView = vi.fn());
		expect(options.scrollToError).toBe('off');
		vi.stubGlobal('matchMedia', undefined);
		vi.spyOn(field('a'), 'getBoundingClientRect').mockReturnValue({ top: 5e3 } as DOMRect);
		await save(() => fail(0, 'Enter a name.'));
		vi.unstubAllGlobals();
		expect(document.activeElement).toBe(field('a'));
		expect(scroll).toHaveBeenCalledOnce();
	});

	it('wait for the answer, also when an older message still stands there', async () => {
		fail(1, 'Choose a domain.');
		await frame();
		submitting.set(true);
		await frame();
		expect(document.activeElement).toBe(document.body);
		fail(1, '');
		fail(0, 'This name is taken.');
		submitting.set(false);
		await vi.waitFor(() => expect(document.activeElement).toBe(field('a')));
	});

	it('take nobody away from a new entry', async () => {
		await save(() => {
			fail(0, 'Enter a name.');
			field('b').focus();
			field('b').dispatchEvent(new Event('input', { bubbles: true }));
		});
		expect(document.activeElement).toBe(field('b'));
	});

	it('give way to the notice that the save was refused as a whole', async () => {
		form.insertAdjacentHTML('afterbegin', '<section data-save-notice tabindex="-1"></section>');
		const notice = form.querySelector<HTMLElement>('section')!;
		await save(() => {
			fail(0, 'Enter a name.');
			notice.focus();
		});
		expect(document.activeElement).toBe(notice);
	});

	it('are not the custom fields that could not be loaded', async () => {
		fail(1, 'The custom fields could not be loaded.');
		await save();
		expect(document.activeElement).toBe(document.body);
		expect(field('b').hasAttribute('aria-invalid')).toBe(false);
		expect(form.querySelector('[role=status]')!.textContent).toBe('');
		await save(() => fail(0, 'Enter a name.'));
		expect(document.activeElement).toBe(field('a'));
	});

	it('lead to the field that points to them when they stand beside it', async () => {
		// As with the six digits: message and boxes next to each other in the form.
		form.insertAdjacentHTML(
			'afterbegin',
			'<div id="c1" role="alert"><p class="text-error-500">Incorrect code</p></div><div><input id="digit" aria-describedby="c1" /></div>'
		);
		await save(() => {});
		expect(document.activeElement).toBe(field('digit'));
	});

	it('of the whole form get the focus themselves', async () => {
		await save(() =>
			form.insertAdjacentHTML('afterbegin', '<p class="text-error-500">This record is locked.</p>')
		);
		expect(document.activeElement?.textContent).toBe('This record is locked.');
	});
});

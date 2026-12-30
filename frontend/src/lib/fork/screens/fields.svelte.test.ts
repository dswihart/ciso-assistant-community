import { fireEvent, render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AutocompleteSelect from '#lib/components/Forms/AutocompleteSelect.svelte';
import Checkbox from '#lib/components/Forms/Checkbox.svelte';
import Duration from '#lib/components/Forms/Duration.svelte';
import MarkdownField from '#lib/components/Forms/MarkdownField.svelte';
import NumberField from '#lib/components/Forms/NumberField.svelte';
import OTPInput from '#lib/components/Forms/OTP/OTPInput.svelte';
import TextArea from '#lib/components/Forms/TextArea.svelte';

const initial = vi.hoisted(() => ({ value: undefined as unknown, errors: undefined as unknown }));

vi.hoisted(() => {
	window.matchMedia ??= ((query: string) => ({
		matches: false,
		media: query,
		addEventListener: () => {},
		removeEventListener: () => {}
	})) as unknown as typeof window.matchMedia;
});
// The generated translations are tens of MB.
vi.mock('#paraglide/messages.js', () => {
	const messages: object = new Proxy(
		{},
		{
			has: (_, key) => typeof key === 'string' && key !== 'then',
			get: (_, key) => {
				if (typeof key !== 'string' || key === 'then') return undefined;
				if (key === 'm') return messages;
				return (params?: Record<string, unknown>) =>
					params ? `${key} ${Object.values(params).join(' ')}` : key;
			}
		}
	);
	return messages;
});
vi.mock('sveltekit-superforms', async () => {
	const { writable } = await import('svelte/store');
	return {
		formFieldProxy: () => ({
			value: writable(initial.value),
			errors: writable(initial.errors),
			constraints: writable({})
		})
	};
});

const submit = vi.fn();
const form = { submit } as any;

beforeEach(() => {
	initial.value = undefined;
	initial.errors = undefined;
	submit.mockReset();
});

describe('the name of a field', () => {
	it.each([
		['number', NumberField, 'spinbutton'],
		['text area', TextArea, 'textbox'],
		['formatted text', MarkdownField, 'textbox'],
		['checkbox', Checkbox, 'checkbox']
	])('of the kind %s comes from its label', async (kind, Field, role) => {
		render(Field as any, { props: { form, field: 'due_in_days', label: 'Due in' } });
		if (kind === 'formatted text') await fireEvent.click(screen.getByText('edit'));
		const input = screen.getByRole(role, { name: 'Due in' });
		// The id of a checkbox is generated: a dialog can show the same field as the form under it.
		if (kind === 'checkbox') expect(input.dataset.testid).toBe('form-input-due-in-days');
		else expect(input.id).toBe('form-input-due-in-days');
	});

	it('of the kind duration is its unit, and the group has the label', () => {
		initial.value = 0;
		render(Duration, {
			props: {
				form,
				field: 'rto',
				label: 'Recovery time',
				enabledUnits: ['hours', 'minutes']
			} as any
		});
		expect(screen.getByRole('group', { name: 'Recovery time' })).toBeTruthy();
		expect(screen.getByRole('spinbutton', { name: 'hours' })).toBeTruthy();
		expect(screen.getByRole('spinbutton', { name: 'minutes' })).toBeTruthy();
	});
});

describe('the boxes for the six digits', () => {
	const boxes = () => screen.getAllByRole('textbox') as HTMLInputElement[];

	it('have names, a number pad and the code from the phone', () => {
		initial.value = '';
		render(OTPInput, { props: { form } });
		expect(screen.getByRole('group', { name: 'forkMfaCodeLabel' })).toBeTruthy();
		expect(boxes().map((box) => box.getAttribute('aria-label'))).toEqual(
			[1, 2, 3, 4, 5, 6].map((number) => `forkDigit ${number} 6`)
		);
		expect(boxes()[0].inputMode).toBe('numeric');
		expect(boxes()[0].getAttribute('autocomplete')).toBe('one-time-code');
	});

	it('spread a code that the phone puts into the first one', async () => {
		initial.value = '';
		render(OTPInput, { props: { form } });
		await fireEvent.input(boxes()[0], { target: { value: '123456' } });
		expect(boxes().map((box) => box.value)).toEqual(['1', '2', '3', '4', '5', '6']);
	});

	it('announce an error and point to it', () => {
		initial.value = '';
		initial.errors = ['incorrectCode'];
		render(OTPInput, { props: { form, clearOnError: false } });
		const alert = screen.getByRole('alert');
		expect(alert.textContent).toContain('incorrectCode');
		expect(boxes()[0].getAttribute('aria-describedby')).toBe(alert.id);
	});
});

describe('Tab in a field with a list', () => {
	it('closes the list and leaves the focus to the browser', async () => {
		render(AutocompleteSelect, {
			props: {
				form,
				field: 'owner',
				label: 'Owner',
				options: [
					{ label: 'Ada', value: 'a' },
					{ label: 'Bo', value: 'b' }
				]
			}
		});
		const list = screen.getByRole('combobox');
		list.focus();
		await fireEvent.focus(list);
		await fireEvent.keyDown(list, { key: 'ArrowDown' });
		expect(list.getAttribute('aria-expanded')).toBe('true');
		const goesOn = await fireEvent.keyDown(list, { key: 'Tab' });
		expect(goesOn).toBe(true);
		expect(list.getAttribute('aria-expanded')).toBe('false');
		expect(document.activeElement).toBe(list);
	});
});

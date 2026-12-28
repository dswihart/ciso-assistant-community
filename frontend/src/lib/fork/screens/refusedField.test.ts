import { afterEach, beforeEach, expect, it } from 'vitest';
import { baseLocale, overwriteGetLocale } from '#paraglide/runtime.js';
import { watchRefusedFields } from './refusedField';

const speak = (locale: 'en' | 'fr' | 'de') => overwriteGetLocale(() => locale);
let stop = () => {};
beforeEach(() => {
	speak('fr');
	stop = watchRefusedFields();
});
afterEach(() => {
	stop();
	overwriteGetLocale(() => baseLocale);
	document.body.innerHTML = '';
});

function form(fields: string): HTMLFormElement {
	document.body.innerHTML = `<form>${fields}<button>Save</button></form>`;
	return document.querySelector('form')!;
}
/** What the browser would show at the first field after a check of the whole form. */
function said(fields: string, value?: string): string {
	const checked = form(fields);
	const field = checked.elements[0] as HTMLInputElement;
	if (value !== undefined) field.value = value;
	expect(checked.checkValidity()).toBe(false);
	return field.validationMessage;
}

it.each([
	['<input required />', '', 'Ce champ est obligatoire.'],
	['<textarea required></textarea>', '', 'Ce champ est obligatoire.'],
	['<select required><option value=""></option></select>', '', 'Ce champ est obligatoire.'],
	['<input type="email" />', 'a', 'Saisissez une adresse e-mail valide.'],
	['<input type="url" />', 'a', 'Saisissez une URL valide.'],
	['<input type="number" min="1" />', '0', 'Saisissez une valeur supérieure ou égale à 1.'],
	['<input type="number" max="9" />', '10', 'Saisissez une valeur inférieure ou égale à 9.'],
	['<input type="number" />', '1.5', 'Saisissez un nombre entier.'],
	['<input type="number" min="0" step="0.5" />', '0.3', 'Saisissez un multiple de 0,5.'],
	['<input type="number" step="0.01" />', '0.005', 'Saisissez un multiple de 0,01.']
])('says it in French: %s', (field, value, text) => {
	expect(said(field, value)).toBe(text);
});

it('says it in English to a person who works in English', () => {
	speak('en');
	expect(said('<input required />')).toBe('This field is required.');
});

it('leaves the words of the browser where the app has none', () => {
	expect(said('<input type="number" min="0.3" step="0.5" />', '1')).not.toMatch(/Saisissez|Cette/);
	speak('de');
	expect(said('<input required />')).not.toBe('This field is required.');
});

it('refuses nothing that is right, however the value came in', () => {
	const checked = form('<input required />');
	const field = checked.elements[0] as HTMLInputElement;
	const button = checked.elements[1] as HTMLButtonElement;
	let sent = 0;
	checked.addEventListener('submit', (event) => (event.preventDefault(), sent++));

	button.click();
	expect([sent, field.validity.customError]).toEqual([0, true]);
	field.value = 'typed';
	field.dispatchEvent(new Event('input', { bubbles: true }));
	expect(field.validity.valid).toBe(true);
	button.click();
	expect(sent).toBe(1);

	field.value = '';
	button.click();
	field.value = 'set by the page';
	button.click();
	expect(sent).toBe(2);
});

it('leaves a text that the page itself has set', () => {
	const checked = form('<input />');
	const field = checked.elements[0] as HTMLInputElement;
	field.setCustomValidity('Own reason');
	checked.checkValidity();
	field.dispatchEvent(new Event('input', { bubbles: true }));
	expect(field.validationMessage).toBe('Own reason');
});

it('takes its texts away when it stops', () => {
	const checked = form('<input required />');
	const field = checked.elements[0] as HTMLInputElement;
	checked.checkValidity();
	expect(field.validity.customError).toBe(true);
	stop();
	expect(field.validity.customError).toBe(false);
});

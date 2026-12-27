/**
 * What is wrong in a form, for people who do not see it: each message belongs to its field
 * (aria-invalid, aria-describedby), a status line says which fields to check, and after a failed save
 * the page goes to the first message (errorInSight.ts). The form library would do that a second time,
 * so its own way is off here.
 */
import { tick } from 'svelte';
import type { Readable } from 'svelte/store';
import { m } from '#paraglide/messages.js';
import { goToError } from './errorInSight';
import { liftAboveBar } from './saveBar';

const MESSAGE = 'p.text-error-500';
/** The save was refused as a whole. This notice leads the keyboard itself, see SavedVersion.svelte. */
const NOTICE = '[data-save-notice]';
const FIELD =
	'input:not([type="hidden"], [aria-hidden="true"], .form-control), select, textarea, [role="combobox"]';

type Superform = { submitting: Readable<boolean>; options: { scrollToError?: unknown } };

let count = 0;

/** A red text that is no error of the entry: the form could not load a part of itself. */
const isEntryError = (message: Element) => {
	const text = message.textContent?.trim();
	return Boolean(text) && text !== m.customFieldsLoadError();
};

/** The field a message belongs to: the first one in the smallest box around both. */
export function fieldOf(message: Element, form: Element): HTMLElement | null {
	for (let box = message.parentElement; box && box !== form; box = box.parentElement) {
		const field = box.querySelector<HTMLElement>(FIELD);
		if (field) return field;
	}
	return null;
}

/** For a message beside its field, such as that of the six digits: the field that points to it. */
const pointingTo = (message: Element, form: Element): HTMLElement | null => {
	const id = message.parentElement?.id;
	return id ? form.querySelector<HTMLElement>(`[aria-describedby~="${id}"]`) : null;
};

function labelOf(field: HTMLElement): string {
	const label =
		(field as HTMLInputElement).labels?.[0]?.textContent ?? field.getAttribute('aria-label') ?? '';
	return label.replace('*', '').replace(/\s+/g, ' ').trim();
}

export function formErrors(form: HTMLFormElement, superform: Superform) {
	superform.options.scrollToError = 'off';
	const status = document.createElement('p');
	status.className = 'sr-only';
	status.setAttribute('role', 'status');
	// In front: behind the last field it would take away that field's place as the last child.
	form.prepend(status);

	/** What this action has set, so that it takes back nothing else. */
	const tied = new Map<HTMLElement, { ids: string[]; invalid: boolean }>();
	let planned = 0;
	let waiting = false;
	let answered: ReturnType<typeof setTimeout>;
	let said = '';

	function release() {
		for (const [field, { ids, invalid }] of tied) {
			const left = (field.getAttribute('aria-describedby') ?? '')
				.split(' ')
				.filter((id) => id && !ids.includes(id));
			if (left.length) field.setAttribute('aria-describedby', left.join(' '));
			else field.removeAttribute('aria-describedby');
			if (invalid) field.removeAttribute('aria-invalid');
		}
		tied.clear();
	}

	function update() {
		cancelAnimationFrame(planned);
		planned = 0;
		observer.disconnect();
		release();
		const names: string[] = [];
		for (const message of form.querySelectorAll<HTMLElement>(MESSAGE)) {
			if (!isEntryError(message)) continue;
			message.id ||= `form-error-${++count}`;
			const field = fieldOf(message, form);
			names.push((field && labelOf(field)) || message.textContent!.trim());
			if (!field) continue;
			const known = tied.get(field) ?? {
				ids: [],
				invalid: field.getAttribute('aria-invalid') !== 'true'
			};
			known.ids.push(message.id);
			tied.set(field, known);
			const described = field.getAttribute('aria-describedby');
			field.setAttribute('aria-describedby', [described, message.id].filter(Boolean).join(' '));
			field.setAttribute('aria-invalid', 'true');
		}
		const text = names.length
			? m.forkFormCheck({ names: [...new Set(names)].slice(0, 5).join(', ') })
			: '';
		if (text !== said) {
			status.textContent = said = text;
			// A message above the field pushes it down, maybe behind the bar with Save.
			const now = document.activeElement;
			if (now && form.contains(now)) liftAboveBar(now);
		}
		watch();
	}

	const observer = new MutationObserver(() => {
		planned ||= requestAnimationFrame(update);
	});
	const watch = () =>
		observer.observe(form, { childList: true, subtree: true, characterData: true });

	/** The save has its answer. If something is wrong, go to the first message, once. */
	async function goToFirst() {
		await tick();
		if (!form.isConnected) return;
		update();
		if (form.querySelector(NOTICE)) return;
		const first = [...form.querySelectorAll<HTMLElement>(MESSAGE)].find(isEntryError);
		if (first) goToError(first, fieldOf(first, form) ?? pointingTo(first, form));
	}

	// True from the button until the answer, whether the browser or the server gives it. A new entry in
	// between ends the wait: nobody is taken away from what they are typing.
	const stop = superform.submitting.subscribe((now) => {
		clearTimeout(answered);
		if (!now && waiting) answered = setTimeout(goToFirst, 1);
		waiting = now;
	});
	const onInput = () => (waiting = false);
	form.addEventListener('input', onInput);
	watch();
	if (form.querySelector(MESSAGE)) update();

	return {
		destroy() {
			cancelAnimationFrame(planned);
			clearTimeout(answered);
			stop();
			observer.disconnect();
			form.removeEventListener('input', onInput);
		}
	};
}

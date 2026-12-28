/**
 * What the browser says at a field that it refuses. A browser speaks its own language, which can be
 * another one than that of the app. This puts the text of the app in its place. What is refused
 * stays the same, and a refusal that has no text here keeps the words of the browser.
 */
import { m } from '#paraglide/messages.js';
import { getLocale } from '#paraglide/runtime.js';
import { ownText } from './ownText';

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
type Options = Parameters<Parameters<typeof ownText>[0]>[0];

const DATES = ['date', 'datetime-local', 'month', 'time', 'week'];
const inWords = (size: number) => size.toLocaleString(getLocale(), { maximumFractionDigits: 10 });

function wordsFor(field: Field): ((options: Options) => string) | undefined {
	const { validity, type } = field;
	const { min = '', max = '', step = '' } = field as HTMLInputElement;
	if (validity.valueMissing) return (options) => m.forkFieldRequired({}, options);
	if (validity.badInput && type === 'number') return (options) => m.forkFieldNumber({}, options);
	if (validity.badInput && DATES.includes(type)) return (options) => m.forkFieldDate({}, options);
	if (validity.typeMismatch && type === 'email') return (options) => m.forkFieldEmail({}, options);
	if (validity.typeMismatch && type === 'url') return (options) => m.forkFieldAddress({}, options);
	if (type !== 'number') return undefined;
	if (validity.rangeUnderflow) return (options) => m.forkFieldMin({ limit: min }, options);
	if (validity.rangeOverflow) return (options) => m.forkFieldMax({ limit: max }, options);
	// Without a step a number is whole. The steps count from the smallest value.
	const size = Number(step || 1);
	const start = Number(min) / size;
	if (!validity.stepMismatch || Math.abs(start - Math.round(start)) > 1e-9) return undefined;
	if (size === 1) return (options) => m.forkFieldWhole({}, options);
	return (options) => m.forkFieldStep({ step: inWords(size) }, options);
}

/** Called once, for every form of the app. Returns the function that stops it. */
export function watchRefusedFields(root: Document = document): () => void {
	// A text that is set makes a field wrong until it is taken away, also when the value is right.
	const ours = new Set<Field>();
	const forget = (field: Field) => {
		if (ours.delete(field)) field.setCustomValidity('');
	};

	const onInvalid = ({ target }: Event) => {
		const field = target as Field;
		if (!field.validity) return; // a part of the page with a check of its own
		forget(field);
		const words = field.validity.customError ? undefined : wordsFor(field);
		const text = words && ownText(words);
		if (!text) return;
		field.setCustomValidity(text);
		ours.add(field);
	};
	const onChange = ({ target }: Event) => forget(target as Field);
	// The value can also change without the person: the browser looks at it anew at each press. Enter
	// in a field presses the button too.
	const onPress = ({ target }: Event) => {
		const button = (target as Element).closest?.<HTMLInputElement>('button, input');
		if (button && ['submit', 'image'].includes(button.type)) [...ours].forEach(forget);
	};

	// "invalid" does not bubble.
	const events: [string, (event: Event) => void][] = [
		['invalid', onInvalid],
		['input', onChange],
		['change', onChange],
		['click', onPress]
	];
	for (const [name, listener] of events) root.addEventListener(name, listener, true);
	return () => {
		for (const [name, listener] of events) root.removeEventListener(name, listener, true);
		[...ours].forEach(forget);
	};
}

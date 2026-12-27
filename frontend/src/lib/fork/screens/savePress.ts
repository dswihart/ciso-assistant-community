/**
 * The first press on "Save" counts, also right after a wrong entry.
 *
 * The press takes the focus from the field. The form then checks the entry, and its message moves the
 * button away while the finger or the mouse button is still down: the press ends beside it and is lost,
 * or it even reaches what stands there now. So the field keeps the focus until the press is complete.
 * The button gets it just before its click is handled, and with that everything that waits for the end
 * of the entry happens before the form is sent. No click is made here, so nothing can be sent twice.
 */
const CANCEL = '[data-testid="cancel-button"]';

/** The button that ends the form in which this element is. */
function buttonOf(target: EventTarget | null): HTMLButtonElement | null {
	const button = target instanceof Element ? target.closest('button') : null;
	return button?.form && (button.type === 'submit' || button.matches(CANCEL)) ? button : null;
}

/** From now on, a press on such a button ends where it began. Returns the function that stops it. */
export function watchSavePress(): () => void {
	let pressed: HTMLButtonElement | null = null;

	// On a touch screen this comes after the finger is up, directly before the click.
	const onDown = (event: MouseEvent) => {
		pressed = null;
		if (event.button !== 0) return;
		const button = buttonOf(event.target);
		const field = document.activeElement;
		if (!button || field === button || !button.form!.contains(field)) return;
		pressed = button;
		event.preventDefault();
	};
	const onClick = (event: MouseEvent) => {
		const button = pressed;
		pressed = null;
		if (button?.contains(event.target as Node)) button.focus({ preventScroll: true });
	};
	document.addEventListener('mousedown', onDown, true);
	document.addEventListener('click', onClick, true);
	return () => {
		document.removeEventListener('mousedown', onDown, true);
		document.removeEventListener('click', onClick, true);
	};
}

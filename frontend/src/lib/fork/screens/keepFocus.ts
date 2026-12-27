/**
 * Keyboard focus of a dialog: it moves into the dialog, stays there, and goes back when it closes.
 *
 * The dialogs of the modal store are plain elements, not <dialog>. Lists that open from a field are
 * attached to <body>, so a native modal dialog would lock them out.
 */
import { untrack } from 'svelte';

const FOCUSABLE = [
	'a[href]',
	'button:not([disabled])',
	'input:not([disabled]):not([type="hidden"])',
	'select:not([disabled])',
	'textarea:not([disabled])',
	'summary',
	'iframe',
	'[contenteditable="true"]',
	'[tabindex]'
].join(',');

// A message can appear while a dialog is open. It has to stay usable.
const NEVER_INERT = 'script, style, link, template, [data-sonner-toaster], [aria-live]';

const visible = (el: Element) =>
	typeof el.checkVisibility === 'function'
		? el.checkVisibility({ visibilityProperty: true })
		: true;

function stops(root: Element): HTMLElement[] {
	return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
		(el) => el.tabIndex >= 0 && !el.closest('[inert]') && visible(el)
	);
}

/** Everything next to the dialog, up to <body>, takes no focus and no click. Returns the undo. */
function setAside(dialog: Element): () => void {
	const changed: Element[] = [];
	for (let el: Element | null = dialog; el && el !== document.body; el = el.parentElement) {
		for (const other of el.parentElement?.children ?? []) {
			if (other === el || other.hasAttribute('inert') || other.matches(NEVER_INERT)) continue;
			if (other.querySelector('[data-sonner-toaster]')) continue;
			other.setAttribute('inert', '');
			changed.push(other);
		}
	}
	return () => changed.forEach((el) => el.removeAttribute('inert'));
}

/** Remembers a place on the page, to find it again when the element itself is gone. */
function placeOf(el: HTMLElement) {
	const steps: { parent: Element; index: number }[] = [];
	for (let node: Element = el; node.parentElement && node !== document.body;) {
		steps.push({
			parent: node.parentElement,
			index: [...node.parentElement.children].indexOf(node)
		});
		node = node.parentElement;
	}
	return (): HTMLElement | null => {
		if (el.isConnected && visible(el) && !el.matches(':disabled')) return el;
		// The button that opens the menu in which this element was.
		for (const { parent } of steps) {
			const opener =
				parent.id && document.querySelector(`[aria-controls="${CSS.escape(parent.id)}"]`);
			if (opener instanceof HTMLElement && visible(opener)) return opener;
		}
		// What stands there now: after a delete that is the next row.
		for (const { parent, index } of steps) {
			if (!parent.isConnected || !visible(parent)) continue;
			const now = parent.children[Math.min(index, parent.children.length - 1)] ?? parent;
			// The button is still there, but there is nothing left to do for it: its surroundings.
			const spot = now.matches(':disabled') ? parent : now;
			return spot instanceof HTMLElement ? spot : null;
		}
		return null;
	};
}

/**
 * The last place on the page that had the focus. At the start of a dialog it can be gone from there:
 * the menu with the button has closed, the button is disabled while the dialog loads, or the content
 * of the dialog has already taken the focus.
 */
let onPage: { el: HTMLElement; find: () => HTMLElement | null } | null = null;
if (typeof document !== 'undefined') {
	const note = ({ target }: Event) => {
		if (target instanceof HTMLElement && !target.closest('.modal-backdrop'))
			onPage = { el: target, find: placeOf(target) };
	};
	document.addEventListener('focusin', note, true);
	// A click starts anew. Safari gives a clicked button no focus: then no place is known, and an
	// older one would be wrong.
	const forget = ({ target }: Event) => {
		if (!(target instanceof Node && onPage?.el.contains(target))) onPage = null;
	};
	document.addEventListener('pointerdown', forget, true);
}

function focusOn(el: HTMLElement | null) {
	if (!el) return;
	el.focus({ preventScroll: el.matches(':not(a, button, input, select, textarea)') });
	if (document.activeElement === el) return;
	// Not a control: it can take the focus, but Tab does not stop there.
	el.setAttribute('tabindex', '-1');
	el.focus({ preventScroll: true });
}

/** Puts the focus back, and again when a refresh of the page removes the element shortly after. */
function giveBack(find: () => HTMLElement | null) {
	focusOn(find());
	const watcher = new MutationObserver(() => {
		if (document.activeElement && document.activeElement !== document.body) return;
		if (!document.querySelector('.modal-backdrop [role="dialog"]')) focusOn(find());
	});
	watcher.observe(document.body, { childList: true, subtree: true });
	const stop = () => {
		watcher.disconnect();
		clearTimeout(timer);
		removeEventListener('pointerdown', stop, true);
		removeEventListener('keydown', stop, true);
	};
	const timer = setTimeout(stop, 8000);
	// The user has moved on.
	addEventListener('pointerdown', stop, true);
	addEventListener('keydown', stop, true);
}

/**
 * Holds the focus in `dialog` until the returned function is called.
 *
 * It starts at the first field. A dialog without a field takes the focus itself, so that Enter does
 * not confirm anything by accident.
 */
export function keepFocus(dialog: HTMLElement): () => void {
	const before = document.activeElement;
	const there =
		before instanceof HTMLElement && before !== document.body && !dialog.contains(before);
	const find = there ? placeOf(before) : onPage && !dialog.contains(onPage.el) ? onPage.find : null;
	const release = setAside(dialog);

	// The outer element of some dialogs has no box of its own (display: contents).
	const box = () =>
		[dialog, ...dialog.querySelectorAll<HTMLElement>('[role="dialog"], [role="dialog"] > *')].find(
			(el) => el.matches('[role="dialog"], [role="dialog"] > *') && el.getClientRects().length > 0
		) ?? dialog;
	const enter = () => {
		if (dialog.contains(document.activeElement)) return;
		const field = stops(dialog).find((el) =>
			el.matches(
				'input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), select, textarea'
			)
		);
		focusOn(field ?? box());
	};
	// The select field has a focus() of its own, which reads whether its list is open and opens it.
	// An effect that calls this must not depend on that: it would enter again each time the list closes.
	untrack(enter);
	// The click that opened the dialog has not reached the window yet. There it is a click outside of the
	// select field, which then closes its list and drops the focus.
	const again = setTimeout(enter);

	// Some fields drop the focus while their list closes. Then the place in the dialog is the last
	// element that had it, not the start.
	let last: Element | null = document.activeElement;
	const onFocusin = (event: FocusEvent) => {
		if (event.target instanceof Element && dialog.contains(event.target)) last = event.target;
	};

	// In the capture phase: such a field stops the event.
	const onKeydown = (event: KeyboardEvent) => {
		if (event.key !== 'Tab') return;
		const all = stops(dialog);
		if (!all.length) {
			event.preventDefault();
			return;
		}
		const active = document.activeElement;
		const lost = !active || active === document.body;
		if (!lost && !dialog.contains(active)) {
			// A list or calendar that belongs to a field but is attached to <body>.
			if (!active.closest('[inert]')) return;
		}
		const at = all.indexOf((lost ? last : active) as HTMLElement);
		const step = event.shiftKey ? -1 : 1;
		const next = at + step;
		// Inside the row of stops the browser does it by itself.
		if (!lost && next >= 0 && next < all.length) return;
		event.preventDefault();
		(all[next] ?? (event.shiftKey ? all[all.length - 1] : all[0])).focus();
	};
	document.addEventListener('focusin', onFocusin);
	document.addEventListener('keydown', onKeydown, true);
	// A field that disappears while the dialog changes must not take the focus with it.
	const watcher = new MutationObserver(() => {
		if (document.activeElement === document.body && !last?.isConnected) enter();
	});
	watcher.observe(dialog, { childList: true, subtree: true });

	return () => {
		clearTimeout(again);
		watcher.disconnect();
		document.removeEventListener('focusin', onFocusin);
		document.removeEventListener('keydown', onKeydown, true);
		release();
		if (find) giveBack(find);
	};
}

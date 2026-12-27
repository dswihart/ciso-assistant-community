/**
 * The focus stays where the person is when the element that had it disappears.
 *
 * A tree of domains closes and takes its search field along, or a chosen value is removed together with
 * its own button. The browser then drops the focus, and a dialog put it into its first field. When that is
 * a select field its list opened, over everything below it. Now the focus goes to what stands beside the
 * gap, and no list opens.
 */
import { stops } from './focusStops';

/** The field with a tree of folders or classes, and the button in it that opens the tree. */
export const TREE = '[class*="tree-select-"]';
export const TREE_BUTTON = 'button[id*="tree-select-btn-"]';

const TEXT =
	'input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"]), textarea';

/**
 * A select field opens its list each time it gets the focus: it looks at the event, and has a focus() of
 * its own. Nobody has chosen the field here, so it stays closed until a press or a key opens it.
 */
export function quietFocus(field: HTMLElement) {
	const box = field.closest('.multiselect') && field.parentElement;
	const hold = (event: Event) => event.stopPropagation();
	box?.addEventListener('focus', hold, true);
	HTMLElement.prototype.focus.call(field, { preventScroll: true });
	box?.removeEventListener('focus', hold, true);
}

type Step = { parent: Element; index: number };

function stepsTo(el: Element, root: Element): Step[] {
	const steps: Step[] = [];
	for (let node = el; node !== root && node.parentElement; node = node.parentElement)
		steps.push({
			parent: node.parentElement,
			index: [...node.parentElement.children].indexOf(node)
		});
	return steps;
}

/** What stands beside the gap now: the button of the tree that has closed, or else the next field. */
function beside(steps: Step[]): HTMLElement | null {
	for (const { parent, index } of steps) {
		if (!parent.isConnected) continue;
		// Outside of a field and a form there are only the buttons of the dialog, such as "Close".
		if (!parent.closest(`form, .multiselect, ${TREE}`)) return null;
		const near = stops(parent);
		if (!near.length) continue;
		const button = parent.closest(TREE)?.querySelector<HTMLElement>(TREE_BUTTON);
		if (button && near.includes(button)) return button;
		const now = parent.children[index];
		const isNext = (el: Element) =>
			now?.contains(el) || now?.compareDocumentPosition(el) === Node.DOCUMENT_POSITION_FOLLOWING;
		return near.find(isNext) ?? near[near.length - 1];
	}
	return null;
}

/**
 * From now on, what disappears in `root` does not take the focus with it. `otherwise` is called when
 * nothing of the form is left beside it. Returns the function that stops it.
 */
export function keepPlace(root: HTMLElement, otherwise: () => void = () => {}): () => void {
	let last: Element | null = null;
	let steps: Step[] = [];
	let touch = false;
	const note = (target: EventTarget | null) => {
		if (!(target instanceof Element) || !root.contains(target)) return;
		last = target;
		steps = stepsTo(target, root);
	};
	const onFocusin = ({ target }: FocusEvent) => {
		// Safari gives a pressed button no focus, but the box around it. The press says where the person is.
		if (last && last !== target && (target as Node).contains(last)) return;
		note(target);
	};
	const onPointerdown = (event: PointerEvent) => {
		touch = event.pointerType === 'touch';
		note(event.target);
	};
	const onKeydown = () => (touch = false);

	const watcher = new MutationObserver(() => {
		if (last?.isConnected) return;
		const active = document.activeElement;
		const gap = steps.find(({ parent }) => parent.isConnected)?.parent;
		// Safari leaves the focus with a box around the gap, such as the dialog.
		const lost = !active || active === document.body || (!!gap && active.contains(gap));
		if (!lost) return;
		const field = beside(steps);
		if (!field) {
			if (!active || active === document.body) otherwise();
			return;
		}
		// A finger has pressed something else, so the keyboard of the phone must not come up.
		const box = touch && field.matches(TEXT) ? field.parentElement : null;
		if (box) box.setAttribute('tabindex', '-1');
		quietFocus(box ?? field);
	});

	note(document.activeElement);
	document.addEventListener('focusin', onFocusin);
	document.addEventListener('pointerdown', onPointerdown, true);
	document.addEventListener('keydown', onKeydown, true);
	watcher.observe(root, { childList: true, subtree: true });
	return () => {
		watcher.disconnect();
		document.removeEventListener('focusin', onFocusin);
		document.removeEventListener('pointerdown', onPointerdown, true);
		document.removeEventListener('keydown', onKeydown, true);
	};
}

/** The same for a form on a page. In a dialog, the dialog does it (keepFocus.ts). */
export function placeKept(form: HTMLElement) {
	const stop = form.closest('.modal-backdrop, [role="dialog"]') ? undefined : keepPlace(form);
	return { destroy: () => stop?.() };
}

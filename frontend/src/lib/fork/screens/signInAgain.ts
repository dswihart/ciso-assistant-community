import { onMount } from 'svelte';
import { beforeNavigate, goto } from '$app/navigation';
import { m } from '#paraglide/messages.js';
import { asksByItself, hasSaidLeave } from '#lib/fork/work/leaving.js';
import { hasTyped, hasTypedInCard, watchTyping } from '#lib/fork/work/typed.js';
import { TIME_TO_READ } from './refusals.js';

type Way = Parameters<Parameters<typeof beforeNavigate>[0]>[0];

let asked: Promise<boolean> | undefined;
let leading = false;

/** A page for everybody who has signed in. Without a session its layouts lead to the sign-in. */
async function hasEnded(): Promise<boolean> {
	const answer = await fetch('/my-profile', { redirect: 'manual' }).catch(() => undefined);
	void answer?.body?.cancel();
	return answer?.type === 'opaqueredirect';
}

/** What the forms of the app ask before their page is left. */
const isAboutLeaving = (question?: string): boolean =>
	leading ||
	[m.forkWorkLeave(), m.taintedFormMessage(), m.builderUnsavedChangesNavigation()].some(
		(one) => one === question
	);

/**
 * Several parts of a page can ask about one way out: a form, the comments, and the question for all other
 * fields. They do it one right after the other, so the first answer counts for all of them.
 */
function askOnce(): () => void {
	const { confirm } = window;
	let answer: boolean | undefined;
	window.confirm = (question) => {
		if (!isAboutLeaving(question)) return confirm.call(window, question);
		if (answer === undefined) {
			answer = confirm.call(window, question);
			queueMicrotask(() => (answer = undefined));
		}
		return answer;
	};
	return () => (window.confirm = confirm);
}

/** Somebody stays on a page after the session has ended, because of unsaved entries. */
class SignedOut extends Error {}

/** What a table says when it could not be loaded. */
export const whyNoTable = (error: unknown): { message: string; timeout?: number } =>
	error instanceof SignedOut
		? { message: error.message, timeout: TIME_TO_READ }
		: { message: m.anErrorOccurred() };

async function ask(): Promise<boolean> {
	if (!(await hasEnded())) return false;
	const next = encodeURIComponent(location.pathname + location.search);
	leading = true;
	try {
		await goto(`/login?next=${next}`);
	} finally {
		leading = false;
	}
	if (location.pathname !== '/login') throw new SignedOut(m.forkWorkSignedOut());
	return true;
}

/**
 * Many small fields do not ask before their page is left. Nobody chose to leave when a table leads to the
 * sign-in, so any typed text is a reason to ask. On every other way out only the small cards of `typed.ts`
 * are one: other fields may save by themselves or filter something. Call it once, while the outermost layout
 * is being set up.
 */
export function askForTypedText() {
	onMount(() => {
		const stops = [watchTyping(), askOnce()];
		return () => stops.forEach((stop) => stop());
	});
	beforeNavigate((navigation) => {
		if (hasSaidLeave() || asksByItself()) return;
		if (leading ? !hasTyped() : staysHere(navigation) || !hasTypedInCard()) return;
		// When the tab closes or loads again, the browser asks by itself.
		if (navigation.type === 'leave' || !confirm(m.forkWorkLeave())) navigation.cancel();
	});
}

/**
 * Only the address changes, such as the open tab or a filter. The cards keep what they hold. On the way back
 * the window has the new address already, so `from` counts.
 */
const staysHere = ({ from, to, type, shallow, willUnload }: Way): boolean =>
	(shallow && type === 'goto') || (!willUnload && to?.url.pathname === from?.url.pathname);

/**
 * After the server has answered 401 to a part of a page, such as a table: leads to the sign-in when the
 * session has ended, and from there back to this page. Several tables ask only once. While the session
 * lasts nothing is loaded again, so no entry in a form gets lost.
 * @returns whether the page was left
 * @throws when the session has ended and the person stays
 */
export const leadToSignIn = (): Promise<boolean> =>
	(asked ??= ask().finally(() => (asked = undefined)));

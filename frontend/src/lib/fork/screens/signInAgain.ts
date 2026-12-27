import { onMount } from 'svelte';
import { beforeNavigate, goto } from '$app/navigation';
import { m } from '#paraglide/messages.js';
import { asksByItself } from '#lib/fork/work/leaving.js';
import { hasTyped, watchTyping } from '#lib/fork/work/typed.js';

let asked: Promise<boolean> | undefined;
let leading = false;

/** A page for everybody who has signed in. Without a session its layouts lead to the sign-in. */
async function hasEnded(): Promise<boolean> {
	const answer = await fetch('/my-profile', { redirect: 'manual' }).catch(() => undefined);
	void answer?.body?.cancel();
	return answer?.type === 'opaqueredirect';
}

/**
 * Several parts of a page can ask about one way out: a form, the comments, and the question for all other
 * fields. They do it one right after the other, so the first answer counts for all of them.
 */
async function askOnce(leave: () => Promise<void>) {
	const { confirm } = window;
	let answer: boolean | undefined;
	window.confirm = (question) => {
		if (answer === undefined) {
			answer = confirm.call(window, question);
			queueMicrotask(() => (answer = undefined));
		}
		return answer;
	};
	leading = true;
	try {
		await leave();
	} finally {
		window.confirm = confirm;
		leading = false;
	}
}

async function ask(): Promise<boolean> {
	if (!(await hasEnded())) return false;
	const next = encodeURIComponent(location.pathname + location.search);
	await askOnce(() => goto(`/login?next=${next}`));
	return location.pathname === '/login';
}

/**
 * Many small fields do not ask before their page is left. Nobody chose to leave when a table leads to the
 * sign-in, so any typed text is a reason to ask. Call it once, while the outermost layout is being set up.
 */
export function askForTypedText() {
	onMount(watchTyping);
	beforeNavigate((navigation) => {
		if (!leading || asksByItself() || !hasTyped()) return;
		if (!confirm(m.forkWorkLeave())) navigation.cancel();
	});
}

/**
 * After the server has answered 401 to a part of a page, such as a table: leads to the sign-in when the
 * session has ended, and from there back to this page. Several tables ask only once. While the session
 * lasts nothing is loaded again, so no entry in a form gets lost.
 * @returns whether the page was left
 */
export const leadToSignIn = (): Promise<boolean> =>
	(asked ??= ask().finally(() => (asked = undefined)));

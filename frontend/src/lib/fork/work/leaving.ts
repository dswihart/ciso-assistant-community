// Asks before a page with unsaved work is left.

import { onMount } from 'svelte';
import { beforeNavigate, goto } from '$app/navigation';
import { m } from '#paraglide/messages.js';

interface Work {
	unsaved: () => boolean;
	/** Tries to save what is still under way. After this, `unsaved` counts. */
	settle?: () => Promise<void>;
	/** The tab is about to close: there is no time to wait. */
	closing?: () => void;
	/** The person said: leave, and lose it. */
	dropped: () => void;
}

const parts = new Set<Work['unsaved']>();

/** Whether a part of this page has unsaved work and asks by itself before the page is left. */
export const asksByItself = (): boolean => [...parts].some((unsaved) => unsaved());

let saidLeave = false;
/** Whether the person has just said that the page may be left, before a part of it left in a second try. */
export const hasSaidLeave = (): boolean => saidLeave;

/** Call it while the component is being set up, as `beforeNavigate` itself. */
export function askBeforeLeaving({ unsaved, settle, closing, dropped }: Work) {
	let mayGo = false;
	onMount(() => {
		parts.add(unsaved);
		return () => parts.delete(unsaved);
	});
	beforeNavigate((navigation) => {
		if (mayGo || !unsaved()) return;
		// The app only changes the address here. The page stays.
		if (navigation.shallow && navigation.type === 'goto') return;
		if (navigation.willUnload) {
			closing?.();
			// The browser asks by itself.
			navigation.cancel();
			return;
		}
		if (!settle) {
			if (confirm(m.forkWorkLeave())) dropped();
			else navigation.cancel();
			return;
		}
		const { to, type } = navigation;
		const delta = type === 'popstate' ? navigation.delta : 0;
		navigation.cancel();
		settle().then(async () => {
			if (unsaved()) {
				if (!confirm(m.forkWorkLeave())) return;
				saidLeave = true;
			}
			dropped();
			mayGo = true;
			try {
				if (delta) history.go(delta);
				else if (to) await goto(to.url);
			} finally {
				// Going back in the history starts a little later.
				setTimeout(() => (saidLeave = false), delta ? 1000 : 0);
				// Going back in the history ends later, and nothing is unsaved until then.
				mayGo = false;
			}
		});
	});
}

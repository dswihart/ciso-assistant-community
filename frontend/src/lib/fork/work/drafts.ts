// A copy of unsaved text in this browser, for when the page or the browser breaks down.
// It belongs to one person and one text. Signing out deletes all of them, in every tab.

const PREFIX = 'fork-draft:';
const FORGET = 'fork-forget-drafts';
const MOST_DAYS = 7;

export interface Draft {
	text: string;
	summary: string;
	/** The version of the text on the server that this one started from. */
	base: string;
	at: string;
	/** One from before, about which the person has not decided yet. */
	older?: Draft;
}

const nameOf = (user: string, id: string) => `${PREFIX}${user}:${id}`;

// Storage can be shut off or full. Writing goes on without a copy then.
function attempt<T>(job: () => T): T | undefined {
	try {
		return job();
	} catch {
		return undefined;
	}
}

export const readDraft = (user: string, id: string): Draft | undefined =>
	attempt(() => JSON.parse(localStorage.getItem(nameOf(user, id)) ?? 'null')) ?? undefined;

export const writeDraft = (user: string, id: string, draft: Omit<Draft, 'at'> & { at?: string }) =>
	attempt(() =>
		localStorage.setItem(
			nameOf(user, id),
			JSON.stringify({ at: new Date().toISOString(), ...draft })
		)
	);

export const dropDraft = (user: string, id: string) =>
	attempt(() => localStorage.removeItem(nameOf(user, id)));

function dropWhere(isOver: (name: string) => boolean) {
	attempt(() => {
		for (const name of Object.keys(localStorage)) {
			if (name.startsWith(PREFIX) && isOver(name)) localStorage.removeItem(name);
		}
	});
}

/** Deletes the drafts of everybody else, and those that are too old. */
export function tidyDrafts(user: string) {
	const oldest = Date.now() - MOST_DAYS * 24 * 3600 * 1000;
	dropWhere((name) => {
		if (!name.startsWith(nameOf(user, ''))) return true;
		const draft = attempt(() => JSON.parse(localStorage.getItem(name)!) as Draft);
		return !draft || !(Date.parse(draft.at) > oldest);
	});
}

/** For sign-out and for the sign-in page. Tabs that are still open stop writing drafts. */
export function forgetDrafts() {
	attempt(() => window.dispatchEvent(new Event(FORGET)));
	attempt(() => {
		const others = new BroadcastChannel(FORGET);
		others.postMessage(null);
		others.close();
	});
	dropWhere(() => true);
}

/** Calls `stop` when somebody signs out in this browser. Returns the way to end it. */
export function onForget(stop: () => void): () => void {
	const others = attempt(() => new BroadcastChannel(FORGET));
	const heard = () => {
		stop();
		// A tab may have written one in the same moment.
		dropWhere(() => true);
	};
	others?.addEventListener('message', heard);
	window.addEventListener(FORGET, stop);
	return () => {
		others?.close();
		window.removeEventListener(FORGET, stop);
	};
}

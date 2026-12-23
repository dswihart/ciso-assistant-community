import { writable } from 'svelte/store';

/** Off-canvas drawer state below `lg`. Independent from the desktop sidebar `open` state. */
export const mobileNavOpen = writable(false);

/** Hamburger button, so focus can return to it when the drawer closes. */
export const mobileNavTrigger = writable<HTMLButtonElement | null>(null);

// Class names that the steps share. Every colour has a partner for dark mode, and every size is in
// rem, so that it grows with the text size of the browser.

export const focusMark =
	'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primary-800 dark:focus-visible:outline-primary-100';

const clickable = `${focusMark} cursor-pointer rounded-base border font-semibold`;
const button = `${clickable} inline-flex min-h-11 items-center justify-center gap-2 px-5 py-2 text-center`;
const quiet =
	'border-surface-500 dark:border-surface-400 bg-surface-50-950 text-surface-950-50 hover:bg-surface-200-800';

export const mainButton = `${button} border-transparent bg-primary-800-200 text-surface-50-950 hover:bg-primary-900-100`;
export const quietButton = `${button} ${quiet}`;
export const choice = `${clickable} ${quiet} flex flex-1 flex-col gap-2 p-4 text-left`;

export const field = `input ${focusMark} min-h-11 ring-surface-500 dark:ring-surface-400`;
export const code = 'font-mono text-lg font-semibold tracking-[0.08em]';
export const problem = 'font-semibold text-error-950 dark:text-error-100';

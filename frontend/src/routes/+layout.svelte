<script lang="ts">
	import { run } from 'svelte/legacy';
	import { onMount } from 'svelte';

	// Most of the app wide CSS should be put in this file
	import '../app.css';
	import '@fortawesome/fontawesome-free/css/all.min.css';

	import { browser } from '$app/env';
	import { m } from '#paraglide/messages.js';
	import { watchHeadings } from '#lib/fork/screens/headingOrder.js';
	import { watchRefusedFields } from '#lib/fork/screens/refusedField.js';
	import { watchSaveBar } from '#lib/fork/screens/saveBar.js';
	import { watchTextSize } from '#lib/fork/screens/textSize.js';
	import { TIME_TO_READ } from '#lib/fork/screens/refusals.js';
	import { askForTypedText } from '#lib/fork/screens/signInAgain.js';
	import { watchMessageRoom } from '#lib/fork/screens/messageRoom.js';
	import { openFileAfterSignIn } from '#lib/fork/screens/openFile.js';

	askForTypedText();
	openFileAfterSignIn();

	onMount(() => {
		document.body.dataset.hydrated = 'true';
		const stops = [
			watchTextSize(),
			watchHeadings(),
			watchSaveBar(),
			watchMessageRoom(),
			watchRefusedFields()
		];
		return () => stops.forEach((stop) => stop());
	});

	import { Toaster } from 'svelte-sonner';
	import { afterNavigate } from '$app/navigation';
	import { revealActiveTabs } from '#lib/utils/tabs.js';
	import Dialog from '#lib/components/Modals/Modal.svelte';
	import DisplayJSONModal from '#lib/components/Modals/DisplayJSONModal.svelte';
	import CreateModal from '#lib/components/Modals/CreateModal.svelte';
	import DeleteConfirmModal from '#lib/components/Modals/DeleteConfirmModal.svelte';
	import ProblematicScenariosModal from '#lib/components/Modals/ProblematicScenariosModal.svelte';
	import { initializeModalStore, type ModalComponent } from '#lib/components/Modals/stores.js';
	import {
		initializeToastStore,
		getToastStore,
		type ToastSettings
	} from '#lib/components/Toast/stores.js';

	import { getFlash } from 'sveltekit-flash-message';
	import { page } from '$app/state';
	import { clientSideToast } from '#lib/utils/stores.js';
	import { isToastOnTop } from '#lib/utils/viewport.js';

	initializeModalStore();
	initializeToastStore();

	const flash = getFlash(page);
	const toastStore = getToastStore();

	// Tab bars that overflow keep the selected tab in view (deep links like ?tab=custom).
	afterNavigate(() => requestAnimationFrame(() => revealActiveTabs()));

	const toast = (message: string, options: Record<string, string>) => {
		const t: ToastSettings = { message, ...options };

		toastStore.trigger(t);
	};

	interface FlashMessage {
		message: string;
		type: 'success' | 'error' | 'warning' | 'info';
		timeout?: number;
		autohide?: boolean;
	}

	function handleToast(flash: FlashMessage | undefined) {
		if (!flash) return;

		const background =
			flash.type == 'success'
				? 'preset-filled-success-500'
				: flash.type === 'error'
					? 'preset-filled-error-500'
					: flash.type == 'warning'
						? 'preset-filled-warning-500'
						: 'preset-filled-primary-500';

		const toastOptions: ToastSettings = {
			background
		};
		// fork: a warning says why, such as why somebody was led to another page.
		if (flash.type === 'warning') toastOptions.timeout = TIME_TO_READ;

		if (flash.timeout !== undefined) {
			toastOptions.timeout = flash.timeout;
		}
		if (flash.autohide !== undefined) {
			toastOptions.autohide = flash.autohide;
		}

		toast(flash.message, toastOptions);
	}

	clientSideToast.subscribe((flash) => {
		handleToast(flash);
		clientSideToast.set(undefined);
	});

	flash.subscribe(($flash) => {
		handleToast($flash);
		// Clearing the flash message could sometimes
		// be required here to avoid double-toasting.
		flash.set(undefined);
	});

	// fork: below the header (messageRoom.ts), or below the camera of a phone
	const TOAST_TOP = 'max(env(safe-area-inset-top, 0px) + 16px, var(--header-end, 0px) + 8px)';

	interface Props {
		children?: import('svelte').Snippet;
	}

	let { children }: Props = $props();

	const modalRegistry: Record<string, ModalComponent> = {
		// Set a unique modal ID, then pass the component reference
		displayJSONModal: { ref: DisplayJSONModal },
		createModal: { ref: CreateModal },
		deleteConfirmModal: { ref: DeleteConfirmModal },
		problematicScenariosModal: { ref: ProblematicScenariosModal }
	};

	run(() => {
		if (browser && page.url.searchParams.has('refresh')) {
			const url = new URL(page.url.href);
			url.searchParams.delete('refresh');
			window.location.href = url.href;
		}
	});
</script>

<svelte:head>
	<link rel="icon" href="/favicon.ico" />
	<!-- Identity of the installed app. The Enterprise Edition has a layout of its own. -->
	<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials" />
	<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
	<meta name="apple-mobile-web-app-title" content="CISO Assistant" />
</svelte:head>
<Dialog components={modalRegistry} />
<!-- offset clears the ChatWidget button (fixed bottom-6 right-6, 56px) -->
<Toaster
	containerAriaLabel={m.notifications()}
	position={$isToastOnTop ? 'top-center' : 'bottom-right'}
	offset={{ top: TOAST_TOP, bottom: 96, right: 24 }}
	mobileOffset={{ top: TOAST_TOP }}
	visibleToasts={3}
	gap={10}
/>
{@render children?.()}

{#if $flash}
	{@const bg = $flash.type == 'success' ? '#3D9970' : '#FF4136'}
	<div style:background-color={bg} class="flash">{$flash.message}</div>
{/if}

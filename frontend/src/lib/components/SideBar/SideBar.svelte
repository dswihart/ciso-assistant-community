<script lang="ts">
	import { onMount, tick } from 'svelte';
	import SideBarFooter from './SideBarFooter.svelte';
	import SideBarHeader from './SideBarHeader.svelte';
	import SideBarNavigation from './SideBarNavigation.svelte';
	import SideBarToggle from './SideBarToggle.svelte';
	import SideBarHamburger from './SideBarHamburger.svelte';
	import { writable, get } from 'svelte/store';
	import { isBelowLg } from '#lib/utils/viewport.js';
	import { mobileNavOpen, mobileNavTrigger } from './mobileNav.js';

	import { getCookie, setCookie } from '#lib/utils/cookies.js';
	import { driverInstance, tableHandlers, getStartedTrigger } from '#lib/utils/stores.js';
	import { m } from '#paraglide/messages.js';

	import { refreshAll, afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import FirstLoginModal from '#lib/components/Modals/FirstLoginModal.svelte';
	import { breadcrumbs, goto } from '#lib/utils/breadcrumbs.js';
	import { driver } from 'driver.js';
	import 'driver.js/dist/driver.css';
	import { getFlash } from 'sveltekit-flash-message';
	import './driver-custom.css';
	import LoadingSpinner from '../utils/LoadingSpinner.svelte';
	import {
		getModalStore,
		type ModalComponent,
		type ModalSettings
	} from '#lib/components/Modals/stores.js';

	interface Props {
		open: boolean;
		sideBarVisibleItems: Record<string, boolean>;
	}

	let { open = $bindable(), sideBarVisibleItems }: Props = $props();

	const user = page.data?.user;

	// id is not needed, just to help us with authoring
	// this is not great, but couldn't find a way for i18n while separating the file.
	// NOTE: .svelte.ts files might help here https://svelte.dev/docs/svelte/svelte-js-files
	const steps = [
		{
			id: 1,
			element: 'none',
			popover: {
				title: m.tourWelcomeTitle(),
				description: m.tourWelcomeDescription()
			}
		},
		{
			id: 2,
			element: '#sidebar-more-btn',
			popover: {
				description: m.tourHelpButtonDescription()
			}
		},
		{
			id: 3,
			element: 'button[type="button"][id$="organization"]',
			popover: {
				title: m.tourOrganizationTitle(),
				description: m.tourOrganizationDescription()
			}
		},
		{
			id: 4,
			element: '#domains',
			popover: {
				description: m.tourDomainsDescription()
			}
		},
		{
			id: 5,
			element: '#add-button',
			popover: {
				description: m.tourDomainAddDescription()
			}
		},
		{
			id: 6,
			element: '#perimeters',
			popover: {
				description: m.tourPerimetersDescription()
			}
		},
		{
			id: 7,
			element: '#add-button',
			popover: {
				description: m.tourPerimeterAddDescription()
			}
		},
		{
			id: 8,
			element: 'catalog-step',
			popover: {
				title: m.tourCatalogTitle(),
				description: m.tourCatalogDescription()
			}
		},
		{
			id: 9,
			element: 'button[type="button"][id$="catalog"]',
			popover: {
				description: m.tourCatalogBrowseDescription()
			}
		},
		{
			id: 10,
			element: '#frameworks',
			popover: {
				title: m.tourFrameworksTitle(),
				description: m.tourFrameworksDescription()
			}
		},
		{
			id: 11,
			element: '#add-button',
			popover: {
				description: m.tourFrameworkAddDescription()
			}
		},
		{
			id: 12,
			element: '#riskMatrices',
			popover: {
				title: m.tourRiskMatricesTitle(),
				description: m.tourRiskMatricesDescription()
			}
		},
		{
			id: 13,
			element: '#add-button',
			popover: {
				description: m.tourMatricesAddDescription()
			}
		},
		{
			id: 14,
			element: 'button[type="button"][id$="compliance"]',
			popover: {
				description: m.tourComplianceDescription()
			}
		},
		{
			id: 15,
			element: '#complianceAssessments',
			popover: {
				title: m.tourAuditsTitle(),
				description: m.tourAuditsDescription()
			}
		},
		{
			id: 16,
			element: 'button[type="button"][id$="risk"]',
			popover: {
				description: m.tourRiskDescription()
			}
		},
		{
			id: 17,
			element: '#riskAssessments',
			popover: {
				title: m.tourRiskAssessmentTitle(),
				description: m.tourRiskAssessmentDescription()
			}
		},
		{
			id: 18,
			element: 'button[type="button"][id$="overview"]',
			popover: {
				title: m.tourAnalyticsTitle(),
				description: m.tourAnalyticsDescription()
			}
		},
		{
			id: 19,
			element: '#analytics',
			popover: {
				description: m.tourAnalyticsViewDescription()
			}
		},
		{
			id: 20,
			element: '#myAssignments',
			popover: {
				description: m.tourAssignmentsDescription()
			}
		},
		{
			id: 21,
			element: '#sidebar-more-btn',
			popover: {
				title: m.tourHelpFinalTitle(),
				description: m.tourHelpFinalDescription()
			}
		}
	];

	const modalStore = getModalStore();
	const flash = getFlash(page);

	function modalFirstLogin(): void {
		const modalComponent: ModalComponent = {
			ref: FirstLoginModal,
			props: {
				actions: [
					{
						label: m.browsePresets(),
						description: m.browsePresetsDescription(),
						action: () => {
							window.location.href = '/presets';
							return true;
						},
						btnIcon: 'fa-rocket'
					},
					{
						label: m.showGuidedTour(),
						description: m.showGuidedTourDescription(),
						action: triggerVisit,
						btnIcon: 'fa-wand-magic-sparkles'
					},
					{
						label: m.loadDemoData(),
						description: m.loadDemoDataDescription(),
						action: loadDemoDomain,
						btnIcon: 'fa-file-import',
						async: true
					},
					{
						label: m.customizeFeatureFlags(),
						description: m.customizeFeatureFlagsDescription(),
						action: () => {
							window.location.href = '/settings?tab=featureFlags';
							return true;
						},
						btnIcon: 'fa-sliders'
					}
				]
			}
		};
		const modal: ModalSettings = {
			type: 'component',
			component: modalComponent,
			title: m.firstTimeLoginModalTitle(),
			body: m.firstTimeLoginModalDescription(),
			response: dismissOnboarding
		};
		modalStore.trigger(modal);
	}

	function dismissOnboarding(): void {
		if (user?.preferences?.ui?.onboarding_dismissed) return;
		fetch('/fe-api/user-preferences', {
			method: 'PATCH',
			body: JSON.stringify({ ui: { onboarding_dismissed: true } })
		});
	}

	const loading = writable(false);

	async function loadDemoDomain() {
		$loading = true;
		const response = await fetch('/folders/import-dummy/', { method: 'POST' });
		if (!response.ok) {
			const { error } = await response.json().catch(() => ({}));
			if (error === 'demoDataAlreadyLoaded') {
				flash.set({ type: 'error', message: m.demoDataAlreadyImported() });
			} else if (error === 'demoDomainNameTaken') {
				flash.set({ type: 'error', message: m.demoDomainNameTaken() });
			} else {
				flash.set({ type: 'error', message: m.errorOccuredDuringImport() });
			}
			console.error('Failed to load demo data');
			$loading = false;
			return false;
		}
		flash.set({ type: 'success', message: m.successfullyImportedFolder() });

		await goto('/folders', {
			crumbs: breadcrumbs,
			label: m.domains(),
			breadcrumbAction: 'replace'
		});

		refreshAll();
		Object.values($tableHandlers).forEach((handler) => {
			handler.invalidate();
		});
		$loading = false;
		return true;
	}

	function triggerVisit() {
		// Below lg the nav lives in an off-canvas drawer: open it so the tour targets are visible.
		if (get(isBelowLg)) mobileNavOpen.set(true);
		const translatedSteps = steps;
		const driverObj = driver({
			showProgress: true,
			steps: translatedSteps,
			popoverClass: 'custom-driver-theme',
			// Below lg: show the drawer only for steps that point inside it. Page content is
			// inert while the drawer is open, so its steps could not be followed otherwise.
			onHighlightStarted: (element) => {
				if (!element || !get(isBelowLg)) return;
				const inDrawer = !!asideEl?.contains(element);
				if (inDrawer === get(mobileNavOpen)) return;
				mobileNavOpen.set(inDrawer);
				// Reposition once the drawer transition (300ms) has ended
				setTimeout(() => driverObj.isActive() && driverObj.refresh(), 350);
			},
			onDestroyed: () => {
				if (get(isBelowLg)) closeMobileNav();
			}
		});
		$driverInstance = driverObj;
		driverObj.drive();
		return true;
	}

	onMount(() => {
		const showFirstLoginModal =
			getCookie('show_first_login_modal') === 'true' &&
			!user.preferences?.ui?.onboarding_dismissed &&
			user.accessible_domains.length === 0;
		// NOTE: For now, there is only a single guided tour, which is targeted at an administrator.
		// Later, we will have tours for domain managers, analysts etc.
		if (showFirstLoginModal && user.is_admin) {
			modalFirstLogin();
		}
		setCookie('show_first_login_modal', 'false');
	});

	// Watch for trigger from the top bar "Get Started" button
	$effect(() => {
		if ($getStartedTrigger) {
			getStartedTrigger.set(false);
			modalFirstLogin();
		}
	});

	let classesSidebarOpen = $derived((open: boolean) => (open ? '' : '-ml-56 pointer-events-none'));

	// ---- Off-canvas drawer below lg (desktop `open` state is untouched) ----
	let asideEl: HTMLElement | undefined = $state();
	let wasMobileOpen = false;

	// The Enterprise Edition has a header of its own, without the menu button. Then it stands here.
	let rootEl: HTMLElement | undefined = $state();
	let ownMenuButton = $state(false);
	onMount(async () => {
		await tick(); // a header after the sidebar has its button now
		ownMenuButton = !get(mobileNavTrigger);
	});

	// Such a header does not know the drawer either: header and page are inert while it is open.
	$effect(() => {
		if (!ownMenuButton || !$mobileNavOpen || !$isBelowLg) return;
		const others = [...(rootEl?.parentElement?.children ?? [])].filter(
			(el): el is HTMLElement => el instanceof HTMLElement && el !== rootEl && !el.inert
		);
		for (const el of others) el.inert = true;
		return () => {
			for (const el of others) el.inert = false;
		};
	});

	function closeMobileNav() {
		mobileNavOpen.set(false);
	}

	function handleWindowKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape' && $mobileNavOpen && !e.defaultPrevented) closeMobileNav();
	}

	// Close on route change, unless the guided tour is running (it drives the sidebar).
	afterNavigate(() => {
		if ($mobileNavOpen && !$driverInstance?.isActive()) closeMobileNav();
	});

	// Leaving the mobile layout (resize/rotate) must not leave the drawer state or scroll lock behind.
	$effect(() => {
		if (!$isBelowLg && $mobileNavOpen) closeMobileNav();
	});

	// Body scroll lock + focus management while the drawer is open.
	$effect(() => {
		const isOpen = $mobileNavOpen && $isBelowLg;
		if (isOpen) {
			const prevOverflow = document.body.style.overflow;
			document.body.style.overflow = 'hidden';
			tick().then(() => {
				asideEl?.querySelector<HTMLElement>('a[href], button:not([disabled])')?.focus();
			});
			wasMobileOpen = true;
			return () => {
				document.body.style.overflow = prevOverflow;
			};
		}
		if (wasMobileOpen) {
			wasMobileOpen = false;
			$mobileNavTrigger?.focus();
		}
	});
</script>

<svelte:window onkeydown={handleWindowKeydown} />

<div data-testid="sidebar" class="sidebar" bind:this={rootEl}>
	{#if ownMenuButton}
		<div
			class="own-menu-button lg:hidden print:hidden fixed top-1.5 left-[max(0.5rem,env(safe-area-inset-left))] z-[51]"
			inert={$mobileNavOpen && $isBelowLg}
		>
			<SideBarHamburger />
		</div>
	{/if}
	{#if $mobileNavOpen && $isBelowLg}
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
		<div
			class="lg:hidden fixed inset-0 z-[55] bg-black/50"
			data-testid="sidebar-backdrop"
			onclick={closeMobileNav}
		></div>
	{/if}
	<aside
		bind:this={asideEl}
		id="app-sidebar"
		inert={$isBelowLg ? !$mobileNavOpen : !open}
		class="flex w-64 shadow transition-all duration-300 fixed h-screen overflow-visible top-0 left-0 z-20 max-lg:w-[min(18rem,92vw)] max-lg:h-dvh max-lg:z-[60] max-lg:ml-0 max-lg:pointer-events-auto {$mobileNavOpen
			? 'max-lg:translate-x-0'
			: 'max-lg:-translate-x-full'} {classesSidebarOpen(open)}"
	>
		<nav class="flex-1 flex flex-col overflow-y-auto overflow-x-hidden bg-surface-50-950 py-4 px-3">
			<!-- The hamburger is inert while the drawer is open, so the drawer needs its own close button -->
			<button
				type="button"
				class="lg:hidden print:hidden self-end shrink-0 inline-flex min-h-11 min-w-11 items-center justify-center"
				aria-label={m.closeNavigationMenu()}
				data-testid="sidebar-close-btn"
				onclick={closeMobileNav}
			>
				<i class="fa-solid fa-xmark text-lg" aria-hidden="true"></i>
			</button>
			<SideBarHeader />
			<SideBarNavigation {sideBarVisibleItems} />
			<SideBarFooter on:getStarted={modalFirstLogin} />
		</nav>
	</aside>
	{#if $loading}
		<div
			class="fixed inset-0 flex items-center justify-center bg-surface-50-950 bg-opacity-60 z-1000"
		>
			<div class="flex flex-col items-center space-y-4 p-6 rounded-lg bg-surface-50-950 shadow-lg">
				<LoadingSpinner />

				<p class="text-sm text-surface-700-300 font-medium text-center">
					{m.importingDemoData()}
				</p>

				<p class="text-xs text-surface-600-400 text-center max-w-xs">
					{m.demoEnvironmentBeingPrepared()}
				</p>
			</div>
		</div>
	{/if}

	<SideBarToggle bind:open />
</div>

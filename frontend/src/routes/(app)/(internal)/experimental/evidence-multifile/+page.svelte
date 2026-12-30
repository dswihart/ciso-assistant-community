<script lang="ts">
	import { pageTitle } from '#lib/utils/stores.js';
	import { m } from '#paraglide/messages.js'; // fork
	import { getLocale } from '#paraglide/runtime.js'; // fork
	import Marked from '#lib/fork/screens/Marked.svelte'; // fork
	import { sizeText as fmtSize } from '#lib/fork/screens/pilotWords.js'; // fork

	$pageTitle = m.forkMultiTitle();

	type FileEntry = {
		name: string;
		size: number;
		hash: string;
		mime: string;
	};

	type RevStatus = 'draft' | 'in_review' | 'approved' | 'rejected';

	type Revision = {
		version: number;
		uploadedAt: string;
		uploadedBy: string;
		status: RevStatus;
		reviewedAt?: string;
		reviewedBy?: string;
		reviewComment?: string;
		observation: string;
		link?: string;
		files: FileEntry[];
	};

	const short = (h: string) => `${h.slice(0, 6)}…${h.slice(-4)}`;

	const totalSize = (files: FileEntry[]) => files.reduce((s, f) => s + f.size, 0);

	const manifestHash = (files: FileEntry[]) => {
		const sorted = [...files].map((f) => f.hash).sort();
		return sorted.length === 0
			? '∅'
			: `${sorted[0].slice(0, 4)}${sorted[sorted.length - 1].slice(0, 4)}…m${sorted.length}`;
	};

	const evidence = {
		name: m.forkMultiBundleName(),
		owner: 'Alice Martin',
		expiry: '2026-06-30',
		labels: ['SOC2', m.forkMultiLabelAnnual(), 'IAM']
	};

	const revisions: Revision[] = [
		{
			version: 1,
			uploadedAt: '2026-01-10',
			uploadedBy: 'Alice Martin',
			status: 'approved',
			reviewedAt: '2026-01-15',
			reviewedBy: 'Carla Reyes',
			reviewComment: m.forkMultiReviewFirst(),
			observation: m.forkMultiNoteFirst(),
			files: [
				{
					name: 'access-review-summary.pdf',
					size: 2_140_000,
					hash: 'e4a91c2f8b3d4a91c2f8b3d4a91c2f8b3d4a91c2f8b3d4a91c2f8b3d4a91c2f8',
					mime: 'application/pdf'
				},
				{
					name: 'user-list-q1.xlsx',
					size: 4_600_000,
					hash: 'c27dabcdc27dabcdc27dabcdc27dabcdc27dabcdc27dabcdc27dabcdc27dabcd',
					mime: 'application/vnd.openxmlformats'
				}
			]
		},
		{
			version: 2,
			uploadedAt: '2026-02-12',
			uploadedBy: 'Bob Singh',
			status: 'rejected',
			reviewedAt: '2026-02-18',
			reviewedBy: 'Carla Reyes',
			reviewComment: m.forkMultiReviewSecond(),
			observation: m.forkMultiNoteSecond(),
			files: [
				{
					name: 'access-review-summary.pdf',
					size: 2_140_000,
					hash: 'e4a91c2f8b3d4a91c2f8b3d4a91c2f8b3d4a91c2f8b3d4a91c2f8b3d4a91c2f8',
					mime: 'application/pdf'
				},
				{
					name: 'user-list-q1.xlsx',
					size: 4_600_000,
					hash: 'c27dabcdc27dabcdc27dabcdc27dabcdc27dabcdc27dabcdc27dabcdc27dabcd',
					mime: 'application/vnd.openxmlformats'
				},
				{
					name: 'draft-summary.docx',
					size: 320_000,
					hash: '7711aabb7711aabb7711aabb7711aabb7711aabb7711aabb7711aabb7711aabb',
					mime: 'application/vnd.openxmlformats'
				}
			]
		},
		{
			version: 3,
			uploadedAt: '2026-03-20',
			uploadedBy: 'Bob Singh',
			status: 'approved',
			reviewedAt: '2026-03-22',
			reviewedBy: 'Carla Reyes',
			reviewComment: m.forkMultiReviewThird(),
			observation: m.forkMultiNoteThird(),
			files: [
				{
					name: 'access-review-summary.pdf',
					size: 2_140_000,
					hash: 'e4a91c2f8b3d4a91c2f8b3d4a91c2f8b3d4a91c2f8b3d4a91c2f8b3d4a91c2f8',
					mime: 'application/pdf'
				},
				{
					name: 'user-list-q1.xlsx',
					size: 4_600_000,
					hash: 'c27dabcdc27dabcdc27dabcdc27dabcdc27dabcdc27dabcdc27dabcdc27dabcd',
					mime: 'application/vnd.openxmlformats'
				},
				{
					name: 'ticket-export.csv',
					size: 1_500_000,
					hash: '9a12ef549a12ef549a12ef549a12ef549a12ef549a12ef549a12ef549a12ef54',
					mime: 'text/csv'
				}
			]
		},
		{
			version: 4,
			uploadedAt: '2026-04-15',
			uploadedBy: 'Alice Martin',
			status: 'in_review',
			observation: m.forkMultiNoteFourth(),
			link: 'https://confluence.example.com/x/access-review-q1',
			files: [
				{
					name: 'access-review-summary.pdf',
					size: 2_140_000,
					hash: 'e4a91c2f8b3d4a91c2f8b3d4a91c2f8b3d4a91c2f8b3d4a91c2f8b3d4a91c2f8',
					mime: 'application/pdf'
				},
				{
					name: 'user-list-q1.xlsx',
					size: 4_810_000,
					hash: 'd9ff0011d9ff0011d9ff0011d9ff0011d9ff0011d9ff0011d9ff0011d9ff0011',
					mime: 'application/vnd.openxmlformats'
				},
				{
					name: 'ticket-export.csv',
					size: 1_500_000,
					hash: '9a12ef549a12ef549a12ef549a12ef549a12ef549a12ef549a12ef549a12ef54',
					mime: 'text/csv'
				},
				{
					name: 'remediation-log.pdf',
					size: 4_010_000,
					hash: '11f3aabb11f3aabb11f3aabb11f3aabb11f3aabb11f3aabb11f3aabb11f3aabb',
					mime: 'application/pdf'
				}
			]
		}
	];

	const current = revisions[revisions.length - 1];

	type DiffRow = {
		state: 'added' | 'removed' | 'replaced' | 'unchanged';
		name: string;
		from?: FileEntry;
		to?: FileEntry;
	};

	function diff(base: Revision | null, target: Revision): DiffRow[] {
		const baseFiles = base ? base.files : [];
		const baseByName = new Map(baseFiles.map((f) => [f.name, f]));
		const targetByName = new Map(target.files.map((f) => [f.name, f]));
		const allNames = new Set<string>([...baseByName.keys(), ...targetByName.keys()]);

		const rows: DiffRow[] = [];
		for (const name of allNames) {
			const from = baseByName.get(name);
			const to = targetByName.get(name);
			if (from && to) {
				rows.push({
					state: from.hash === to.hash ? 'unchanged' : 'replaced',
					name,
					from,
					to
				});
			} else if (to) {
				rows.push({ state: 'added', name, to });
			} else if (from) {
				rows.push({ state: 'removed', name, from });
			}
		}
		const order: Record<DiffRow['state'], number> = {
			added: 0,
			replaced: 1,
			removed: 2,
			unchanged: 3
		};
		return rows.sort((a, b) => order[a.state] - order[b.state] || a.name.localeCompare(b.name));
	}

	function diffSummary(rows: DiffRow[]) {
		const c = { added: 0, replaced: 0, removed: 0, unchanged: 0 };
		for (const r of rows) c[r.state]++;
		return c;
	}

	const stateColor: Record<DiffRow['state'], string> = {
		added: 'text-green-700 bg-green-50 border-green-200',
		replaced: 'text-amber-700 bg-amber-50 border-amber-200',
		removed: 'text-red-700 bg-red-50 border-red-200',
		unchanged: 'text-gray-500 bg-gray-50 border-gray-200'
	};

	const stateLabel: Record<DiffRow['state'], string> = {
		added: m.forkMultiStateNew(),
		replaced: m.forkMultiStateReplaced(),
		removed: m.forkMultiStateRemoved(),
		unchanged: m.forkMultiStateUnchanged()
	};

	const stateGlyph: Record<DiffRow['state'], string> = {
		added: '+',
		replaced: '~',
		removed: '−',
		unchanged: '='
	};

	const statusStyle: Record<RevStatus, string> = {
		draft: 'bg-gray-100 text-gray-700 border-gray-300',
		in_review: 'bg-amber-100 text-amber-800 border-amber-300',
		approved: 'bg-green-100 text-green-800 border-green-300',
		rejected: 'bg-red-100 text-red-800 border-red-300'
	};
	const statusLabel: Record<RevStatus, string> = {
		draft: m.draft(),
		in_review: m.quickFormInReviewStatus(),
		approved: m.reviewStatusApproved(),
		rejected: m.reviewStatusRejected()
	};
	const reviewed = (rev: Revision) =>
		m.forkMultiReviewed({
			status: statusLabel[rev.status],
			name: rev.reviewedBy ?? '',
			date: rev.reviewedAt ?? ''
		});
	const statusIcon: Record<RevStatus, string> = {
		draft: 'fa-pencil',
		in_review: 'fa-hourglass-half',
		approved: 'fa-circle-check',
		rejected: 'fa-circle-xmark'
	};

	// Instance-level setting: whether new revisions go through a formal review cycle.
	// OFF (default): every new revision is auto-approved with the uploader as their own reviewer.
	// ON: new revisions land as in_review and need an explicit Approve/Reject.
	let instanceRequiresReview = $state(false);

	function displayRev(rev: Revision): Revision {
		if (instanceRequiresReview) return rev;
		// Auto-approve transform: the upload itself is the moment of approval.
		return {
			...rev,
			status: 'approved',
			reviewedBy: rev.uploadedBy,
			reviewedAt: rev.uploadedAt,
			reviewComment: undefined
		};
	}

	const displayCurrent = $derived(displayRev(revisions[revisions.length - 1]));
	const lastApproved = $derived(
		[...revisions]
			.reverse()
			.map(displayRev)
			.find((r) => r.status === 'approved') ?? null
	);

	let tab = $state<'current' | 'history' | 'compare' | 'new'>('history');
	let baseVersion = $state<number>(2);
	let targetVersion = $state<number>(4);
	let showUnchanged = $state(true);

	// "New revision" mockup state: per-file action against the current revision.
	type DraftAction = 'keep' | 'replace' | 'remove';
	type DraftEntry = {
		name: string;
		baseSize: number;
		baseHash: string;
		action: DraftAction;
		newSize?: number;
		newHash?: string;
	};

	let draftEntries = $state<DraftEntry[]>(
		current.files.map((f) => ({
			name: f.name,
			baseSize: f.size,
			baseHash: f.hash,
			action: 'keep'
		}))
	);
	// Pre-seed a couple of operations to demonstrate the four states.
	draftEntries[1] = {
		...draftEntries[1],
		action: 'replace',
		newSize: 5_120_000,
		newHash: 'aa00bb11aa00bb11aa00bb11aa00bb11aa00bb11aa00bb11aa00bb11aa00bb11'
	};
	draftEntries[3] = { ...draftEntries[3], action: 'remove' };

	let draftAdditions = $state<{ name: string; size: number; hash: string }[]>([
		{
			name: 'incident-followup.pdf',
			size: 980_000,
			hash: 'cc55dd66cc55dd66cc55dd66cc55dd66cc55dd66cc55dd66cc55dd66cc55dd66'
		}
	]);
	let draftObservation = $state(m.forkMultiNoteDraft());

	// Client-side hashing (Web Crypto) — what enables true wire-level dedup.
	let fileInput: HTMLInputElement | null = $state(null);
	let hashing = $state<{ name: string; progress: 'hashing' | 'done' | 'duplicate' | 'replaced' }[]>(
		[]
	);

	async function hashFile(file: File): Promise<string> {
		const buf = await file.arrayBuffer();
		const hashBuf = await crypto.subtle.digest('SHA-256', buf);
		return Array.from(new Uint8Array(hashBuf))
			.map((b) => b.toString(16).padStart(2, '0'))
			.join('');
	}

	async function handleFiles(files: FileList) {
		const newRecords = Array.from(files).map((f) => ({
			name: f.name,
			progress: 'hashing' as const
		}));
		hashing = [...hashing, ...newRecords];

		for (let i = 0; i < files.length; i++) {
			const file = files[i];
			const hash = await hashFile(file);
			const recordIdx = hashing.length - newRecords.length + i;

			// 1. Same name as an inherited file?
			const sameNameIdx = draftEntries.findIndex((e) => e.name === file.name);
			if (sameNameIdx >= 0) {
				const e = draftEntries[sameNameIdx];
				if (e.baseHash === hash) {
					// Bit-identical content → no-op. Still inherited; nothing to upload.
					hashing[recordIdx] = { ...hashing[recordIdx], progress: 'duplicate' };
					continue;
				}
				// Same name, different content → auto-promote to Replace.
				draftEntries[sameNameIdx] = {
					...e,
					action: 'replace',
					newSize: file.size,
					newHash: hash
				};
				hashing[recordIdx] = { ...hashing[recordIdx], progress: 'replaced' };
				continue;
			}

			// 2. Same hash as an inherited file (different name)? Still add as new — we don't
			//    auto-rename — but flag it so the user can decide.
			// 3. Otherwise: a genuinely new file.
			draftAdditions = [...draftAdditions, { name: file.name, size: file.size, hash }];
			hashing[recordIdx] = { ...hashing[recordIdx], progress: 'done' };
		}
	}

	function onDrop(e: DragEvent) {
		e.preventDefault();
		if (e.dataTransfer?.files?.length) handleFiles(e.dataTransfer.files);
	}

	function setAction(idx: number, action: DraftAction) {
		const e = draftEntries[idx];
		if (action === 'replace' && e.action !== 'replace') {
			// fake a replacement
			draftEntries[idx] = {
				...e,
				action,
				newSize: Math.round(e.baseSize * (0.85 + Math.random() * 0.4)),
				newHash: 'ffeeddccbbaa9988ffeeddccbbaa9988ffeeddccbbaa9988ffeeddccbbaa9988'
			};
		} else {
			draftEntries[idx] = { ...e, action, newSize: undefined, newHash: undefined };
		}
	}

	const draftPreview = $derived.by(() => {
		const inherited = draftEntries.filter((e) => e.action === 'keep');
		const replaced = draftEntries.filter((e) => e.action === 'replace');
		const removed = draftEntries.filter((e) => e.action === 'remove');
		const finalFiles: FileEntry[] = [
			...inherited.map((e) => ({
				name: e.name,
				size: e.baseSize,
				hash: e.baseHash,
				mime: ''
			})),
			...replaced.map((e) => ({
				name: e.name,
				size: e.newSize!,
				hash: e.newHash!,
				mime: ''
			})),
			...draftAdditions.map((a) => ({ ...a, mime: '' }))
		];
		return {
			finalFiles,
			counts: {
				inherited: inherited.length,
				replaced: replaced.length,
				removed: removed.length,
				added: draftAdditions.length
			},
			totalSize: finalFiles.reduce((s, f) => s + f.size, 0),
			manifest: manifestHash(finalFiles)
		};
	});

	const compareDiff = $derived(
		diff(
			revisions.find((r) => r.version === baseVersion) ?? null,
			revisions.find((r) => r.version === targetVersion) ?? revisions[revisions.length - 1]
		)
	);
	const compareSummary = $derived(diffSummary(compareDiff));
</script>

<div class="p-6 space-y-6">
	<!-- Disclaimer -->
	<div class="rounded border border-amber-300 bg-amber-50 px-4 py-2 text-amber-900 text-sm">
		<i class="fa-solid fa-flask mr-2"></i>
		<Marked text={m.forkMultiNotice()} />
	</div>

	<!-- Admin / instance setting strip -->
	<div
		class="rounded border bg-slate-900 text-white px-4 py-3 text-sm flex items-center justify-between"
	>
		<div class="flex items-center gap-2">
			<i class="fa-solid fa-shield-halved text-amber-400"></i>
			<span class="text-xs uppercase tracking-wide text-slate-300">{m.forkMultiSetting()}</span>
			<span>{m.forkMultiRequireReview()}</span>
		</div>
		<label class="inline-flex items-center gap-2 cursor-pointer">
			<span class="text-xs text-slate-300">
				{instanceRequiresReview ? m.forkMultiStrict() : m.forkMultiLight()}
			</span>
			<input
				type="checkbox"
				bind:checked={instanceRequiresReview}
				class="w-10 h-5 appearance-none rounded-full bg-slate-600 checked:bg-blue-500
					relative cursor-pointer transition-colors
					before:content-[''] before:absolute before:top-0.5 before:left-0.5 before:w-4 before:h-4
					before:bg-white before:rounded-full before:transition-transform
					checked:before:translate-x-5"
			/>
		</label>
	</div>
	<div class="text-xs text-surface-600-400 -mt-4 px-1">
		<Marked text={m.forkMultiSettingText()} />
	</div>

	<!-- ───── SIMPLE CASE DEMO ───── -->
	<section class="border rounded-lg p-4 bg-surface-50-950 space-y-3">
		<header class="flex items-center justify-between">
			<div>
				<div class="text-xs uppercase tracking-wide text-surface-600-400">
					{m.forkMultiSimple()}
				</div>
				<h2 class="font-semibold">{m.forkMultiSimpleName()}</h2>
				<div class="mt-1 flex flex-wrap gap-2 text-xs">
					<span class="px-2 py-0.5 rounded bg-surface-100-900">
						<i class="fa-solid fa-user mr-1"></i>{'Dana Lopez'}
					</span>
					<span class="px-2 py-0.5 rounded bg-surface-100-900">
						<i class="fa-solid fa-calendar mr-1"></i>{m.forkMultiExpires({ date: '2027-01-15' })}
					</span>
					<span class="px-2 py-0.5 rounded bg-blue-50 text-blue-700">{m.policy()}</span>
				</div>
			</div>
			<div class="text-right text-sm">
				<div class="flex items-center gap-2 justify-end">
					<strong>v3</strong>
					<span
						class="text-xs px-2 py-0.5 rounded border inline-flex items-center gap-1 {instanceRequiresReview
							? statusStyle.in_review
							: statusStyle.approved}"
					>
						<i
							class="fa-solid {instanceRequiresReview ? statusIcon.in_review : statusIcon.approved}"
						></i>
						{instanceRequiresReview ? statusLabel.in_review : statusLabel.approved}
					</span>
				</div>
				<div class="text-xs text-surface-600-400">
					{m.forkMultiFile({
						size: m.forkLabMegabytes({ size: (0.4).toLocaleString(getLocale()) })
					})}
				</div>
			</div>
		</header>

		<div class="border rounded text-sm">
			<div class="px-3 py-2 flex items-center gap-2">
				<i class="fa-solid fa-file text-surface-500"></i>
				<span class="flex-1 truncate">privacy-policy-2026.pdf</span>
				<span class="text-xs text-surface-600-400 tabular-nums"
					>{m.forkLabKilobytes({ size: 412 })}</span
				>
				<span class="text-xs font-mono text-surface-500">8a3c…f201</span>
				<button class="text-surface-600-400 hover:text-blue-600" title={m.download()}>
					<i class="fa-solid fa-download"></i>
				</button>
			</div>
		</div>

		<div class="flex items-center justify-between">
			<div class="text-xs text-surface-600-400 italic">
				<Marked text={m.forkMultiSimpleHelp()} />
				{#if instanceRequiresReview}
					<Marked text={m.forkMultiWillReview()} />
				{:else}
					{m.forkMultiWillApprove()}
				{/if}
			</div>
			<button class="px-3 py-1.5 rounded bg-blue-600 dark:bg-blue-700 text-white text-sm">
				<i class="fa-solid fa-cloud-arrow-up mr-1"></i>{m.forkMultiUpload()}
			</button>
		</div>
	</section>

	<!-- ───── BUNDLE CASE DEMO ───── -->
	<div class="text-xs uppercase tracking-wide text-surface-600-400 pt-2 border-t">
		{m.forkMultiBundle()}
	</div>

	<!-- Evidence header -->
	<header class="border rounded-lg p-4 bg-surface-50-950">
		<div class="flex items-start justify-between gap-4">
			<div>
				<div class="text-xs uppercase tracking-wide text-surface-600-400">{m.evidence()}</div>
				<h1 class="text-xl font-semibold">{evidence.name}</h1>
				<div class="mt-2 flex flex-wrap gap-2 text-xs">
					<span class="px-2 py-0.5 rounded bg-surface-100-900">
						<i class="fa-solid fa-user mr-1"></i>{evidence.owner}
					</span>
					<span class="px-2 py-0.5 rounded bg-surface-100-900">
						<i class="fa-solid fa-calendar mr-1"></i>{m.forkMultiExpires({ date: evidence.expiry })}
					</span>
					{#each evidence.labels as l}
						<span class="px-2 py-0.5 rounded bg-blue-50 text-blue-700">{l}</span>
					{/each}
				</div>
				<div class="mt-3 text-xs text-surface-600-400">
					<Marked text={m.forkMultiLevels()} />
				</div>
			</div>
			<div class="text-right text-sm space-y-1">
				<div class="flex items-center justify-end gap-2">
					<span class="text-xs uppercase tracking-wide text-surface-600-400"
						>{m.forkMultiCurrentLabel()}</span
					>
					<strong class="text-base">v{current.version}</strong>
					<span
						class="px-2 py-0.5 rounded border text-xs inline-flex items-center gap-1 {statusStyle[
							displayCurrent.status
						]}"
					>
						<i class="fa-solid {statusIcon[displayCurrent.status]}"></i>
						{statusLabel[displayCurrent.status]}
					</span>
				</div>
				<div class="text-xs text-surface-600-400">
					{m.forkMultiFiles({
						count: current.files.length,
						size: fmtSize(totalSize(current.files))
					})}
				</div>
				<div class="font-mono text-xs text-surface-600-400">
					{m.forkMultiManifest({ hash: manifestHash(current.files) })}
				</div>
				{#if displayCurrent.status !== 'approved' && lastApproved}
					<div class="mt-2 text-xs text-surface-600-400 border-t pt-1">
						<i class="fa-solid fa-circle-check text-green-600 mr-1"></i>
						<Marked
							text={m.forkMultiLastApproved({
								version: lastApproved.version,
								name: lastApproved.reviewedBy ?? '',
								date: lastApproved.reviewedAt ?? ''
							})}
						/>
					</div>
				{/if}
			</div>
		</div>
	</header>

	<!-- Tabs -->
	<nav class="flex gap-1 border-b">
		{#each [{ id: 'current', label: m.forkMultiTabCurrent(), icon: 'fa-folder-open' }, { id: 'history', label: m.forkMultiTabHistory(), icon: 'fa-clock-rotate-left' }, { id: 'compare', label: m.compareDiff(), icon: 'fa-code-compare' }, { id: 'new', label: m.newRevision(), icon: 'fa-plus' }] as t}
			<button
				class="px-3 py-2 text-sm border-b-2 -mb-px {tab === t.id
					? 'border-blue-600 text-blue-700 font-medium'
					: 'border-transparent text-surface-600-400 hover:text-surface-900-100'}"
				onclick={() => (tab = t.id as typeof tab)}
			>
				<i class="fa-solid {t.icon} mr-1"></i>{t.label}
			</button>
		{/each}
	</nav>

	<!-- CURRENT TAB -->
	{#if tab === 'current'}
		<section class="space-y-3">
			<div class="flex items-center justify-between">
				<div>
					<h2 class="text-lg font-semibold flex items-center gap-2">
						v{current.version}
						<span class="text-xs px-2 py-0.5 rounded bg-blue-100 text-blue-800"
							>{m.forkMultiCurrent()}</span
						>
						<span
							class="text-xs px-2 py-0.5 rounded border inline-flex items-center gap-1 {statusStyle[
								displayCurrent.status
							]}"
						>
							<i class="fa-solid {statusIcon[displayCurrent.status]}"></i>
							{statusLabel[displayCurrent.status]}
						</span>
					</h2>
					<div class="text-sm text-surface-600-400">
						{m.forkMultiUploadedOn({ date: current.uploadedAt, name: current.uploadedBy })}
					</div>
				</div>
				<div class="flex gap-2">
					<button class="px-3 py-1.5 rounded bg-blue-600 dark:bg-blue-700 text-white text-sm">
						<i class="fa-solid fa-download mr-1"></i>{m.forkMultiDownloadAll()}
					</button>
					<button class="px-3 py-1.5 rounded border text-sm">
						<i class="fa-solid fa-plus mr-1"></i>{m.forkMultiUpload()}
					</button>
					{#if displayCurrent.status === 'in_review'}
						<button
							class="px-3 py-1.5 rounded border text-sm bg-green-50 text-green-800 border-green-300"
						>
							<i class="fa-solid fa-circle-check mr-1"></i>{m.forkMultiApprove()}
						</button>
						<button
							class="px-3 py-1.5 rounded border text-sm bg-red-50 text-red-800 border-red-300"
						>
							<i class="fa-solid fa-circle-xmark mr-1"></i>{m.forkMultiReject()}
						</button>
					{/if}
				</div>
			</div>

			{#if current.observation}
				<div class="text-sm bg-surface-50-950 border-l-4 border-surface-300-700 px-3 py-2 italic">
					{current.observation}
				</div>
			{/if}

			{#if displayCurrent.reviewedAt}
				<div
					class="text-sm border-l-4 px-3 py-2 {displayCurrent.status === 'approved'
						? 'bg-green-50 border-green-400'
						: displayCurrent.status === 'rejected'
							? 'bg-red-50 border-red-400'
							: 'bg-surface-50-950 border-surface-300-700'}"
				>
					<i class="fa-solid {statusIcon[displayCurrent.status]} mr-1"></i>
					<Marked text={reviewed(displayCurrent)} />
					{#if displayCurrent.reviewComment}
						<div class="mt-1 italic">
							{m.forkMultiQuote({ text: displayCurrent.reviewComment })}
						</div>
					{/if}
				</div>
			{/if}

			<div class="border rounded">
				<table class="w-full text-sm">
					<thead class="bg-surface-50-950 text-xs uppercase text-surface-600-400">
						<tr>
							<th class="text-left px-3 py-2">{m.file()}</th>
							<th class="text-right px-3 py-2">{m.size()}</th>
							<th class="text-left px-3 py-2">SHA-256</th>
							<th class="px-3 py-2"></th>
						</tr>
					</thead>
					<tbody>
						{#each current.files as f}
							<tr class="border-t">
								<td class="px-3 py-2">
									<i class="fa-solid fa-file mr-2 text-surface-500"></i>{f.name}
								</td>
								<td class="px-3 py-2 text-right tabular-nums">{fmtSize(f.size)}</td>
								<td class="px-3 py-2 font-mono text-xs text-surface-600-400">{short(f.hash)}</td>
								<td class="px-3 py-2 text-right">
									<button class="text-surface-600-400 hover:text-blue-600 mx-1" title={m.preview()}>
										<i class="fa-solid fa-eye"></i>
									</button>
									<button
										class="text-surface-600-400 hover:text-blue-600 mx-1"
										title={m.download()}
									>
										<i class="fa-solid fa-download"></i>
									</button>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>

			{#if current.link}
				<div class="text-sm">
					<i class="fa-solid fa-link mr-1 text-surface-600-400"></i>
					<a href={current.link} class="text-blue-600 hover:underline">{current.link}</a>
				</div>
			{/if}
		</section>
	{/if}

	<!-- HISTORY TAB -->
	{#if tab === 'history'}
		<section>
			<div class="flex items-center justify-between mb-4">
				<p class="text-sm text-surface-600-400">
					<Marked text={m.forkMultiHistoryHelp()} />
				</p>
				<label class="text-xs flex items-center gap-1">
					<input type="checkbox" bind:checked={showUnchanged} />
					{m.forkMultiShowUnchanged()}
				</label>
			</div>

			<ol class="relative border-l-2 border-surface-200-800 ml-3 space-y-6">
				{#each [...revisions].reverse() as rawRev, idx}
					{@const rev = displayRev(rawRev)}
					{@const prev = revisions.find((r) => r.version === rev.version - 1) ?? null}
					{@const rows = diff(prev, rev)}
					{@const summary = diffSummary(rows)}
					{@const isCurrent = rev.version === current.version}
					<li class="ml-6 relative">
						<span
							class="absolute -left-[34px] top-3 w-4 h-4 rounded-full border-2 {isCurrent
								? 'bg-blue-600 border-blue-600'
								: rev.status === 'approved'
									? 'bg-green-500 border-green-500'
									: rev.status === 'rejected'
										? 'bg-red-500 border-red-500'
										: 'bg-surface-50-950 border-surface-400'}"
						></span>

						<article class="border rounded-lg bg-surface-50-950">
							<header
								class="flex items-center justify-between px-4 py-2 border-b bg-surface-50-950 compact:flex-col compact:items-start compact:gap-2"
							>
								<div class="flex items-center gap-3 flex-wrap">
									<h3 class="font-semibold">
										v{rev.version}
									</h3>
									<span
										class="text-xs px-2 py-0.5 rounded border inline-flex items-center gap-1 {statusStyle[
											rev.status
										]}"
									>
										<i class="fa-solid {statusIcon[rev.status]}"></i>
										{statusLabel[rev.status]}
									</span>
									{#if isCurrent}
										<span class="text-xs px-2 py-0.5 rounded bg-blue-100 text-blue-800"
											>{m.forkMultiCurrent()}</span
										>
									{/if}
									{#if rev.version === 1}
										<span
											class="text-xs px-2 py-0.5 rounded bg-surface-100-900 text-surface-700-300"
											>{m.forkMultiInitial()}</span
										>
									{/if}
									<span class="text-sm text-surface-600-400">
										{m.forkMultiUploadedLine({ date: rev.uploadedAt, name: rev.uploadedBy })}
									</span>
								</div>
								<div class="flex gap-3 text-xs tabular-nums">
									{#if summary.added > 0}
										<span class="text-green-700">+{summary.added}</span>
									{/if}
									{#if summary.replaced > 0}
										<span class="text-amber-700">~{summary.replaced}</span>
									{/if}
									{#if summary.removed > 0}
										<span class="text-red-700">−{summary.removed}</span>
									{/if}
									<span class="text-surface-500">·</span>
									<span class="text-surface-600-400">
										{m.forkMultiFiles({
											count: rev.files.length,
											size: fmtSize(totalSize(rev.files))
										})}
									</span>
								</div>
							</header>

							{#if rev.observation}
								<div class="px-4 py-2 text-sm italic text-surface-700-300 border-b">
									<i class="fa-solid fa-quote-left text-surface-400 mr-1"></i>
									{rev.observation}
								</div>
							{/if}

							{#if rev.reviewedAt}
								<div
									class="px-4 py-2 text-sm border-b {rev.status === 'approved'
										? 'bg-green-50 text-green-900'
										: rev.status === 'rejected'
											? 'bg-red-50 text-red-900'
											: 'bg-surface-50-950 text-surface-700-300'}"
								>
									<i class="fa-solid {statusIcon[rev.status]} mr-1"></i>
									<Marked text={reviewed(rev)} />
									{#if rev.reviewComment}
										<span class="italic"> — {m.forkMultiQuote({ text: rev.reviewComment })}</span>
									{/if}
								</div>
							{/if}

							<ul class="divide-y text-sm">
								{#each rows as r}
									{#if showUnchanged || r.state !== 'unchanged'}
										<li
											class="px-4 py-1.5 flex items-center gap-3 compact:flex-wrap compact:gap-y-1"
										>
											<span
												class="font-mono text-xs px-1.5 py-0.5 rounded border w-20 compact:w-auto inline-flex items-center gap-1 {stateColor[
													r.state
												]}"
											>
												<span class="font-bold">{stateGlyph[r.state]}</span>
												{stateLabel[r.state]}
											</span>
											<span class="flex-1 truncate compact:order-first compact:basis-full">
												<i class="fa-solid fa-file mr-1 text-surface-500"></i>{r.name}
											</span>
											<span
												class="text-xs text-surface-600-400 tabular-nums w-32 text-right compact:w-auto"
											>
												{#if r.state === 'replaced'}
													{fmtSize(r.from!.size)} → {fmtSize(r.to!.size)}
												{:else if r.state === 'removed'}
													{fmtSize(r.from!.size)}
												{:else}
													{fmtSize(r.to!.size)}
												{/if}
											</span>
											<span
												class="text-xs font-mono text-surface-500 w-28 text-right compact:w-auto"
											>
												{#if r.state === 'replaced'}
													{short(r.from!.hash)}→{short(r.to!.hash).slice(-4)}
												{:else if r.state === 'removed'}
													{short(r.from!.hash)}
												{:else}
													{short(r.to!.hash)}
												{/if}
											</span>
										</li>
									{/if}
								{/each}
							</ul>

							<footer
								class="px-4 py-2 border-t bg-surface-50-950 flex items-center justify-between text-xs compact:flex-col compact:items-start compact:gap-2"
							>
								<span class="font-mono text-surface-600-400">
									{m.forkMultiManifest({ hash: manifestHash(rev.files) })}
								</span>
								<div class="flex gap-2 compact:flex-wrap">
									<button
										class="px-2 py-1 rounded border bg-surface-50-950 hover:bg-surface-100-900"
										onclick={() => {
											tab = 'compare';
											baseVersion = prev ? prev.version : rev.version;
											targetVersion = rev.version;
										}}
									>
										<i class="fa-solid fa-code-compare mr-1"></i>{m.forkMultiCompareTo()}
									</button>
									<button
										class="px-2 py-1 rounded border bg-surface-50-950 hover:bg-surface-100-900"
									>
										<i class="fa-solid fa-download mr-1"></i>{m.forkMultiDownloadZip()}
									</button>
									{#if !isCurrent}
										<button
											class="px-2 py-1 rounded border bg-surface-50-950 hover:bg-surface-100-900"
											title={m.forkMultiRestoreHelp()}
										>
											<i class="fa-solid fa-rotate-left mr-1"></i>{m.forkMultiRestore()}
										</button>
									{/if}
								</div>
							</footer>
						</article>
					</li>
				{/each}
			</ol>
		</section>
	{/if}

	<!-- COMPARE TAB -->
	{#if tab === 'compare'}
		<section class="space-y-4">
			<div class="flex items-end gap-3">
				<label class="text-sm">
					<span class="block text-xs text-surface-600-400 mb-1">{m.forkMultiBase()}</span>
					<select
						bind:value={baseVersion}
						class="border rounded px-2 py-1.5 text-sm bg-surface-50-950"
					>
						{#each revisions as r}
							<option value={r.version}
								>v{r.version} — {r.uploadedAt} ({statusLabel[r.status]})</option
							>
						{/each}
					</select>
				</label>
				<i class="fa-solid fa-arrow-right text-surface-500 mb-2"></i>
				<label class="text-sm">
					<span class="block text-xs text-surface-600-400 mb-1">{m.target()}</span>
					<select
						bind:value={targetVersion}
						class="border rounded px-2 py-1.5 text-sm bg-surface-50-950"
					>
						{#each revisions as r}
							<option value={r.version}
								>v{r.version} — {r.uploadedAt} ({statusLabel[r.status]})</option
							>
						{/each}
					</select>
				</label>
				<div class="ml-auto text-sm text-surface-600-400 flex gap-4">
					<span class="text-green-700">{m.forkMultiAdded({ count: compareSummary.added })}</span>
					<span class="text-amber-700"
						>{m.forkMultiReplaced({ count: compareSummary.replaced })}</span
					>
					<span class="text-red-700">{m.forkMultiRemoved({ count: compareSummary.removed })}</span>
					<span class="text-surface-600-400"
						>{m.forkMultiUnchanged({ count: compareSummary.unchanged })}</span
					>
				</div>
			</div>

			<div class="border rounded">
				<table class="w-full text-sm">
					<thead class="bg-surface-50-950 text-xs uppercase text-surface-600-400">
						<tr>
							<th class="text-left px-3 py-2 w-28">{m.state()}</th>
							<th class="text-left px-3 py-2">{m.file()}</th>
							<th class="text-right px-3 py-2">{m.forkMultiSizes()}</th>
							<th class="text-right px-3 py-2">{m.forkMultiHashes()}</th>
						</tr>
					</thead>
					<tbody>
						{#each compareDiff as r}
							<tr class="border-t">
								<td class="px-3 py-2">
									<span
										class="font-mono text-xs px-1.5 py-0.5 rounded border inline-flex items-center gap-1 {stateColor[
											r.state
										]}"
									>
										<span class="font-bold">{stateGlyph[r.state]}</span>
										{stateLabel[r.state]}
									</span>
								</td>
								<td class="px-3 py-2">
									<i class="fa-solid fa-file mr-2 text-surface-500"></i>{r.name}
								</td>
								<td class="px-3 py-2 text-right tabular-nums text-surface-600-400">
									{r.from ? fmtSize(r.from.size) : '—'} → {r.to ? fmtSize(r.to.size) : '—'}
								</td>
								<td class="px-3 py-2 text-right font-mono text-xs text-surface-600-400">
									{r.from ? short(r.from.hash) : '—'} → {r.to ? short(r.to.hash) : '—'}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>

			<div class="text-xs text-surface-600-400">
				<Marked text={m.forkMultiCompareHelp()} />
			</div>
		</section>
	{/if}

	<!-- NEW REVISION TAB -->
	{#if tab === 'new'}
		<section class="space-y-4">
			<div class="text-sm text-surface-700-300">
				<Marked
					text={m.forkMultiBecomes({ next: current.version + 1, version: current.version })}
				/>
			</div>

			<!-- Inherit / replace / remove list -->
			<div class="border rounded">
				<div
					class="px-3 py-2 bg-surface-50-950 border-b text-xs uppercase tracking-wide text-surface-600-400"
				>
					{m.forkMultiCarry({ version: current.version })}
				</div>
				<ul class="divide-y text-sm">
					{#each draftEntries as e, idx}
						<li class="px-3 py-2 flex items-center gap-3">
							<span
								class="font-mono text-xs px-1.5 py-0.5 rounded border w-24 inline-flex items-center justify-center gap-1 {e.action ===
								'keep'
									? 'text-surface-600-400 bg-surface-50-950 border-surface-200-800'
									: e.action === 'replace'
										? 'text-amber-700 bg-amber-50 border-amber-200'
										: 'text-red-700 bg-red-50 border-red-200'}"
							>
								{e.action === 'keep'
									? m.forkMultiActionKeep()
									: e.action === 'replace'
										? m.forkMultiActionReplace()
										: m.forkMultiActionRemove()}
							</span>

							<span class="flex-1 truncate">
								<i class="fa-solid fa-file mr-1 text-surface-500"></i>{e.name}
							</span>

							<span class="text-xs text-surface-600-400 tabular-nums w-32 text-right">
								{#if e.action === 'replace'}
									{fmtSize(e.baseSize)} → {fmtSize(e.newSize!)}
								{:else}
									{fmtSize(e.baseSize)}
								{/if}
							</span>

							<span class="text-xs font-mono text-surface-500 w-28 text-right">
								{#if e.action === 'replace'}
									{short(e.baseHash)}→{short(e.newHash!).slice(-4)}
								{:else}
									{short(e.baseHash)}
								{/if}
							</span>

							<div class="flex gap-1">
								<button
									class="px-2 py-0.5 text-xs rounded border {e.action === 'keep'
										? 'bg-surface-100-900 border-surface-400'
										: 'bg-surface-50-950 hover:bg-surface-50-950'}"
									onclick={() => setAction(idx, 'keep')}
									title={m.forkMultiKeepHelp()}>{m.forkMultiKeep()}</button
								>
								<button
									class="px-2 py-0.5 text-xs rounded border {e.action === 'replace'
										? 'bg-amber-100 border-amber-400'
										: 'bg-surface-50-950 hover:bg-surface-50-950'}"
									onclick={() => setAction(idx, 'replace')}
									title={m.forkMultiReplaceHelp()}>{m.forkMultiReplace()}</button
								>
								<button
									class="px-2 py-0.5 text-xs rounded border {e.action === 'remove'
										? 'bg-red-100 border-red-400'
										: 'bg-surface-50-950 hover:bg-surface-50-950'}"
									onclick={() => setAction(idx, 'remove')}
									title={m.forkMultiRemoveHelp()}>{m.remove()}</button
								>
							</div>
						</li>
					{/each}
				</ul>
			</div>

			<!-- Drop zone for genuinely new files -->
			<div
				class="border-2 border-dashed rounded p-4 bg-surface-50-950"
				ondragover={(e) => e.preventDefault()}
				ondrop={onDrop}
				role="button"
				tabindex="0"
			>
				<div
					class="text-xs uppercase tracking-wide text-surface-600-400 mb-2 flex items-center justify-between"
				>
					<span>{m.forkMultiAddFiles()}</span>
					<span class="text-surface-500 normal-case">
						{m.forkMultiHashHere()}
					</span>
				</div>
				{#if draftAdditions.length > 0}
					<ul class="text-sm divide-y mb-2">
						{#each draftAdditions as a, idx}
							<li class="py-1 flex items-center gap-2">
								<span
									class="font-mono text-xs px-1.5 py-0.5 rounded border text-green-700 bg-green-50 border-green-200"
									>{m.forkMultiStateNew()}</span
								>
								<i class="fa-solid fa-file text-surface-500"></i>
								<span class="flex-1 truncate">{a.name}</span>
								<span class="text-xs text-surface-600-400 tabular-nums">{fmtSize(a.size)}</span>
								<span class="text-xs font-mono text-surface-500">{short(a.hash)}</span>
								<button
									class="text-surface-500 hover:text-red-600"
									onclick={() => (draftAdditions = draftAdditions.filter((_, i) => i !== idx))}
									title={m.forkMultiTakeOut()}
								>
									<i class="fa-solid fa-xmark"></i>
								</button>
							</li>
						{/each}
					</ul>
				{/if}

				{#if hashing.length > 0}
					<ul class="text-xs space-y-0.5 mb-2 border-t pt-2">
						{#each hashing as h}
							<li class="flex items-center gap-2 text-surface-600-400">
								{#if h.progress === 'hashing'}
									<i class="fa-solid fa-spinner fa-spin text-blue-500"></i>
									<span>{h.name}</span>
									<span class="text-surface-500">{m.forkMultiHashing()}</span>
								{:else if h.progress === 'duplicate'}
									<i class="fa-solid fa-equals text-surface-600-400"></i>
									<span>{h.name}</span>
									<span class="text-surface-600-400 italic">
										{m.forkMultiIdentical()}
									</span>
								{:else if h.progress === 'replaced'}
									<i class="fa-solid fa-arrows-rotate text-amber-600"></i>
									<span>{h.name}</span>
									<span class="text-amber-700 italic">
										{m.forkMultiPromoted()}
									</span>
								{:else}
									<i class="fa-solid fa-check text-green-600"></i>
									<span>{h.name}</span>
									<span class="text-green-700 italic">{m.forkMultiReady()}</span>
								{/if}
							</li>
						{/each}
					</ul>
				{/if}

				<button
					type="button"
					class="w-full text-center text-sm text-surface-600-400 py-3 hover:bg-surface-100-900 rounded"
					onclick={() => fileInput?.click()}
				>
					<i class="fa-solid fa-cloud-arrow-up text-2xl mb-1 block"></i>
					{m.forkMultiBrowse()}
					<div class="text-xs mt-1 text-surface-500">
						{m.forkMultiBrowseHelp()}
					</div>
				</button>
				<input
					bind:this={fileInput}
					type="file"
					multiple
					class="hidden"
					onchange={(e) => {
						const f = (e.currentTarget as HTMLInputElement).files;
						if (f) handleFiles(f);
					}}
				/>
			</div>

			<!-- Observation -->
			<label class="block text-sm">
				<span class="text-xs uppercase tracking-wide text-surface-600-400">{m.observation()}</span>
				<textarea
					bind:value={draftObservation}
					rows="2"
					class="mt-1 w-full border rounded px-2 py-1.5 text-sm"
				></textarea>
			</label>

			<!-- Preview -->
			<div class="border rounded-lg bg-blue-50 border-blue-200 p-4 space-y-2">
				<div class="text-sm font-semibold text-blue-900">
					<i class="fa-solid fa-eye mr-1"></i>{m.forkMultiPreview({ version: current.version + 1 })}
				</div>
				<div class="flex gap-4 text-xs">
					<span class="text-gray-700">
						<Marked
							text={m.forkMultiPreviewFiles({
								count: draftPreview.finalFiles.length,
								size: fmtSize(draftPreview.totalSize)
							})}
						/>
					</span>
					<span class="text-gray-500 font-mono"
						>{m.forkMultiManifest({ hash: draftPreview.manifest })}</span
					>
				</div>
				<div class="flex gap-3 text-xs">
					<span class="text-gray-600">
						{m.forkMultiPreviewKept({ count: draftPreview.counts.inherited })}
					</span>
					{#if draftPreview.counts.replaced > 0}
						<span class="text-amber-700">
							{m.forkMultiPreviewReplaced({ count: draftPreview.counts.replaced })}
						</span>
					{/if}
					{#if draftPreview.counts.removed > 0}
						<span class="text-red-700">
							{m.forkMultiPreviewRemoved({ count: draftPreview.counts.removed })}
						</span>
					{/if}
					{#if draftPreview.counts.added > 0}
						<span class="text-green-700">
							{m.forkMultiPreviewNew({ count: draftPreview.counts.added })}
						</span>
					{/if}
				</div>
				<ul class="text-xs space-y-0.5 mt-2">
					{#each draftPreview.finalFiles as f}
						<li class="flex items-center gap-2">
							<i class="fa-solid fa-file text-gray-400"></i>
							<span class="flex-1 truncate">{f.name}</span>
							<span class="text-gray-500 tabular-nums">{fmtSize(f.size)}</span>
							<span class="font-mono text-gray-400">{short(f.hash)}</span>
						</li>
					{/each}
				</ul>
				<div class="text-xs text-gray-500 italic mt-2 space-y-1">
					<div>
						<Marked text={m.forkMultiDedup()} />
					</div>
					<ol class="list-decimal ml-5">
						<li>
							<Marked text={m.forkMultiDedupClient()} />
						</li>
						<li>
							<Marked text={m.forkMultiDedupServer()} />
						</li>
					</ol>
					<div>
						<Marked text={m.forkMultiDedupResult()} />
					</div>
				</div>
			</div>

			<div class="flex justify-end gap-2">
				<button class="px-3 py-1.5 rounded border text-sm">{m.cancel()}</button>
				<button class="px-3 py-1.5 rounded bg-blue-600 dark:bg-blue-700 text-white text-sm">
					<i class="fa-solid fa-check mr-1"></i>
					{(instanceRequiresReview ? m.forkMultiCreateReview : m.forkMultiCreateApproved)({
						version: current.version + 1
					})}
				</button>
			</div>

			<div class="text-xs text-gray-500 italic">
				{#if instanceRequiresReview}
					<Marked text={m.forkMultiNeedsReview()} />
				{:else}
					<Marked text={m.forkMultiAutoApproved()} />
				{/if}
			</div>
		</section>
	{/if}

	<!-- Open UX questions -->
	<aside class="border rounded-lg bg-blue-50 border-blue-200 p-4 text-sm space-y-2">
		<div class="font-semibold text-blue-900">
			<i class="fa-solid fa-circle-question mr-1"></i>{m.forkMultiQuestions()}
		</div>
		<div class="text-xs font-semibold text-blue-900 mt-3 mb-1">{m.forkMultiDecided()}</div>
		<ul class="list-disc ml-5 space-y-1 text-blue-900 text-xs opacity-80">
			<li>
				<Marked text={m.forkMultiDecidedLifecycle()} />
			</li>
			<li>
				<Marked text={m.forkMultiDecidedUpload()} />
			</li>
			<li>
				<Marked text={m.forkMultiDecidedDedup()} />
			</li>
			<li>
				<Marked text={m.forkMultiDecidedApproval()} />
			</li>
			<li>
				<Marked text={m.forkMultiDecidedSimple()} />
			</li>
		</ul>

		<div class="text-sm font-semibold text-blue-900 mt-3 mb-1">{m.forkMultiOpen()}</div>
		<ul class="list-disc ml-5 space-y-1 text-blue-900">
			<li>
				<Marked text={m.forkMultiOpenTimeline()} />
			</li>
			<li>
				{m.forkMultiOpenRename()}
			</li>
			<li>{m.forkMultiOpenRestore()}</li>
			<li>
				{m.forkMultiOpenManifest()}
			</li>
			<li>
				{m.forkMultiOpenApprover()}
			</li>
		</ul>
	</aside>
</div>

# Patches

This fork keeps upstream's files as they are. Where that is not possible, the change is a numbered
patch in this list. Everything else stands in files of our own, so that a new upstream release can
be merged by one person.

## Rules

- A file with more than 10 upstream commits in the last 90 days is not patched.
- A file with 3 to 10 is patched only with an open pull request to upstream. A hook needs none. It
  only adds lines: the import of a file of our own, and at most two calls to it.
- A file with up to 2 may be patched.
- There are at most ten patches. Each one has a reason, an upstream link and an end.
- The number of edited upstream files only falls, except through a new number in this list.
- Nothing under `enterprise/` is changed. It has another licence.
- Own texts stand at the top of `en.json` and `fr.json`, never at the end. Upstream adds its texts
  there. This is why these two busy files are an exception.

`python -m unittest discover -s deploy/guard/tests` compares this list with git. It fails when an
edited upstream file is missing here, and when a file in the list is the same as upstream again.

The number before a file is its count of upstream commits from 21 September 2026 to v4.5.0.
63 upstream files are edited today.

## 1. Phone layout

- State: made in commit 3c14f81d9, 58 files. It breaks the first two rules and has to shrink.
- Reason: the pages can be used on a phone, and the app can be put on its home screen.
- Upstream link: none yet.
- Ends when: upstream has a phone layout, or the pages of our own replace the last of these files.
- To do, in this order:
  1. `ModelTable.svelte`, `DetailView.svelte` and the audit page are too busy for any patch. These
     changes go upstream or into files of our own.
  2. The two texts at the end of `en.json` and `fr.json` move to the top.
  3. The files with 3 to 10 commits get one pull request, or go back to upstream's text.
  4. When the frame of our own is in use, these go back to upstream's text: `(app)/+layout.svelte`,
     `SideBar.svelte`, `SideBarFooter.svelte`, `SideBarToggle.svelte`, `Breadcrumbs.svelte` and
     `RiskMatrix.svelte`.

```text
134  frontend/messages/fr.json
132  frontend/messages/en.json
 26  frontend/src/lib/components/ModelTable/ModelTable.svelte
 13  frontend/src/lib/components/DetailView/DetailView.svelte
 13  frontend/src/routes/(app)/(third-party)/compliance-assessments/[id=uuid]/+page.svelte
 10  frontend/src/lib/components/Forms/ModelForm.svelte
  9  frontend/src/routes/(app)/(third-party)/compliance-assessments/[id=uuid]/table-mode/+page.svelte
  6  frontend/src/lib/components/Forms/ModelForm/EbiosRmForm.svelte
  6  frontend/src/lib/components/Forms/ModelForm/MetricInstanceForm.svelte
  6  frontend/src/lib/components/ModelTable/BatchActionBar.svelte
  6  frontend/src/routes/(app)/(third-party)/compliance-assessments/[id=uuid]/TreeViewItemContent.svelte
  6  frontend/src/routes/(app)/(third-party)/requirement-assessments/[id=uuid]/+page.svelte
  6  frontend/src/routes/(app)/+layout.svelte
  5  frontend/src/lib/components/Forms/ModelForm/AppliedControlPolicyForm.svelte
  4  frontend/src/app.css
  4  frontend/src/routes/(app)/(internal)/analytics/SummaryBriefing.svelte
  4  frontend/src/routes/(app)/(internal)/experimental/domain-tree/+page.svelte
  4  frontend/src/routes/(app)/(internal)/settings/+page.svelte
  3  frontend/src/lib/components/Forms/ModelForm/MetricDefinitionForm.svelte
  3  frontend/src/lib/components/Forms/ModelForm/QuantitativeRiskStudyForm.svelte
  3  frontend/src/lib/components/SideBar/SideBar.svelte
  3  frontend/src/routes/(app)/(internal)/analytics/+page.svelte
  3  frontend/src/routes/(app)/(internal)/applied-controls/flash-mode/+page.svelte
  3  frontend/src/routes/(app)/(internal)/vulnerabilities/treemap/+page.svelte
  3  frontend/src/routes/(app)/(third-party)/my-profile/+page.svelte
  2  frontend/src/lib/components/Chart/TimeSeriesChart.svelte
  2  frontend/src/lib/components/ChatWidget/ChatWidget.svelte
  2  frontend/src/lib/components/Forms/MarkdownField.svelte
  2  frontend/src/lib/components/Forms/ModelForm/DashboardWidgetForm.svelte
  2  frontend/src/lib/components/TableRowActions/TableRowActions.svelte
  2  frontend/src/routes/(app)/(internal)/experimental/asset-map/+page.svelte
  1  frontend/src/lib/components/Breadcrumbs/Breadcrumbs.svelte
  1  frontend/src/lib/components/Calendar/Calendar.svelte
  1  frontend/src/lib/components/Calendar/Day.svelte
  1  frontend/src/lib/components/Chart/LognormalDistribution.svelte
  1  frontend/src/lib/components/Chart/LossExceedanceCurve.svelte
  1  frontend/src/lib/components/DataViz/ActivityTracker.svelte
  1  frontend/src/lib/components/Forms/ModelForm/DashboardBuiltinWidgetForm.svelte
  1  frontend/src/lib/components/ModelTable/ColumnSelector.svelte
  1  frontend/src/lib/components/ModelTable/Pagination.svelte
  1  frontend/src/lib/components/ModelTable/RowsPerPage.svelte
  1  frontend/src/lib/components/ModelTable/Search.svelte
  1  frontend/src/lib/components/RiskMatrix/RiskMatrix.svelte
  1  frontend/src/lib/components/SideBar/SideBarFooter.svelte
  1  frontend/src/lib/utils/echartsTheme.ts
  1  frontend/src/routes/(app)/(internal)/analytics/composer/+page.svelte
  1  frontend/src/routes/(app)/(internal)/applied-controls/kanban-mode/+page.svelte
  1  frontend/src/routes/(app)/(internal)/assets/graph/+page.svelte
  1  frontend/src/routes/(app)/(internal)/assets/tree/+page.svelte
  1  frontend/src/routes/(app)/(internal)/entities/graph/+page.svelte
  1  frontend/src/routes/(app)/(internal)/experimental/circle-packing/+page.svelte
  1  frontend/src/routes/(app)/(internal)/experimental/ecosystem/+page.svelte
  1  frontend/src/routes/(app)/(internal)/requirement-mapping-sets/graph/+page.svelte
  0  frontend/src/app.html
  0  frontend/src/lib/components/Forms/TreeSelect/TreeSelectNode.svelte
  0  frontend/src/lib/components/SideBar/SideBarToggle.svelte
  0  frontend/src/lib/components/TreeView/TreeView.svelte
  0  frontend/src/routes/(app)/(internal)/experimental/graph/+page.svelte
```

## 2. MFA pages

- State: made, 4 files. The texts at the top of `en.json` and `fr.json` that start with
  `forkMfa` belong to it.
- Reason: everybody sets up a second factor, administrators too. The page says why it asks for the
  password again, and it shows the recovery codes.
  On a phone the boxes for the code were wider than the screen. One line in `OTPInput.svelte`
  keeps them inside.
- Upstream link: none yet.
- Ends when: upstream asks every person for a second factor and shows the recovery codes at once.

```text
  2  frontend/src/routes/(app)/+layout.server.ts
  2  frontend/src/routes/(app)/setup-mfa/+page.server.ts
  2  frontend/src/routes/(app)/setup-mfa/+page.svelte
  2  frontend/src/lib/components/Forms/OTP/OTPInput.svelte
```

## 3. Hooks

- State: one file of this patch is made: `project.inlang/settings.json` names exact versions of the
  two text plugins. A named exception, because it changes two lines instead of adding some. The
  hooks for text size, start page and own words are planned.
- Reason: the build loads these plugins from a public server. With `@4` and `@2` it would run
  whatever is the newest there.
- Upstream link: none yet.
- Ends when: upstream names exact versions or keeps the plugins in its own folder.

```text
  1  frontend/project.inlang/settings.json
```

## Planned

These have a place in the ten and no number yet. A patch gets its number when it is made.

- Dialogs: delete safely, keyboard and focus work.
- Sign-out: only when the session has ended. One busy file, `hooks.server.ts`, is a named exception.
- Save: only what was changed. Hooks.
- Quick add: the short form opens in place of the long one.
- Messages: errors stay until they are closed.
- Flash mode and document editor: one hook each.

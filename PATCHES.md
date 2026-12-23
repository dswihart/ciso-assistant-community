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
173 upstream files are edited today.

## 1. Phone layout

- State: made in commits 3c14f81d9, 6c4861304 and c3ba686bf, 141 files. It breaks the first two rules
  and has to shrink.
- Reason: the pages can be used on a phone, and the app can be put on its home screen. With a header
  that has no menu button, as in the Enterprise Edition, the sidebar shows the button itself.
- Upstream link: none yet.
- Ends when: upstream has a phone layout, or the pages of our own replace the last of these files.
- To do, in this order:
  1. `ModelTable.svelte`, `DetailView.svelte` and the audit page are too busy for any patch. These
     changes go upstream or into files of our own.
  2. The six texts at the end of `en.json` and `fr.json` move to the top.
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
  9  frontend/src/routes/(app)/(internal)/workflows/[id=uuid]/Inspector.svelte
  9  frontend/src/routes/(app)/(third-party)/compliance-assessments/[id=uuid]/table-mode/+page.svelte
  8  frontend/src/routes/(app)/(internal)/experimental/+page.svelte
  6  frontend/src/lib/components/Chart/DashboardWidgetChart.svelte
  6  frontend/src/lib/components/Forms/ModelForm/EbiosRmForm.svelte
  6  frontend/src/lib/components/Forms/ModelForm/MetricInstanceForm.svelte
  6  frontend/src/lib/components/ModelTable/BatchActionBar.svelte
  6  frontend/src/routes/(app)/(internal)/risk-assessments/[id=uuid]/action-plan/+page.svelte
  6  frontend/src/routes/(app)/(third-party)/compliance-assessments/[id=uuid]/TreeViewItemContent.svelte
  6  frontend/src/routes/(app)/(third-party)/requirement-assessments/[id=uuid]/+page.svelte
  5  frontend/src/lib/components/Forms/ModelForm/AppliedControlPolicyForm.svelte
  5  frontend/src/routes/(app)/(internal)/compliance-assessments/[id=uuid]/action-plan/+page.svelte
  5  frontend/src/routes/(app)/(internal)/compliance-assessments/[id=uuid]/advanced-analytics/+page.svelte
  5  frontend/src/routes/(app)/(internal)/ebios-rm/[id=uuid]/report/+page.svelte
  5  frontend/src/routes/(app)/(internal)/findings-assessments/[id=uuid]/action-plan/+page.svelte
  5  frontend/src/routes/(app)/(internal)/risk-scenarios/[id=uuid]/edit/+page.svelte
  5  frontend/src/routes/(app)/(internal)/workflows/[id=uuid]/WorkflowCanvas.svelte
  6  frontend/src/routes/(app)/+layout.svelte
  4  frontend/src/app.css
  4  frontend/src/lib/components/DocumentEditor/DocumentEditor.svelte
  4  frontend/src/routes/(app)/(internal)/analytics/SummaryBriefing.svelte
  4  frontend/src/routes/(app)/(internal)/ebios-rm/[id=uuid]/+page.svelte
  4  frontend/src/routes/(app)/(internal)/ebios-rm/[id=uuid]/workshop-1/ebios-rm-study/+page.svelte
  4  frontend/src/routes/(app)/(internal)/experimental/domain-tree/+page.svelte
  4  frontend/src/routes/(app)/(internal)/quantitative-risk-studies/[id=uuid]/action-plan/+page.svelte
  4  frontend/src/routes/(app)/(internal)/settings/+page.svelte
  3  frontend/src/lib/components/Chart/GDPRSankeyChart.svelte
  3  frontend/src/lib/components/DataViz/ForceCirclePacking.svelte
  3  frontend/src/lib/components/Forms/ModelForm/MetricDefinitionForm.svelte
  3  frontend/src/lib/components/Forms/ModelForm/QuantitativeRiskStudyForm.svelte
  3  frontend/src/lib/components/SideBar/SideBar.svelte
  3  frontend/src/routes/(app)/(internal)/analytics/+page.svelte
  3  frontend/src/routes/(app)/(internal)/applied-controls/flash-mode/+page.svelte
  3  frontend/src/routes/(app)/(internal)/asset-assessments/[id=uuid]/action-plan/+page.svelte
  3  frontend/src/routes/(app)/(internal)/business-impact-analysis/[id=uuid]/action-plan/+page.svelte
  3  frontend/src/routes/(app)/(internal)/dashboards/[id=uuid]/+page.svelte
  3  frontend/src/routes/(app)/(internal)/experimental/asset-board/+page.svelte
  3  frontend/src/routes/(app)/(internal)/operational-scenarios/[id=uuid]/+page.svelte
  3  frontend/src/routes/(app)/(internal)/responsibility-matrices/[id=uuid]/+page.svelte
  3  frontend/src/routes/(app)/(internal)/task-nodes/[id=uuid]/+page.svelte
  3  frontend/src/routes/(app)/(internal)/vulnerabilities/treemap/+page.svelte
  3  frontend/src/routes/(app)/(third-party)/my-profile/+page.svelte
  2  frontend/src/lib/components/Assets/AssetDependencyGraph.svelte
  2  frontend/src/lib/components/Assets/DependencyFlow.svelte
  2  frontend/src/lib/components/BIA/TimelineTable.svelte
  2  frontend/src/lib/components/Chart/ALETimelineRaceChart.svelte
  2  frontend/src/lib/components/Chart/PostureHeatmapChart.svelte
  2  frontend/src/lib/components/Chart/TimeSeriesChart.svelte
  2  frontend/src/lib/components/Chart/TreeChart.svelte
  2  frontend/src/lib/components/ChatWidget/ChatWidget.svelte
  2  frontend/src/lib/components/Forms/MarkdownField.svelte
  2  frontend/src/lib/components/Forms/ModelForm/DashboardWidgetForm.svelte
  2  frontend/src/lib/components/RiskMatrix/RiskTrajectoryMatrix.svelte
  2  frontend/src/lib/components/TableRowActions/TableRowActions.svelte
  2  frontend/src/lib/components/TaskOccurrences/OccurrenceHistory.svelte
  2  frontend/src/routes/(app)/(internal)/analytics/gdpr/+page.svelte
  2  frontend/src/routes/(app)/(internal)/applied-controls/analytics/+page.svelte
  2  frontend/src/routes/(app)/(internal)/compliance-assessments/[id=uuid]/action-plan/analytics/+page.svelte
  2  frontend/src/routes/(app)/(internal)/dashboards/[id=uuid]/layout/+page.svelte
  2  frontend/src/routes/(app)/(internal)/dora-incident-reports/DoraReportForm.svelte
  2  frontend/src/routes/(app)/(internal)/ebios-rm/[id=uuid]/Tile.svelte
  2  frontend/src/routes/(app)/(internal)/experimental/asset-map/+page.svelte
  2  frontend/src/routes/(app)/(internal)/findings-assessments/[id=uuid]/+page.svelte
  2  frontend/src/routes/(app)/(internal)/frameworks/[id=uuid]/+page.svelte
  2  frontend/src/routes/(app)/(internal)/my-assignments/+page.svelte
  2  frontend/src/routes/(app)/(internal)/operating-modes/[id=uuid]/graph/EditorSidebar.svelte
  2  frontend/src/routes/(app)/(internal)/operating-modes/[id=uuid]/graph/OperatingModeGraph.svelte
  2  frontend/src/routes/(app)/(internal)/posture-assessments/[id=uuid]/+page.svelte
  2  frontend/src/routes/(app)/(internal)/presets/+page.svelte
  2  frontend/src/routes/(app)/(internal)/quantitative-risk-studies/[id=uuid]/key-metrics/+page.svelte
  2  frontend/src/routes/(app)/(internal)/requests/+page.svelte
  2  frontend/src/routes/(app)/(internal)/risk-assessments/[id=uuid]/action-plan/analytics/+page.svelte
  2  frontend/src/routes/(app)/(internal)/ro-to/[id=uuid]/+page.svelte
  2  frontend/src/routes/(app)/(internal)/strategic-scenarios/[id=uuid]/+page.svelte
  2  frontend/src/routes/+layout.svelte
  1  frontend/src/lib/components/Assets/ObjectivesComparisonTable.svelte
  1  frontend/src/lib/components/Breadcrumbs/Breadcrumbs.svelte
  1  frontend/src/lib/components/Calendar/Calendar.svelte
  1  frontend/src/lib/components/Calendar/Day.svelte
  1  frontend/src/lib/components/Chart/CalendarHeatmap.svelte
  1  frontend/src/lib/components/Chart/LognormalDistribution.svelte
  1  frontend/src/lib/components/Chart/LossExceedanceCurve.svelte
  1  frontend/src/lib/components/DataViz/ActivityTracker.svelte
  1  frontend/src/lib/components/DataViz/Article.svelte
  1  frontend/src/lib/components/EbiosRM/AttackPathGraph.svelte
  1  frontend/src/lib/components/FocusMode/FocusModeSelector.svelte
  1  frontend/src/lib/components/Forms/ModelForm/DashboardBuiltinWidgetForm.svelte
  1  frontend/src/lib/components/Gantt/GanttChart.svelte
  1  frontend/src/lib/components/ModelTable/ColumnSelector.svelte
  1  frontend/src/lib/components/ModelTable/Pagination.svelte
  1  frontend/src/lib/components/ModelTable/RowsPerPage.svelte
  1  frontend/src/lib/components/ModelTable/Search.svelte
  1  frontend/src/lib/components/OrderedEntryList.svelte
  1  frontend/src/lib/components/RiskMatrix/RiskMatrix.svelte
  1  frontend/src/lib/components/SideBar/SideBarFooter.svelte
  1  frontend/src/lib/utils/echartsTheme.ts
  1  frontend/src/routes/(app)/(internal)/analytics/composer/+page.svelte
  1  frontend/src/routes/(app)/(internal)/analytics/tprm/VendorPosture.svelte
  1  frontend/src/routes/(app)/(internal)/applied-controls/kanban-mode/+page.svelte
  1  frontend/src/routes/(app)/(internal)/assets/graph/+page.svelte
  1  frontend/src/routes/(app)/(internal)/assets/tree/+page.svelte
  1  frontend/src/routes/(app)/(internal)/compliance-assessments/[id=uuid]/evidences-list/+page.svelte
  1  frontend/src/routes/(app)/(internal)/entities/graph/+page.svelte
  1  frontend/src/routes/(app)/(internal)/evidences/review/+page.svelte
  1  frontend/src/routes/(app)/(internal)/experimental/batch-create/+page.svelte
  1  frontend/src/routes/(app)/(internal)/experimental/circle-packing/+page.svelte
  1  frontend/src/routes/(app)/(internal)/experimental/ecosystem/+page.svelte
  1  frontend/src/routes/(app)/(internal)/experimental/evidence-multifile/+page.svelte
  1  frontend/src/routes/(app)/(internal)/object-classifications/[id=uuid]/+page.svelte
  1  frontend/src/routes/(app)/(internal)/posture-assessments/[id=uuid]/runs/new/+page.svelte
  1  frontend/src/routes/(app)/(internal)/posture-assessments/[id=uuid]/tree/+page.svelte
  1  frontend/src/routes/(app)/(internal)/quantitative-risk-studies/[id=uuid]/executive-summary/+page.svelte
  1  frontend/src/routes/(app)/(internal)/requirement-mapping-sets/graph/+page.svelte
  1  frontend/src/routes/(app)/(internal)/risk-assessments/[id=uuid]/convert-to-quantitative/+page.svelte
  1  frontend/src/routes/(app)/(internal)/risk-scenarios/[id=uuid]/edit/RiskLevel.svelte
  1  frontend/src/routes/(app)/(internal)/scoring-assistant/+page.svelte
  1  frontend/src/routes/(app)/(internal)/task-templates/analytics/+page.svelte
  1  frontend/src/routes/(app)/(internal)/threat-models/[id=uuid]/+page.svelte
  1  frontend/src/routes/(app)/(internal)/threat-models/[id=uuid]/graph/+page.svelte
  1  frontend/src/routes/(app)/(internal)/threat-models/[id=uuid]/graph/NodeInspector.svelte
  1  frontend/src/routes/(app)/(internal)/threat-models/[id=uuid]/graph/TechniquePalette.svelte
  1  frontend/src/routes/(app)/(internal)/threat-models/[id=uuid]/graph/ThreatModelGraph.svelte
  1  frontend/src/routes/(app)/(internal)/threat-models/[id=uuid]/select/+page.svelte
  1  frontend/src/routes/(app)/(internal)/users/[id=uuid]/edit/disable-mfa/+page.svelte
  1  frontend/src/routes/(app)/(internal)/users/[id=uuid]/edit/set-password/+page.svelte
  1  frontend/src/routes/(app)/(internal)/workflows/[id=uuid]/Palette.svelte
  1  frontend/src/routes/(app)/(internal)/x-rays/inspect/+page.svelte
  1  frontend/src/routes/(app)/(third-party)/evidence-revisions/[id=uuid]/+page.svelte
  1  frontend/src/routes/(app)/(third-party)/my-profile/change-password/+page.svelte
  1  frontend/src/routes/(app)/(third-party)/my-tasks/+page.svelte
  0  frontend/src/app.html
  0  frontend/src/lib/components/Forms/TreeSelect/TreeSelectNode.svelte
  0  frontend/src/lib/components/SideBar/SideBarToggle.svelte
  0  frontend/src/lib/components/TreeView/TreeView.svelte
  0  frontend/src/routes/(app)/(internal)/experimental/graph/+page.svelte
```

## 2. MFA pages

- State: made, 5 files. The texts at the top of `en.json` and `fr.json` that start with
  `forkMfa`, and `forkCodeNoAnswer`, belong to it.
- Reason: everybody sets up a second factor, administrators too. The page says why it asks for the
  password again, and it shows the recovery codes.
  One line in `OTPInput.svelte` keeps the boxes for the code inside a phone screen. After a wrong
  code the next one is sent by itself, and after a lost connection the sign-in box says so, empties
  the boxes and takes the next code.
- Upstream link: none yet.
- Ends when: upstream has the same set-up page.

```text
  2  frontend/src/lib/components/Forms/OTP/OTPInput.svelte
  2  frontend/src/routes/(app)/+layout.server.ts
  2  frontend/src/routes/(app)/setup-mfa/+page.server.ts
  2  frontend/src/routes/(app)/setup-mfa/+page.svelte
  2  frontend/src/routes/(authentication)/login/mfa/components/MFAAuthenticateModal.svelte
```

## 3. Hooks

- State: four files of this patch are made. `project.inlang/settings.json` names exact versions of the
  two text plugins. A named exception, because it changes two lines instead of adding some.
  `hooks.client.ts` calls `lib/utils/sign-out.ts`, and so does the sign-in page (patch 6).
  The two exports that guard can shut call `lib/fork/screens/shutExport.ts`. The hooks for text size, start page and own words
  are planned.
- Reason: two builds of the same commit use the same plugins. A sign-out, or a session that ends,
  clears the filters and the chosen domain in the browser. A shut export says why it is shut.
- Upstream link: none yet.
- Ends when: upstream does the same.

```text
  1  frontend/project.inlang/settings.json
  1  frontend/src/routes/(app)/(internal)/compliance-assessments/[id=uuid]/export/+server.ts
  1  frontend/src/routes/(app)/(internal)/processings/[id=uuid]/export/xlsx/+server.ts
  1  frontend/src/hooks.client.ts
```

## 4. Right results

- State: made, 4 files here. Four files of patch 1 have a part of it: `CalendarHeatmap.svelte`, the hunk
  around the activity calendar in `analytics/+page.svelte`, and the two `action-plan/+page.svelte` of an
  impact analysis and of an asset in it. Texts: `forkCalendar...`, `forkRiskReductionBasis` and
  `forkPlanLeftOut`.
- Reason: the activity calendar shows only what is planned. Without data it says whether nothing is
  planned or the server gave no answer. The page of a quantitative study says how many scenarios its
  risk reduction is based on. The amount itself comes from `backend/guard/policy/risk_reduction.py`.
  The two action plans list the controls of the impact analysis: `frontend/src/lib/fork/results`.
- Upstream link: none yet.
- Ends when: upstream does the same.

```text
  2  frontend/src/routes/(app)/(internal)/analytics/+page.server.ts
  2  frontend/src/routes/(app)/(internal)/quantitative-risk-studies/[id=uuid]/+page.svelte
  1  frontend/src/routes/(app)/(internal)/asset-assessments/[id=uuid]/action-plan/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/business-impact-analysis/[id=uuid]/action-plan/+page.server.ts
```

## 5. Screens: keyboard, dialogs and text that can be read

- State: made, 12 files here. Smaller hunks for it are in ten files of patch 1: `app.css` (one import),
  `Breadcrumbs.svelte`, `DocumentEditor.svelte`, `AssetDependencyGraph.svelte`,
  `(app)/+layout.svelte`, `DetailView.svelte`, `TableRowActions.svelte`, the table mode page, the
  page of a requirement and the page of an evidence revision. The work itself stands in `frontend/src/lib/fork/screens`. Text: `forkExportShut`.
  It breaks the first two rules: the questionnaire page has 12 upstream commits, and `helpers.ts`,
  `actions.ts`, `Question.svelte`, `ReportView.svelte` and `BatchActionModal.svelte` have 4 to 9.
- Reason: texts and field borders can be read in the light and the dark theme. A delete or submit
  button opens its dialog with Enter or Space only. Dialogs hold the keyboard focus and give it back.
  High contrast shows which answer is chosen. In a short window the header scrolls away, and on a phone
  a questionnaire shows its questions first. A delete that the server refuses says so. Every page
  shows its own title.
- "Create user" in the form of a supplier contact is off until somebody ticks it. An
  account for a second person shuts two exports, so it has to be a decision.
- Colours: `access.css` changes the shades of text, not the backgrounds of levels and states. A new
  colour name from upstream that is missing there keeps upstream's shade.
- Upstream link: none yet. The removed key handlers and the focus of `Modal.svelte` can go upstream.
- Ends when: upstream does the same.

```text
 12  frontend/src/routes/(app)/(third-party)/auditee-assessments/[id=uuid]/+page.svelte
  9  frontend/src/lib/utils/helpers.ts
  8  frontend/src/lib/components/Forms/Question.svelte
  7  frontend/src/lib/utils/actions.ts
  5  frontend/src/routes/(app)/(internal)/frameworks/[id=uuid]/report/ReportView.svelte
  4  frontend/src/lib/components/Modals/BatchActionModal.svelte
  2  frontend/src/lib/components/Forms/ModelForm/RepresentativeForm.svelte
  2  frontend/src/lib/components/SideBar/QuickStart/QuickStartModal.svelte
  1  frontend/src/lib/components/Forms/SegmentedControl.svelte
  1  frontend/src/lib/components/Modals/Modal.svelte
  1  frontend/src/lib/components/RespondentShell/RespondentShell.svelte
  1  frontend/src/lib/components/SideBar/SideBarItem.svelte
```

## 6. No lost work

- State: made, 6 files here. Smaller hunks for it are in `DocumentEditor.svelte` and
  `table-mode/+page.svelte` (patch 1), and in the questionnaire page and `Question.svelte` (patch 5). The work itself stands in
  `frontend/src/lib/fork/work`. Texts: `forkWork...`.
  It breaks the first two rules: the questionnaire page has 12 upstream commits, four files here have 3 to 5,
  and the changes are more than two calls.
- Reason: flash mode, the audit table and the questionnaire show an answer as saved only when the
  server has taken it. The document editor asks before it drops unsaved text, and it can be used on
  after a failed check. Adding evidence in the audit table sends the evidence only. In flash mode the
  result can be chosen with the keyboard.
- Undo: puts the last stored value back without loading the page again, so it works without a connection.
- Local copy: the unsaved text of a document is kept in the browser, for its writer only. Signing out and
  the sign-in page delete all copies. Who is asked about unsaved text and stays keeps them.
- Upstream link: none yet. `RadioGroup.svelte` and the evidence picker can go upstream first.
- Ends when: upstream does the same.

```text
  5  frontend/src/routes/(authentication)/login/FormCard.svelte
  4  frontend/src/routes/(app)/(internal)/compliance-assessments/[id=uuid]/flash-mode/+page.svelte
  3  frontend/src/lib/components/Forms/TableMarkdownField.svelte
  3  frontend/src/routes/(app)/(third-party)/auditee-assessments/[id=uuid]/+page.server.ts
  2  frontend/src/routes/(app)/(third-party)/compliance-assessments/[id=uuid]/table-mode/+page.server.ts
  1  frontend/src/lib/components/Forms/RadioGroup.svelte
```

## 7. Single sign-on

- State: made, 1 file. It is a hook: the import of `lib/fork/SsoServer.svelte` and two calls to it.
  Three more places belong to it. `(app)/+layout.server.ts` of patch 2 asks whether the identity
  provider has confirmed a second factor, and keeps the whole address of the page first asked for.
  One line in `login/FormCard.svelte` of patch 6 loads the sign-in page anew only when it does not go
  on to the provider by itself.
  At the top of `en.json` and `fr.json` stand the texts that start with `forkSso`, and
  `enforceMfaHelpText` says that the second factor is for people with single sign-on too.
- Reason: the settings page shows whether the server allows single sign-on and which addresses the
  provider needs. For SAML too it has the switch for providers that say nothing about e-mail
  addresses.
- Upstream link: none yet.
- Ends when: upstream does the same.

```text
  6  frontend/src/lib/components/Forms/ModelForm/SsoSettingForm.svelte
```

## Planned

These have a place in the ten and no number yet. A patch gets its number when it is made.

- Dialogs: delete safely.
- Sign-out: only when the session has ended. One busy file, `hooks.server.ts`, is a named exception.
- Save: only what was changed. Hooks.
- Quick add: the short form opens in place of the long one.
- Messages: errors stay until they are closed.

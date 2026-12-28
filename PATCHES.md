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
374 upstream files are edited today.

## 1. Phone layout

- State: made in commits 3c14f81d9, 6c4861304 and c3ba686bf, 141 files, and in 5 files after that:
  the set-up window for the authenticator app, the tree of the domains, the world map, the impact
  strip and the form of a requirement, where two classes unpin the save bar and let its buttons
  wrap. It breaks the first two rules and has to shrink.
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
 11  frontend/src/routes/(app)/(third-party)/requirement-assessments/[id=uuid]/edit/+page.svelte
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
  1  frontend/src/lib/components/DataViz/LineHeatmap.svelte
  1  frontend/src/lib/components/DomainTree/DomainTreeTable.svelte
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
  1  frontend/src/routes/(app)/(third-party)/my-profile/settings/mfa/components/ActivateTOTPModal.svelte
  1  frontend/src/routes/(app)/(third-party)/my-tasks/+page.svelte
  0  frontend/src/app.html
  0  frontend/src/lib/components/DataViz/WorldMap.svelte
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

- State: five files of this patch are made. `project.inlang/settings.json` names exact versions of the
  two text plugins. A named exception, because it changes two lines instead of adding some.
  `hooks.client.ts` calls `lib/utils/sign-out.ts`, and so does the sign-in page (patch 6).
  The two exports that guard can shut call `lib/fork/screens/shutExport.ts`. The hooks for text size, start page and own words
  are planned. `crud.ts` gets one import and two lines: the tables of transfers and contractors name the country
  (`CountryName.svelte`).
- Reason: two builds of the same commit use the same plugins. A sign-out, or a session that ends,
  clears the filters and the chosen domain in the browser. A shut export says why it is shut.
- Upstream link: none yet.
- Ends when: upstream does the same.

```text
 30  frontend/src/lib/utils/crud.ts
  1  frontend/project.inlang/settings.json
  1  frontend/src/routes/(app)/(internal)/compliance-assessments/[id=uuid]/export/+server.ts
  1  frontend/src/routes/(app)/(internal)/processings/[id=uuid]/export/xlsx/+server.ts
  1  frontend/src/hooks.client.ts
```

## 4. Right results

- State: made, 11 files here. Five files of patch 1 have a part of it: `CalendarHeatmap.svelte`, the hunk
  around the activity calendar in `analytics/+page.svelte`, the two `action-plan/+page.svelte` of an
  impact analysis and of an asset in it, and one line in the report of an EBIOS RM study. The yearly
  cost has two lines in `crud.ts` (patch 3), three in `DetailView.svelte`, one address in the action
  plan of the findings and the text of a heading in `ModelTable.svelte` (all patch 1). Texts:
  `forkCalendar...`, `forkRiskReductionBasis`, `forkCostOrder` and `forkPlanLeftOut`.
- Reason: the activity calendar shows only what is planned. Without data it says whether nothing is
  planned or the server gave no answer. The page of a quantitative study says how many scenarios its
  risk reduction is based on. The amount itself comes from `backend/guard/policy/risk_reduction.py`.
  The two action plans list the controls of the impact analysis: `frontend/src/lib/fork/results`.
  The report of an EBIOS RM study shows its scenarios on the matrix of their risk assessment
  (`reportMatrix.ts`). With a smaller matrix in the study it gave error 500.
  An operational scenario opens when the EBIOS RM module is off, without the table of its operating modes.
  It gave error 500 too.
- The column Cost of an action plan had a number without its currency, 0.00 where a control has no cost,
  and an arrow for an order that the server ignores. In the plans of an impact analysis, of an asset in it
  and of the findings it was always empty, because the list of controls leaves the cost out. Now
  `AnnualCost.svelte` shows the amount with the currency of the control, in the format of the language, and
  `planRows.ts` adds the cost and sorts by it. If the server fails on the cost, these three plans still show
  their controls and say that the cost is not available. The page of a control uses the same format.
  Amounts in different currencies cannot be compared, so `costOrder.ts` sorts by currency and then by
  amount, and the heading says so (`HeadingText.svelte`), on a touch screen below its name while it sorts.
  `planRows.ts` reads only the costs of the plan and then one page of controls. The plan of a quantitative study
  has no such short list and is read whole: the list of controls has no filter for a study, and a filter is a
  change of the server.
- The server keeps the levels of a risk matrix for an hour in three lists: those of a risk scenario, of an
  operating mode and of an asset in an impact analysis. After a change of the matrix a form went on
  offering the old levels. `freshRatings.ts` asks at a new address each time. It is used in the edit page of
  a risk scenario, in the page of an operating mode and in `select-options`. The test of upstream for the
  last one ignores the query now.
- Upstream link: none yet.
- Ends when: upstream does the same.

```text
  2  frontend/src/routes/(app)/(internal)/analytics/+page.server.ts
  2  frontend/src/routes/(app)/(internal)/ebios-rm/[id=uuid]/report/+page.server.ts
  2  frontend/src/routes/(app)/(internal)/operational-scenarios/[id=uuid]/+page.server.ts
  2  frontend/src/routes/(app)/(internal)/quantitative-risk-studies/[id=uuid]/+page.svelte
  1  frontend/src/routes/(app)/(internal)/asset-assessments/[id=uuid]/action-plan/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/business-impact-analysis/[id=uuid]/action-plan/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/compliance-assessments/[id=uuid]/action-plan/+server.ts
  1  frontend/src/routes/(app)/(internal)/quantitative-risk-studies/[id=uuid]/action-plan/+server.ts
  1  frontend/src/routes/(app)/(internal)/risk-assessments/[id=uuid]/action-plan/+server.ts
  1  frontend/src/routes/(app)/(internal)/select-options/+server.ts
  1  frontend/src/lib/utils/select-options.test.ts
```

## 5. Screens: keyboard, dialogs and text that can be read

- State: made, 109 files here. Smaller hunks for it are in many files of patch 1, among them `app.css` (one import),
  `Breadcrumbs.svelte`, `DocumentEditor.svelte`, `AssetDependencyGraph.svelte`,
  `(app)/+layout.svelte`, `DetailView.svelte`, `TableRowActions.svelte`, the table mode page, the
  page of a requirement and the page of an evidence revision. Two files of patch 8 have one as well:
  `Form.svelte` and the edit page of all models (`[model=urlmodel]`). The work itself stands in `frontend/src/lib/fork/screens`. Text: `forkExportShut`.
  More texts: `forkDigit`, `forkCodeSix`, `fork...Missing`, `forkFormCheck`, `forkSelectRow`,
  `forkDarkMode`, `forkMoreOptions`, `forkToggleSidebar`, `forkDismiss`, `forkEditName`,
  `forkAdditionalToggle`, `forkResults`, `fork...Library`, `forkMoveToExpected`, `forkRemoveNamed`
  and `forkEntityGraph`.
  It breaks the first two rules: the questionnaire page has 12 upstream commits, and 24 files have 3
  to 9. `schemas.ts` has 55. Only five of its messages are changed, because an English sentence in
  a rule cannot be translated anywhere else.
  `constants.ts` has 12: three field names more in one list, which no other file can add.
  Eight names of columns and fields that upstream has no text for stand after the last `fork...` text:
  `targetType` to `assetRefId`. After them stand `editingLanguages`, `branches`, `noDpiaRequired` and the
  names of a widget and its chart types. Its periods are `forkRange...`, the request queue has `forkRequest...`.
  Eleven texts of upstream itself are corrected: `notes` in both languages, `metricInstances` in English, and
  in French `addCustomMetricSample`, `detectedBy`, `intrusionDetectionChoice3`, `intrusionDetectionChoice4`,
  `addRiskAssessment`, `composerTitle`, `duplicateRiskAssessment` and `assessedCount`.
- Reason: texts and field borders can be read in the light and the dark theme. A delete or submit
  button opens its dialog with Enter or Space only. Dialogs hold the keyboard focus and give it back.
  High contrast shows which answer is chosen. In a short window the header scrolls away, and on a phone
  a questionnaire shows its questions first. A delete that the server refuses says so. Every page
  shows its own title. The path line names a report once, below Reports (`reportPath.ts`).
  A commitment shows its name as the title, and dates are shown as dates.
  Two empty pages say why they are empty: `forkAssignmentEmpty` and `forkRiskTimelineEmpty`.
  On a phone messages come at the top, away from the buttons at the bottom. A warning, such as "Object not found",
  stays 20 seconds or until it is closed. With large text its words stand below the sign and the button to close it.
  A field that the browser refuses in a closed section opens the section (`openSection.ts`, one call in
  `Dropdown.svelte`). The two amounts in the cost of a control take cents.
- Charts from 1024 px on: rings, legends, labels and titles each get room of their own, and the figure in a ring
  fits its hole (`chartRoom.ts`). Long names break or are shortened. A phone keeps the rules of patch 1.
  Below 1280 px `echartsTheme.ts` moves only a ring that has no such room of its own.
- A dashboard on paper: no card is cut in two and no chart stands over another. `paperDashboard.css` prints
  the widgets in bands that are not broken, and `paperDashboard.ts` draws each chart for the paper while the
  browser prints. On the screen the grid is as before. With large text at most two cards stand beside each
  other. `textSize.ts` has a mark of its own for that, `data-paper-text`, because a sheet is narrow in every window.
  Each such row of one or two cards is whole on its page and the band is broken between them, so pages are not left
  half empty. The space around the words is smaller, and on a sheet held sideways a chart is at most 270 px high.
- Codes of the server have words: countries (`countryNames.ts`) in tables, records and forms, chart types and periods
  (`widgetWords.ts`), states of a document, effort and function on the board of controls, and the fields of a
  risk matrix. A long menu entry wraps, and the buttons above a dashboard wrap.
- Large text: rows wrap, grids become one column, and nothing is cut, from 1.3 times the
  normal size. `large-text.css` and `textSize.ts` do this for all pages. `textUnits.ts` turns sizes in
  `px` into `rem` when the app is built (`vite.config.ts`), or this text would not grow at all.
  It does the same with the width of the window in `@media`, and `viewport.ts` and `echartsTheme.ts` ask in `rem`
  too. So with a larger font size in the browser the whole phone layout starts earlier: below 1536 px at
  150 % and below 2048 px at 200 %. Before, only the classes of Tailwind did this, and the menu button did nothing.
  Chromium sends no `change` for these queries when the font size changes while the app is open. So `textSize.ts`
  sends a sign, and `onMatchChange` in `viewport.ts` reads them again. A print makes a chart anew when the window was
  below such a width; `echartsTheme.ts` keeps its height where the box on paper is only as high as its chart.
  When something else enlarges the text, media queries do not follow. Then the wide layout stays, and the
  last part of `large-text.css` makes room in it. The widgets of a dashboard stand below each other there, the results
  of the search and the calendar look as in a narrow window, and the report of the applicability scrolls sideways.
  In flash mode the box to jump to an item ends inside the window with every text size. In a low window, and
  on a phone with large text, it stands at the lower edge of the window (`jumpBox.css`). When it would cover
  the button that opened it, the page scrolls, and in a very low window the box is lower (`jumpBox.ts`).
  In a window with 64 rem or more these rules do nothing. At normal size they do one thing: charts of an audit
  stand below each other under 640 px. The control plan becomes a card for each task, with its periods
  below the name; its cells carry their names in `data-label`. This table and the one of the risk levels
  say in `role` what their parts are. `pageMarks.test.ts` says when upstream
  renames a mark that a rule looks for.
  From 1024 px on, the questionnaire page asks its own row for room (`beside.ts`): with large text on a
  tablet held sideways the contents open above the questions, as on a phone.
- Charts on a phone: labels have 12 px or more and grow with the text, up to 1.5 times
  (`chartText.ts`, called by `echartsTheme.ts`). In a treemap they stay at 12 px, and all names stand
  as text below it (`chartNames.ts`).
  The rings of the applied controls show a name only where it fits, and all names and numbers stand as text
  below them (`controlRings.ts`, `ControlRingsList.svelte`), on a tablet held sideways too. In a flow chart
  each column gets the room for its names, and what they all begin with stands once above it (`flowRoom.ts`);
  with large text all names stand below it too.
  The names around a radar get the width beside the circle; without room for them the drawing has numbers
  and the names stand below it (`radarRoom.ts`).
- Wide windows, from 1024 px on: a table that is wider than its box keeps the buttons of a row in sight,
  and no column is cut in two where they begin (`pinnedEdge.ts`, one call in `ModelTable.svelte`),
  neither before nor after scrolling to the side (a finger: `access.css`, everything else: the same script),
  a long cell ends at a whole line and fades out, with formatted text too, and the names of the columns stay on the board of the
  controls. The graph of the assets shows names and ends inside the window. In a dialog the save bar
  reaches down to the edge, except with large text, where it is not pinned. The description of a dashboard has a row of its own above the buttons.
- A graph with names is made smaller until all nodes and names lie inside the drawing (`graphRoom.ts`). A
  name longer than 240 px is shortened, and the tooltip shows it whole. A wide legend stands below the graph.
  Below 1024 px there are no names.
- A chosen value in a field is one piece of text that goes on in the next line, also with large text.
  `table.ts` has 47 upstream commits. Only one word of it is changed, a column that the server never sent, and
  the same word in `param-keys.ts`, which repeats the columns.
- An edit page that was opened without `next` goes to its record after "Save" and "Cancel"
  (`recordPage.ts`), and that of an evidence says what is edited too. On the page of an audit the forms to clone it
  and to map it have an id each, so the framework of one does not get into the other.
- A page that has nothing to show does not end in error 500. Actors, commitments and the history of a tier or a
  DPIA have no form, and of quick forms, capabilities and responsibility roles and assignments the server takes no
  change: their edit page leads to the record and says so,
  and the last four have no Edit button (`onlyRead.ts`). When the record of an edit page is
  gone, it leads to the list, as the page of the record does (`recordToEdit.ts`). It is called by the edit pages
  of patch 8 and that of a user. The questionnaire autopilot needs the AI assistant. While that is off, the
  Experimental page has no card for it, and its address leads back there (a `+layout.server.ts` of our own).
  Whoever may not change a record is led from its edit page to the record as well (`mayEdit.ts`). It asks for
  the same right as the Edit button, and for roles it asks the server whether it takes changes. For entities and
  terms `DetailView.svelte` showed the button without that right.
  A record of a library, with an `urn`, has no form for anybody, and neither has a kind of record without fields
  in `schemas.ts`, such as the library labels. The two pages of a user for the password and the second factor ask for
  the right to change users. While the server fails (429, or 500 and more) an edit page is an error with that
  number, because nobody knows then whether the record may be changed.
  For a kind of record without a form the edit page of all models only looks the record up (`addressToEdit`).
  Before, it asked the server for a form that does not exist, and each time the log had an error.
  Texts: `forkNotForEditing` and `forkAssistantOff`.
  A message on the way to such a page shows also when the address was opened directly: two layouts read it,
  and the second one wiped it out (`(internal)/+layout.server.ts`).
- The page of a record that is gone leads to the list with the message of upstream's `loadDetail`
  (`recordToShow.ts`). Sixteen pages took the refusal of the server as a record and ended in error 500. Among
  them are six pages of an audit, two action plans and the graph of a mapping. The server gives the same answer
  for a record that the person may not see, so the message is the same too. Any other refusal stays an error
  with its own number, but the layouts go first, so an ended session leads to the sign-in. A vendor goes to the
  dashboard at once: every list leads there, and the message would be lost on the way. A library is asked for in
  a `+layout.server.ts` of our own, and the list is that of all libraries. The table mode page of patch 6 has a
  hunk for this. Ten more pages stayed open and empty, among them the form of a DORA report, two reports of an
  impact analysis, two pages of a quantitative study and two of a user. They use the same function. Three of them
  show their content later than the page, so they ask for the record first, with one more request.
- `loadDetail` itself waits for the layouts above when the server refuses a record (`load.ts`, one line). A link
  inside the app does not load them, so an ended session showed Error 401. Now they lead to the sign-in, which
  leads back, or to the second factor.
- After a session has ended a table showed "Error Loading Data". `leadToSignIn` (`signInAgain.ts`, two lines in
  `handler.ts`) asks a page that needs a session, and leads to the sign-in and back. A form with unsaved entries
  asks first, and while the session lasts nothing is loaded again. Many small notes do not ask by themselves, so
  `askForTypedText` (one call in `src/routes/+layout.svelte`) asks when any field holds something that was typed
  and is no search and no filter (`typed.ts`). On every other way out, such as a link, the way back or a new load,
  it asks only for four small cards that save with a button of their own: tier, impact assessment, commitment and
  value of a metric. What was only chosen in a list counts there too. A text that the server has is not asked about,
  and one answer counts for every part that asks. Who stays reads in the message of the table how to sign in again.
- A file that is opened by its address has no layout, so `signInForFile.ts` leads to the sign-in for every address
  of the app that has no page. It is a named exception: `hooks.server.ts` has 13 upstream commits, and this is an
  import and one word there. It does so only for an address that is opened in a window, and only when the server
  says that the session has ended. A program and a call of a page keep the number they got. After the sign-in
  comes the page of the record or the list, because a browser only saves most files. The address of that page names
  the file, and `openFile.ts` (one call in `src/routes/+layout.svelte`) opens it. `fileAddress.ts` takes only a file
  on the same site that belongs to this very page.
- A message at the top of the window stands below the header, so the button for the menu is free (`messageRoom.ts`,
  one more call in `src/routes/+layout.svelte`). Below 1024 px it comes at the top with a mouse too, where a form
  can still scroll away from it, and a field that gets the focus does not stay behind it.
- Six addresses that hand on a file or data answered 500 for a missing record, and answer 404 now
  (`refusedPart.ts`). For a file the server says 403 when there is no such evidence, and for suggested controls it
  fails. Then the record itself is asked for, so a hidden one and a missing one get the same answer. 401 and 403
  keep their number, and every other refusal stays a failure.
- `helpers.ts`: when an audit does not say whether the documentation score is shown, it is not shown, as on the
  server, and the ring of a score that was not sent is empty.
- Screen reader: a field, a switch, a box for one digit and a button with only an icon have a name. A
  failed save says which fields are wrong (`formErrors.ts`) and goes to the first message: focus and
  scrolling are one movement (`errorInSight.ts`), and the form library does not scroll by itself. A notice
  of patch 8 comes first, and a text about custom fields that could not be loaded is no wrong field. The search
  palette is a dialog with a list. A yes or no in a table is also a word. The headings of a page have
  levels without a gap (`headingOrder.ts`, `aria-level` only).
- "Create user" in the form of a supplier contact is off until somebody ticks it. An
  account for a second person shuts two exports, so it has to be a decision.
- Colours: `access.css` changes the shades of text, not the backgrounds of levels and states. A new
  colour name from upstream that is missing there keeps upstream's shade. A few edges and one counter
  change in dark mode only.
- A pop-up closes on a press beside it only when the finger came down there. A list that closes at the
  touch makes the pop-up shorter, and the tap would end beside it. When its page is gone it closes without a
  movement, because Safari can hold that for seconds (`Modal.svelte`).
- The focus stays in its field when the element that had it disappears: the tree of domains closes, or a chosen
  value is removed (`keepPlace.ts`, one more call in `Form.svelte`; in a dialog `keepFocus.ts` calls it). Before, a
  dialog went to its first field, and a list there opened over the others. `keepPlace.svelte.test.ts` says when
  upstream changes the names of the trees.
- The label of a select field closes its list when the list is open (`labelPress.ts`). Before, it closed and
  was open again at once, over the buttons of a pop-up. A field without entries shows no list and keeps
  the focus when its label is pressed.
- An open list of a select field does not lie over "Save" and "Cancel" (`listRoom.ts`, one line in
  `AutocompleteSelect.svelte`). It ends before the buttons and is shorter then. When fewer than about three
  lines are left, it opens above the field and leaves the name of the field free. A list that does not reach
  the buttons stays as it was.
- The form of a stakeholder: under 640 px the parts of its two formulas stand below each other.
- The bar with "Save" and the header do not lie over what has the focus, nor the bar over the first error of
  a form (`saveBar.ts`, one more call in `src/routes/+layout.svelte`). It finds the bars by their classes, and
  `saveBar.test.ts` says when upstream changes them. The row with the page numbers of a table in a form
  is not pinned from 1280px on, there it lay over "Save" (`access.css`).
- The first press on "Save" or "Cancel" counts after a wrong entry too (`savePress.ts`, started by
  `saveBar.ts`). The field keeps the focus until the press is complete, so its message does not move the
  button away in between. Only the browser's own click sends the form.
- The report of an EBIOS RM study leaves room at the right for its fixed buttons where the window has none
  (`workshopButtons.css`, two names of classes in the page). They stand below the header, whose height the page
  measures (`pinnedHeader.ts`), because a title can take three lines with large text. On paper the pages and the text are the same. The graphs of the kill chains
  are printed in the size they have on the screen, so from a window where that room is taken they come out
  smaller: about 10 % at 1280 px, 14 % at 1024 px, the same at 1920 px.
- Two audits that are compared: on a phone the button "View" stands below the name of its audit, and
  both names have the same height, so what is compared starts in one line (`mobile.css`).
- Upstream link: none yet. The removed key handlers, the focus and the press of `Modal.svelte` can go upstream.
- Ends when: upstream does the same.

```text
 55  frontend/src/lib/utils/schemas.ts
 47  frontend/src/lib/utils/table.ts
 14  frontend/src/lib/utils/param-keys.ts
 13  frontend/src/hooks.server.ts
 12  frontend/src/lib/utils/constants.ts
 12  frontend/src/routes/(app)/(third-party)/auditee-assessments/[id=uuid]/+page.svelte
  9  frontend/src/lib/utils/helpers.ts
  8  frontend/src/lib/components/Forms/Question.svelte
  7  frontend/src/lib/utils/actions.ts
  6  frontend/src/routes/(app)/(internal)/incidents/[id=uuid]/+page.svelte
  5  frontend/src/lib/utils/load.ts
  5  frontend/src/lib/components/ModelTable/handler.ts
  5  frontend/src/lib/components/Forms/AutocompleteSelect.svelte
  5  frontend/src/lib/components/Forms/ModelForm/TaskTemplateForm.svelte
  5  frontend/src/routes/(app)/(internal)/frameworks/[id=uuid]/report/ReportView.svelte
  5  frontend/src/routes/(app)/(internal)/risk-assessments/[id=uuid]/+page.svelte
  5  frontend/src/routes/(app)/(internal)/tasks-review/+page.svelte
  4  frontend/src/lib/components/Chart/DonutChart.svelte
  4  frontend/src/lib/components/DataViz/RingProgress.svelte
  4  frontend/src/lib/components/Modals/BatchActionModal.svelte
  4  frontend/src/routes/(app)/(internal)/entities/tiers/+page.svelte
  4  frontend/src/routes/(app)/(internal)/recap/+page.svelte
  3  frontend/src/lib/components/CommandPalette/CommandPalette.svelte
  3  frontend/src/lib/components/DocumentEditor/LinkedDocumentView.svelte
  3  frontend/src/lib/components/DocumentEditor/UploadedDocumentView.svelte
  3  frontend/src/lib/components/NotificationBell/NotificationBell.svelte
  3  frontend/src/routes/(app)/(internal)/search/+page.svelte
  3  frontend/src/routes/(app)/(internal)/x-rays/+page.svelte
  3  frontend/vite.config.ts
  3  frontend/src/routes/(app)/(internal)/operating-modes/[id=uuid]/+page.server.ts
  3  frontend/src/routes/(app)/(third-party)/requirement-assessments/[id=uuid]/+page.server.ts
  2  frontend/src/lib/components/Chart/BarChart.svelte
  2  frontend/src/lib/components/Chart/ComparisonRadarChart.svelte
  2  frontend/src/lib/components/Chart/SunburstChart.svelte
  2  frontend/src/lib/components/Dashboard/DashboardGrid.svelte
  2  frontend/src/lib/components/DataViz/GraphExplorer.svelte
  2  frontend/src/lib/components/Forms/BackgroundCheckbox.svelte
  2  frontend/src/lib/components/Forms/ModelForm/ContractForm.svelte
  2  frontend/src/lib/components/Forms/ModelForm/EntityForm.svelte
  2  frontend/src/lib/components/Forms/ModelForm/RepresentativeForm.svelte
  2  frontend/src/lib/components/Modals/DeleteConfirmModal.svelte
  2  frontend/src/lib/components/Settings/NotificationChannelsSettings.svelte
  2  frontend/src/lib/components/SideBar/QuickStart/QuickStartModal.svelte
  2  frontend/src/lib/components/Toast/ToastCard.svelte
  2  frontend/src/routes/(app)/(internal)/documents/+page.svelte
  2  frontend/src/routes/(app)/(internal)/policies/[id=uuid]/+page.svelte
  2  frontend/src/routes/(app)/(internal)/dpias/+page.svelte
  2  frontend/src/routes/(app)/(internal)/service-accounts/[id=uuid]/edit/+page.server.ts
  2  frontend/src/routes/(app)/(internal)/risk-matrices/[id=uuid]/+page.svelte
  2  frontend/src/routes/(app)/(internal)/frameworks/[id=uuid]/report/+page.server.ts
  1  frontend/src/lib/components/Chart/RadarChart.svelte
  1  frontend/src/lib/components/DataViz/SimpleCard.svelte
  1  frontend/src/lib/components/Forms/Duration.svelte
  1  frontend/src/lib/components/Forms/ModelForm/DataContractorForm.svelte
  1  frontend/src/lib/components/Forms/ModelForm/DataTransferForm.svelte
  1  frontend/src/lib/components/Forms/ModelForm/StakeholderForm.svelte
  1  frontend/src/lib/components/Forms/NumberField.svelte
  1  frontend/src/lib/components/Forms/OTP/OTPItem.svelte
  1  frontend/src/lib/components/Forms/SegmentedControl.svelte
  1  frontend/src/lib/components/Forms/Select.svelte
  1  frontend/src/lib/components/Forms/TextArea.svelte
  1  frontend/src/lib/components/Modals/Modal.svelte
  1  frontend/src/lib/components/Modals/PromptConfirmModal.svelte
  1  frontend/src/lib/components/Dropdown/Dropdown.svelte
  1  frontend/src/lib/components/ModelTable/RowCount.svelte
  1  frontend/src/lib/components/ModelTable/field/LibraryActions.svelte
  1  frontend/src/lib/components/RespondentShell/RespondentShell.svelte
  1  frontend/src/lib/components/RiskMatrix/Legend.svelte
  1  frontend/src/lib/components/SideBar/SideBarItem.svelte
  1  frontend/src/lib/components/ThemeToggle/ThemeToggle.svelte
  1  frontend/src/lib/utils/theme.ts
  1  frontend/src/routes/(app)/(internal)/+layout.server.ts
  1  frontend/src/routes/(app)/(internal)/compliance-assessments/[id=uuid]/action-plan/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/compliance-assessments/[id=uuid]/advanced-analytics/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/compliance-assessments/[id=uuid]/evidences-list/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/compliance-assessments/[id=uuid]/flash-mode/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/experimental/mapping/[id=uuid]/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/findings-assessments/[id=uuid]/action-plan/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/frameworks/[id=uuid]/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/quantitative-risk-studies/[id=uuid]/action-plan/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/risk-matrices/[id=uuid]/+layout.server.ts
  1  frontend/src/routes/(app)/(internal)/ro-to/[id=uuid]/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/validation-flows/[id=uuid]/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/[model=urlmodel]/[id=uuid]/[field=fields]/+server.ts
  1  frontend/src/routes/(app)/(internal)/business-impact-analysis/[id=uuid]/report/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/business-impact-analysis/[id=uuid]/visual/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/dora-incident-reports/[id=uuid]/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/journeys/[id=uuid]/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/quantitative-risk-studies/[id=uuid]/key-metrics/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/requirement-assessments/[id=uuid]/suggestions/applied-controls/+server.ts
  1  frontend/src/routes/(app)/(internal)/users/[id=uuid]/edit/disable-mfa/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/users/[id=uuid]/edit/set-password/+page.server.ts
  1  frontend/src/routes/(app)/(third-party)/compliance-assessments/[id=uuid]/suggestions/applied-controls/+server.ts
  1  frontend/src/routes/(app)/(third-party)/evidence-revisions/[id=uuid]/attachment/+server.ts
  1  frontend/src/routes/(app)/(third-party)/evidences/[id=uuid]/attachment/+server.ts
  1  frontend/src/routes/(app)/(internal)/reports/+page.svelte
  1  frontend/src/routes/(app)/(internal)/reports/soa/+page.svelte
  1  frontend/src/routes/(app)/(internal)/risk-assessments/[id=uuid]/analytics/+page.svelte
  1  frontend/src/routes/(authentication)/first-connexion/+page.svelte
  1  frontend/src/routes/(authentication)/login/mfa/utils/schemas.ts
  1  frontend/src/routes/(authentication)/password-reset/+page.svelte
  1  frontend/src/routes/(authentication)/password-reset/confirm/+page.svelte
  1  frontend/src/routes/(app)/(internal)/identity-providers/[id=integer]/edit/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/users/[id=uuid]/edit/+page.server.ts
  1  frontend/src/routes/(app)/(third-party)/compliance-assessments/[id=uuid]/+page.server.ts
  1  frontend/src/routes/(app)/(third-party)/compliance-assessments/[id=uuid]/assignments/+page.server.ts
  0  frontend/src/lib/components/Forms/Checkbox.svelte
  0  frontend/src/lib/components/Forms/HiddenInput.svelte
  0  frontend/src/lib/components/utils/LoadingSpinner.svelte
```

## 6. No lost work

- State: made, 8 files here. Smaller hunks for it are in `DocumentEditor.svelte` and
  `table-mode/+page.svelte` (patch 1), and in the questionnaire page and `Question.svelte` (patch 5). The work itself stands in
  `frontend/src/lib/fork/work`. Texts: `forkWork...`.
  It breaks the first two rules: the questionnaire page has 12 upstream commits, four files here have 3 to 5,
  and the changes are more than two calls.
- Reason: flash mode, the audit table and the questionnaire show an answer as saved only when the
  server has taken it. The document editor asks before it drops unsaved text, and it can be used on
  after a failed check. The form of the timeline of an incident is emptied when the entry is stored, and not only
  after the page has loaded again. The page of an incident asks as well before it drops a new entry, and
  the comments ask before they drop one that was not sent: a table on the same page can lead to the sign-in. Adding evidence in the audit table sends the evidence only. In flash mode the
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
  2  frontend/src/lib/components/CommitmentPanel/CommitmentPanel.svelte
  1  frontend/src/lib/components/Forms/RadioGroup.svelte
  1  frontend/src/lib/components/CommentsPanel/CommentsPanel.svelte
```

## 7. Single sign-on

- State: made, 2 files. The settings form is a hook: the import of `lib/fork/SsoServer.svelte` and two
  calls to it. `login/Greetings.svelte` shows its text at once.
  Three more places belong to it. `(app)/+layout.server.ts` of patch 2 asks whether the identity
  provider has confirmed a second factor, and keeps the whole address of the page first asked for.
  One line in `login/FormCard.svelte` of patch 6 loads the sign-in page anew only when it does not go
  on to the provider by itself. A second part there makes the sign-in button work only once, until the
  page is shown again or 10 seconds have passed.
  At the top of `en.json` and `fr.json` stand the texts that start with `forkSso`, and
  `enforceMfaHelpText` says that the second factor is for people with single sign-on too.
- Reason: the settings page shows whether the server allows single sign-on and which addresses the
  provider needs. For SAML too it has the switch for providers that say nothing about e-mail
  addresses.
  The greeting on the sign-in page loaded a script after 5 seconds. Safari cancels that while it leaves for
  the provider, and the page turned into "Error 500".
- Upstream link: none yet.
- Ends when: upstream does the same.

```text
  6  frontend/src/lib/components/Forms/ModelForm/SsoSettingForm.svelte
  1  frontend/src/routes/(authentication)/login/Greetings.svelte
```

## 8. Save only what was changed

- State: made, 8 files here. Each has only the import and the calls of a hook. Smaller hunks for it are
  in `actions.ts` (patch 5) and in `table-mode/+page.server.ts` (patch 6). The work itself stands in
  `frontend/src/lib/fork/saves`, and the comparison in `backend/guard/policy/saves.py`. Texts at the top
  of `en.json` and `fr.json`: `forkSave...`.
  It breaks no rule. The page of a requirement has 5 upstream commits, but it gets a hook only.
- Reason: an edit page sent every field, as it was when the page was opened. With two open pages the
  second save put old values back without a word. Now a page sends only what was changed, and it brings
  along which version of the record it has shown. When the rule `guard.stale_save` is on and the same
  field was changed in the meantime, the page says "Not saved", keeps what was typed, and asks for each
  field which value stays. Without guard in the backend, saving works as before.
  On the page of a requirement, four dialogs make a new record. When the backend refuses it, for example
  under a lock, the dialog now shows the reason. Before, it said that the server has a problem.
  The dialogs on the pages of a requirement and a risk link the new record at once, and most of them do
  not load the page again. So the answer also says what is linked now, and the page goes on from there.
- Covers the edit pages of the files below.
- Upstream link: none yet.
- Ends when: upstream compares versions itself and sends only what was changed.

```text
  5  frontend/src/routes/(app)/(third-party)/requirement-assessments/[id=uuid]/edit/+page.server.ts
  2  frontend/src/routes/(app)/(internal)/risk-scenarios/[id=uuid]/edit/+page.server.ts
  1  frontend/src/lib/components/Forms/Form.svelte
  1  frontend/src/routes/(app)/(internal)/[model=urlmodel]/[id=uuid]/edit/+layout.server.ts
  1  frontend/src/routes/(app)/(internal)/ebios-rm/[id=uuid]/workshop-1/ebios-rm-study/edit/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/ro-to/[id=uuid]/edit/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/stakeholders/[id=uuid]/edit/+page.server.ts
  1  frontend/src/routes/(app)/(third-party)/[model=thirdparty_urlmodels]/[id=uuid]/edit/+layout.server.ts
```

## 9. Texts in the chosen language

- State: made, 80 files here. Smaller hunks for it are in files of the patches 1 and 5, among them `schemas.ts`,
  `AutocompleteSelect.svelte`, `GraphExplorer.svelte`, `DashboardWidgetChart.svelte`, `Inspector.svelte`, the page
  of the asset map and the analytics page. Each hunk only puts a call of `m` in the place of an English
  text. The English wording is the same as before, except for two buttons that showed a code of the
  program, `addManagedDocument` and `addDocumentRevision`, and for the audit statuses in Analytics, where
  only the first word has a capital now: "In progress". The four boxes of the DORA summary stand two by
  two on a phone, because longer words do not fit beside each other.
  The words for codes and libraries stand in `frontend/src/lib/fork/screens`: `fieldMessages.ts` (checks of a
  form), `errorWords.ts` (error page), `widgetWords.ts` (units), `selectWords.ts` (select fields), `flowWords.ts` (flow
  charts), `currencyNames.ts` and `tagWords.ts`. With `ownText.ts` a language that has none of these texts keeps the
  message it had. `titles.ts` names the experiments that had no title, or kept the one of the page before when a
  link opened them, and the two pages of a DORA report. The report of a framework gets its title from the server.
  `pilotWords.ts` has the codes and sizes of the experiments with files. `Marked.svelte` shows strong words in a text.
  Texts: `forkMap...`, `forkBoard...`, `forkField...`, `forkError...`, `forkUnit...`, `forkSelect...`, `forkFlow...`,
  `forkLab...`, `forkRace...`, `forkDora...`, `forkBatch...`, `forkReliance...`, `forkTree...`
  and more, all at the top of `en.json` and `fr.json`. After the last of them
  stand those two and four texts of upstream that had no French: `invalidScoreCalculationMethod`,
  `invalidScoringDefaults`, `invalidScoreScale` and `lbDraftReloadFailed`.
  It breaks the first two rules: `GeneralSettingForm.svelte` has 11 upstream commits, and ten files have
  3 to 5. A text that is written into a page cannot be translated from anywhere else.
- Reason: a person who works in French still read English in many places: the whole asset map, the message
  for a wrong link, the units of a chart, labels for screen readers and the error page.
- The curve of losses (patch 1) names the type of a straight axis as the chart library does, `value`. With
  `linear` the experiment `loss-exceedance` had a script error.
- The experiments `questionnaire-autopilot` (`forkPilot...`), `evidence-multifile` (`forkMulti...`), `calendar-activity`
  (`forkHeat...`), `ordered-list` (`forkOrder...`) and `loss-exceedance` (`forkLoss...`) have French texts too.
  The names of people and files in the samples stay.
- The messages that the server writes after a batch creation get their words from `batchWords.ts`
  (`forkBatchNo...` and three more), and the invented organisation in `domain-tree` from
  `sampleWords.ts` (`forkSample...`). A message that is not known there stays as the server sent it.
- The browser speaks its own language at a field that it refuses. `refusedField.ts`, one more call in
  `src/routes/+layout.svelte`, puts the texts `forkField...` in the place of its words for a missing value,
  a number (also one between two steps), a date, an e-mail address and a link. What is refused stays the
  same, and any other refusal keeps the words of the browser.
- The page of a preset showed "[object Object]" for its profile, its translations and what it creates.
  `plainText.ts` writes such a value out (three places in `DetailView.svelte`, patch 1). The name of the field
  `scaffoldedObjects` and `profile` stand after the last `forkPreset...`. `threatHunting` has a French text now.
- Not covered: the chat, and every other text that the server sends.
- Upstream link: none yet.
- Ends when: upstream takes these texts from its message files.

```text
 11  frontend/src/lib/components/Forms/ModelForm/GeneralSettingForm.svelte
  5  frontend/src/lib/components/Chart/MetricSampleChart.svelte
  5  frontend/src/routes/(app)/(internal)/reports/soa/results/+page.svelte
  4  frontend/src/lib/components/Forms/ModelForm/AssetForm.svelte
  4  frontend/src/routes/(app)/(internal)/analytics/tprm/FlippableCard.svelte
  4  frontend/src/routes/(app)/(internal)/experimental/asset-board/AssetBoard.svelte
  4  frontend/src/routes/(app)/(internal)/projects/[id=uuid]/+page.svelte
  3  frontend/src/lib/components/AssetGraph/links.ts
  3  frontend/src/lib/components/Forms/ListSelector.svelte
  3  frontend/src/routes/(app)/(internal)/experimental/asset-board/+page.server.ts
  3  frontend/src/routes/(app)/(internal)/workflows/[id=uuid]/TriggersPanel.svelte
  2  frontend/src/lib/components/Chart/ALEComparisonChart.svelte
  2  frontend/src/lib/components/Chart/EcosystemCircularRadarChart.svelte
  2  frontend/src/lib/components/Chart/EcosystemRadarChart.svelte
  2  frontend/src/lib/components/Forms/FieldMapper.svelte
  2  frontend/src/lib/components/Forms/ModelForm/CustomMetricSampleForm.svelte
  2  frontend/src/lib/components/Forms/ModelForm/QuantitativeRiskScenarioForm.svelte
  2  frontend/src/lib/components/Metrology/RecordValueStrip.svelte
  2  frontend/src/lib/components/Modals/BatchCreatePersonalDataModal.svelte
  2  frontend/src/routes/(app)/(internal)/experimental/asset-board/AssetNode.svelte
  2  frontend/src/routes/(app)/(internal)/experimental/asset-board/GhostNode.svelte
  2  frontend/src/routes/(app)/(internal)/experimental/asset-map/+page.server.ts
  2  frontend/src/routes/(app)/(internal)/experimental/asset-map/AssetMap.svelte
  2  frontend/src/routes/(app)/(internal)/experimental/questionnaire-autopilot/+page.svelte
  2  frontend/src/routes/(app)/(internal)/operating-modes/[id=uuid]/graph/edges/LogicEdge.svelte
  2  frontend/src/routes/(app)/(internal)/operating-modes/[id=uuid]/graph/nodes/ActionNode.svelte
  2  frontend/src/routes/(app)/(internal)/quantitative-risk-hypotheses/[id=uuid]/+page.svelte
  2  frontend/src/routes/(app)/(internal)/stored-libraries/[id=uuid]/+page.svelte
  2  frontend/src/routes/(app)/(internal)/workflows/[id=uuid]/WorkflowDataPanel.svelte
  2  frontend/src/routes/(app)/(third-party)/compliance-assessments/[id=uuid]/assignments/+page.svelte
  1  frontend/src/lib/components/AssetGraph/AssetEdge.svelte
  1  frontend/src/lib/components/ContextMenu/evidences/ChangeStatus.svelte
  1  frontend/src/lib/components/ContextMenu/workflows/ToggleActive.svelte
  1  frontend/src/lib/components/DataViz/RingTree/RingOutline.svelte
  1  frontend/src/lib/components/DataViz/RingTree/RingTree.svelte
  1  frontend/src/lib/components/EbiosRM/AttackPathFlowText.svelte
  1  frontend/src/lib/components/Forms/LegalIdentifierField.svelte
  1  frontend/src/lib/components/Forms/ModelForm/QuantitativeRiskHypothesisForm.svelte
  1  frontend/src/lib/components/Forms/ModelForm/SecurityAdvisoryForm.svelte
  1  frontend/src/lib/components/Forms/TranslationField.svelte
  1  frontend/src/lib/components/Libraries/WorkflowGraphPreview.svelte
  1  frontend/src/lib/components/Modals/MergeAppliedControlsModal.svelte
  1  frontend/src/lib/components/Modals/MergeDefinitionModal.svelte
  1  frontend/src/lib/components/Modals/ProblematicScenariosModal.svelte
  1  frontend/src/lib/components/ModelTable/field/LecChartPreview.svelte
  1  frontend/src/lib/components/RiskMatrixEditor/LevelEditor.svelte
  1  frontend/src/lib/components/RiskMatrixEditor/TranslationEditor.svelte
  1  frontend/src/routes/(app)/(internal)/business-impact-analysis/[id=uuid]/report/+page.svelte
  1  frontend/src/routes/(app)/(internal)/business-impact-analysis/[id=uuid]/visual/+page.svelte
  1  frontend/src/routes/(app)/(internal)/compliance-assessments/compare/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/compliance-assessments/map-from-preview/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/ebios-rm/[id=uuid]/visual/+page.svelte
  1  frontend/src/routes/(app)/(internal)/ebios-rm/[id=uuid]/workshop-5/risk-analyses/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/ebios-rm/[id=uuid]/workshop-5/risk-analyses/+page.svelte
  1  frontend/src/routes/(app)/(internal)/experimental/analytics-export/+page.svelte
  1  frontend/src/routes/(app)/(internal)/experimental/asset-map/MapNode.svelte
  1  frontend/src/routes/(app)/(internal)/experimental/calendar-activity/+page.svelte
  1  frontend/src/routes/(app)/(internal)/experimental/control-reliance/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/experimental/control-reliance/+page.svelte
  1  frontend/src/routes/(app)/(internal)/experimental/library-builder/[id=uuid]/framework/preview/+page.svelte
  1  frontend/src/routes/(app)/(internal)/experimental/loss-exceedance/+page.svelte
  1  frontend/src/routes/(app)/(internal)/experimental/mapping/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/experimental/mapping/[id=uuid]/+page.svelte
  1  frontend/src/routes/(app)/(internal)/experimental/ordered-list/+page.svelte
  1  frontend/src/routes/(app)/(internal)/experimental/questionnaire-autopilot/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/experimental/questionnaire-autopilot/[id=uuid]/+page.svelte
  1  frontend/src/routes/(app)/(internal)/frameworks/[id=uuid]/TreeViewItemContent.svelte
  1  frontend/src/routes/(app)/(internal)/loaded-libraries/[id=uuid]/TreeViewItemContent.svelte
  1  frontend/src/routes/(app)/(internal)/quantitative-risk-studies/[id=uuid]/executive-summary/+page.server.ts
  1  frontend/src/routes/(app)/(internal)/reports/dora-roi/+page.svelte
  1  frontend/src/routes/(app)/(internal)/workflows/[id=uuid]/nodes/ConditionNode.svelte
  1  frontend/src/routes/(app)/(internal)/workflows/[id=uuid]/nodes/LoopNode.svelte
  1  frontend/src/routes/(app)/(internal)/workflows/[id=uuid]/nodes/TerminalNode.svelte
  1  frontend/src/routes/(app)/(internal)/workflows/[id=uuid]/nodes/TriggerNode.svelte
  1  frontend/src/routes/(app)/(third-party)/my-profile/settings/mfa/components/RegisterWebAuthnModal.svelte
  1  frontend/src/routes/+error.svelte
  0  frontend/src/lib/components/IconPicker/IconPicker.svelte
  0  frontend/src/lib/components/PolicyEditor/DiffViewer.svelte
  0  frontend/src/routes/(app)/(internal)/workflows/[id=uuid]/nodes/StepNode.svelte
  0  frontend/src/routes/(app)/+error.svelte
```

## Planned

These have a place in the ten and no number yet. A patch gets its number when it is made.

- Dialogs: delete safely.
- Sign-out: only when the session has ended. One busy file, `hooks.server.ts`, is a named exception.
- Quick add: the short form opens in place of the long one.
- Messages: errors stay until they are closed.

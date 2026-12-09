# Investigation analysis dataset (src/nodeagent/investigation/workspace.ts)

## 2026-12-09 — Keep the report out of the ready tone while research is missing, and show why a field is blank

An analyst reads the Investigation report to decide whether a company's research
is ready for diligence. Three things could mislead them:

- The header counted research-pack claims only. A research field with no claim
  (a plain empty cell, a formatted blank cell, or a blank cell marked `running`,
  `empty`, `stale`, or `complete` with a verified source) did not count, so a
  sheet whose other claims were supported read "Plan ready · evidence supported"
  in the ready tone while the teaching case asked to resolve the gap. The header
  now also counts the fields the plan still has to research (facets planned
  `missing_research_now`) and reads "Plan ready · evidence incomplete" in the
  review tone; the report's `data-evidence-state` reads `partial` instead of
  `supported`.
- A blank claim (a field the research agent reported as `gap`, `failed` or
  `needs_review` with no value) showed only an empty value and "Needs review",
  so a gap (a negative finding) and a failed search (no finding) looked the same,
  and the downloaded pack dropped the agent's reason. Each dataset row now has
  `fieldErrors` (the cell payload's `error`), and a blank claim and its teaching
  case card carry `fieldStatus` and `reason`. The report shows, for example,
  "Gap: No public funding source found." or "Failed: Search timed out." where the
  value would be.
- The teaching case recommended exporting the research pack as soon as its anchor
  company was fully supported, even when other companies still had claims to
  review or fields nobody had researched. It now counts every research field of
  every row that is not a supported claim and asks to resolve those first.

Other effects:

- For a sheet with at least one reported reason, the dataset version, plan digest
  and claim ids change (and so does the pack digest), so the frontend and Convex
  should be deployed together; a launch built by the old frontend for such a
  sheet is rejected by `convex/agentJobs.ts` as a plan mismatch. A sheet without
  any reason keeps its dataset version, plan digest and claim ids (measured on
  the same sheet before and after: `v3-9cb1282f` both times).
- A reason written on a cell that holds a value is kept in `fieldErrors` but not
  shown; only blank claims show it.
- The only UI changes are the header's label and tone, the evidence-state
  attribute and the text shown in place of a blank value; the in-app agent
  experience is unchanged.

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/investigationSurface.test.tsx` renders the report for six
blank-field shapes ("does not read the header as ready while a research field
is …"), a sheet with a reported gap, a failed search and a reasonless review
("tells a reported gap apart from a failed search …", including the downloaded
JSON), two sheets where another company is unfinished ("does not recommend export
while another company has …"), and a fully supported sheet that stays green. All
but the last fail on the code before this change. `tests/investigationMode.test.ts`
("reads reported research gaps and formatted blank cells as blank …") checks that
the reason written through the production write tool reaches the dataset, the
claims and the cards.

## 2026-12-04 — Read blank cells as blank and keep reported gaps as claims to review

Investigation Mode read any cell stored as `{ value: null, ... }` as the JSON
text of the whole object. Two production writes leave cells in that shape: the
research agent reporting that it could not support a value (`status: "gap"`, as
its prompt tells it to), and the agent formatting a cell that does not exist yet,
such as a new row's company cell (a style-only `write_locked_cell`, for example
at an analyst's request; on a research cell the app created empty it stores `""`,
which already read as blank). The research
pack then held claims whose value was JSON, the teaching case asked "What source
supports …" instead of "What evidence resolves …", and a row whose only cell was
a formatted blank company cell was investigated as a company named after that
JSON.

Such cells now read as blank. A field counts as reported when it has a value or
when its cell status is `gap`, `failed` or `needs_review`. A reported blank field
stays in the pack as a claim with an empty value that needs review (the teaching
case shows it as a blank card held for review), keeps its row
in the dataset, and counts as researched when it carries fresh verified evidence
on a row whose status is `complete` (an aged verified source plans a refresh).
Gaps written as an empty string, which main left out, now follow the same rule.
Any other blank cell (formatted, or with status `running`, `empty`, `stale` or
`complete`) is simply missing. The teaching case no longer lets blank claims
choose its anchor company.

Other effects:

- A populated row whose company cell is blank but formatted now blocks the
  workspace as a row without a company. So does a row with no company whose only
  content, apart from its status or last-researched date, is a gap written as an
  empty string; main dropped that row, while a gap written as `null` already
  blocked on main.
- The reason the agent gave for a gap or failure (`error`) is no longer shown
  anywhere. On main it appeared only as part of the JSON text (in the claim value,
  and in the dataset fields of the downloaded research pack); a gap and a failure
  now look the same in the report (an empty value that needs review).
- The header's evidence wording counts claims only, so a research field with no
  claim does not count against it. On main, a formatted blank or
  a blank `running`, `empty` or `stale` cell made a JSON claim that needed
  review, so the header read "evidence partial" or "review pending"; such a cell
  now reads like any empty cell, so the header can read "evidence supported". A
  blank `complete` cell with a verified source read "Evidence complete" on main
  and now leaves the plan ready to research it. The header and the reason text
  are left for a separate change.
- A result written with no value at all has no `value` key once Convex stores it,
  so it still reads as JSON text; that is left for a separate change.
- For most sheets holding such cells the dataset version, plan digest and claim
  ids change (a gap written as `""` without a verified source, on a row that has
  a company, changes only the research pack), so the frontend and Convex should
  be deployed together.

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/investigationMode.test.ts`: "reads reported research gaps
and formatted blank cells as blank …", "keeps every unresolved research outcome
on review and does not let blank claims move the teaching case's anchor" and
"treats a reported blank backed by a verified source as researched, keeps one
without a source open, and never counts a blank result as a finding" write cells
through the production write tools or store cell payloads directly, and fail on
the code before this change.

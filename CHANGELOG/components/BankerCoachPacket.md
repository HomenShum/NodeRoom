# BankerCoachPacket

## 2026-12-05 — Quote runway months only from the packet company's own row, and not when its runway cell marks the figure as a gap

The coach packet's runway cue tells the banker "<company> has N months of
runway" on the coach panel's Coach tab and in Today's Brief. Under 9 months it
is a "Financing timing risk" asking for current cash, burn, pipeline and
financing timing; from 9 up to 18 months a "Fundraise window watch" asking to
confirm milestone dates; at 18 months or more there is no runway cue. The
company is the packet's company, but N came from the first row of the room's
runway sheet (the first artifact whose title contains "runway" or "milestone")
whose runway text gave a figure in months, whichever company that row was about.
So in the demo room, where CardioNova's runway is still a gap, once the agent
sourced Pulley's runway (7.5 months) the cue read "CardioNova has 7.5 months of
runway" as a financing risk CardioNova was never shown to have. A banker's
uploaded portfolio runway sheet, with CardioNova unknown and Pulley at 16
months, gave a watch reading "CardioNova has 16.0 months of runway". And a
runway cell reading "Unknown - deck claims 14 months, burn not sourced", a gap
on the packet's own runway chart (its Review tab), produced "CardioNova has 14.0
months of runway".

The cue now takes the first runway figure in the packet company's own rows, by
the claim's rule: the row's `company` cell, or uploaded "Company Name" cell,
equals the packet's company exactly (same spelling and capitalisation) after
trimming spaces, so a "CardioNova Europe" row is not CardioNova's. It quotes
that figure unless the runway cell itself says the figure is not established:
its text opens with "Gap" or "Unknown" and then a colon, a dash, or a hyphen
after a space, as the app's own placeholders do ("Gap: needs sourced cash and
burn" on the demo runway sheet, "Unknown - verify from source" for funding in a
new room), or the agent reported the runway cell as a gap or failed. Then the cue says nothing, rather
than quoting a later row for the same company, which may be an older snapshot
or another scenario. So:

- A runway the agent computed without a verified source is quoted, as before,
  whatever the status cell says: on track, needs review, the seeded
  "needs_evidence", the word needs_review the write tool stores when the agent
  reports a status complete with only its search notes behind it, or a gap the
  agent reported there. The chart may show such a row as a gap because of its
  status; the review update then asks "Which companies have sourced cash
  balance, burn, and milestone timing?", as before.
- Words later in the runway text do not count. "5.0 months at current burn;
  needs a bridge round, funding gap: $2M, pipeline unknown - CRM export pending"
  is still a financing timing risk at 5.0 months, and the agent's computed
  headline for a company whose name contains one of those words ("Agape Health
  runway: 6.3 months at $240k/mo burn; …", "Gap Inc. runway: …", "Gap-Bridge
  Bio runway: …") is quoted, as before, unless the name itself opens like a
  placeholder ("GAP: Group Health runway: …").
- A runway sheet with no company column, in a room whose `company` column names
  the packet's company, is no longer quoted: its rows cannot be tied to that
  company (as for the claim). Before, its first figure was quoted, right for a
  sheet about that company and wrong for one about another.
- With no `company` column anywhere, the packet reads "Selected company" and
  quotes the first figure, as before, except that it now says nothing when that
  figure is marked as a gap (it was quoted before). That includes a room whose
  only company column is an uploaded "Company Name": the figure is the first one
  in the sheet, whichever company it belongs to.

So a missing runway cue does not mean 18 months or more: the runway sheet may
give no figure at all (as before), none in a row tied to the packet's company,
or a figure marked as a gap. The runway chart on the Review tab still lists
every row.

The runway chart now also labels rows of an uploaded sheet with a "Company
Name" column by that name; it showed the row id ("u1") before.

Not changed here: evidence cards still come from the whole room, up to ten of
them (the trace lens looks up the card for the cell the banker points at among
them). Readiness ("client ready"), the
weak-evidence cue and the review update's evidence count still count every
company's cards as the packet company's; that is the next change. The packet's
company is still read only from a `company` column, not "Company Name". Only
the first runway-titled artifact is read. The chart still marks a row as a gap
when its runway or status text contains "gap", "unknown" or "needs" anywhere,
even inside a word ("Agape", "Singapore") or in a note about financing ("needs a
bridge round"). A row with no figure is still passed over, so a later row's
figure for the same company can be quoted, for example an older snapshot below
a "Gap: burn changed after layoffs" row. Doubt written any other way is still
quoted as stated: "Unknown (deck says 14 months)", "Unknown-deck says 14
months" (no space before the hyphen), "Runway unknown - deck claims 14 months",
"~8 months?", "8 months (deck, unverified)". A range such as "12-18 months" or "8-10 months" is still read as a
negative figure, so the cue says "<company> has -18.0 months of runway" as a
financing timing risk.

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/bankerCoachPacket.test.ts`, "quotes runway months only from
the packet company's own row, and not when its runway cell marks the figure as
a gap": writes runway and status cells through the production write tools on
the demo room (Pulley's runway; CardioNova's deck claim, also opening "GAP –",
"unknown:", "Gap —" and "Unknown  -deck"; a computed runway with
the seeded status left alone, then with a status the tool stores as
needs_review, a banker's "on track" and a reported status gap; the runway
reported as gap and as failed; a computed runway followed by notes on the
financing need); builds an uploaded portfolio runway sheet; parses a runway
export with a "Company Name" header (FluxNova and CardioNova Europe listed
before CardioNova) in a room whose research sheet names CardioNova and in a
room with no `company` column; uploads a runway sheet with no company column
beside that research sheet; uploads a scenario sheet whose first figure opens
with "Gap:", in a room with no company column; and writes the agent's computed
headline (`computeRunway`) for Agape Health, Singapore MedTech, Gap Inc.,
Gap-Bridge Bio and Unknown Worlds. It fails on the previous code. Twenty-seven
broken versions of the rule (listed in the commit message), run with a one-off
script not kept in the repo, each fail it. The six in-memory seeded rooms
render the identical packet before and after; five have
no runway sheet and the demo room's two runway rows are gaps, so that
comparison shows only that nothing else moved.

## 2026-12-04 — Read formatted and reported-gap cells as their values, keep the claim on the packet's company, and let a reported runway status only make a row worse

A banker preparing a company review reads the coach packet in the coach panel,
Today's Brief, the trace surface and the trace lens. When the agent formatted a
cell (cash as currency, a highlighted milestones cell) or reported that it could
not find a value (a summary or burn cell stored as
`{ value: null, status: "gap", error, evidence }`), the packet showed the stored
cell as JSON text, for example a burn of `{"value":null,"status":"gap",...}`
instead of "Unknown", in the runway preview, in the claim, and in the talk track
built from that claim. Cause: the packet's cell reader
(`src/ui/bankerCoachPacket.ts`) treated an object as a cell only when it carried
a status, evidence, confidence, formula or normalized value, and fell back to
the whole object when the value was `null` (`?? value`). It now reads the value
of any stored object with a `value` key, as the mobile app's room view
(`MobileAppLive.tsx`) already does. A formatted figure shows as the bare number
(cash `1500000`), as the sheet grid shows it; number formats apply only on Excel
export.

Reading gaps as blank would have made three older behaviours worse, so each
changed with it:

- **The claim stays on the packet's company.** The packet's company is the
  first name in a `company` column (a company cell the agent reported as a gap,
  with no name, is skipped; the previous code used its JSON as the name). The
  claim was the first summary anywhere in
  the room, so with that company's own summary blank, the brief showed another
  company's summary under its name (in the local demo room, with CardioNova's
  summary cleared: "CardioNova — FluxNova has sourced product…"). It now comes
  only from rows whose `company` cell, or uploaded "Company Name" cell, names
  the packet's company exactly, after trimming spaces (a "Nova" or "CardioNova
  Europe" row is not CardioNova's): its summary, then its recent signal, then its runway
  milestones, wherever those rows sit in the room. When no `company` cell names
  a company (including a room whose only company column is an uploaded
  "Company Name"), the packet reads "Selected company" and the first finding
  anywhere is used, as before.
- **Room notes no longer stand in for a named company.** Previously, when no
  sheet row had a finding, the claim was the first room note longer than 20
  characters, cut to 220, which could be about another company (a call note on
  FluxNova under CardioNova's name). A note's text cannot be tied to one company:
  it may name several, name one only in passing, or contain the name inside
  another word ("Dex" in "Index"). So once a `company` cell names the packet's
  company, the claim is the placeholder "Diligence packet pending source
  verification, runway assumptions, and review handoff." Otherwise the room
  still leads with its first note, as before. Visible in the seeded UpScaleX
  portfolio room: its brief read "MAI Agents — Start here Your UpScaleX
  portfolio as a living graph…" and now reads the placeholder. For the other
  in-memory seeded rooms (demo, scale, BankerToolBench, SMB lending and
  HackwithBay) the whole packet is identical before and after.
- **A reported runway status can only make a row worse.** A row's status
  ("gap", "needs review" or "verified" on the runway chart) is read from its
  runway and status text: "gap", "unknown" or "needs" in either makes a gap,
  and "review" in the status makes it needs review. That rule is unchanged, but
  the text is now the cell's value rather than its JSON. On the previous code a
  status the agent reported counted only through that JSON when the report had
  no value (a blank report: `value: null`): a blank gap or needs_review report
  read gap, while a blank running, empty or failed report usually read verified
  (gap only if its error or evidence text happened to contain one of those
  words, needs review if a status-cell report's text contained "review"). Now a
  report on the runway or status cell (a stored cell carrying a status or an
  `error`) can only make the row worse: gap or failed, or an error with a blank
  value, makes it a gap; needs_review or running, an error alongside a value, or
  no value at all makes it at least needs review. A reported complete or empty
  with a value adds nothing, because upload parsers stamp every parsed cell with
  one of them, store a blank cell as an empty string rather than no value, and
  never set an error. So a status the agent reported complete with only its own
  notes, which the write tool stores as needs_review with the value kept ("on
  track"), and a runway it computed without a verified source now read needs
  review instead of verified, and a blank failed report, or a blank report that
  says why it has no value, reads gap. Some reports now read needs review where
  the previous code read gap: a blank running, empty or needs_review report on
  the status cell that gives no reason, or one reported complete (which the
  tool stores as needs_review); a blank needs_review report, including one
  reported complete, always read gap, from the word in its own JSON, and the
  others only when their notes happened to say "needs", "unknown" or "gap". So
  does a value written with an error whose text named a gap. The sourcing
  question below is asked for all of them. An empty report on the status cell
  whose value is an empty string reads like a blank cell, verified when the
  runway reads clean, as before: it cannot be told apart from an uploaded blank
  cell. (Its value may also be the status word "empty", which reads from its
  text like any status that names no gap, as before.) Words outside the value
  no longer count: a cell written as an object
  whose notes sit in other keys (for example `{ value: null, evidence }` with no
  status) reads from its value alone, and can read verified where the previous
  code read gap from those words. Text that admits a gap ("Unknown", "Gap: burn
  not stated") stays a gap whatever was reported, and a status the tool stored
  as the word needs_review reads gap from its text, as the same word typed by
  hand does. The review update's open question "Which companies have sourced
  cash balance, burn, and milestone timing?" is asked for gap rows, as before,
  and now also when a runway or status cell holds a report that needs review.
  Any runway cell whose value is blank now reads gap ("Gap: runway not
  computed"). Some of these read verified on the previous code, with the cell's
  JSON as the runway text: a style-only write on an empty runway cell, or a
  running, empty or failed report with no value on the runway cell whose notes
  or error contained none of "gap", "unknown" or "needs".

Not changed here: in a room on the in-memory engine (the local and demo rooms,
not Convex), the review update's "Material changes" copies trace summaries that
still show a written cell as JSON (`fmt` in `src/engine/roomEngine.ts`); Convex
traces show the value. The packet does not show a gap's error text (why the
value could not be sourced). Evidence cards, and the runway months quoted in the
runway cue, are not yet limited to the packet company's rows. A status typed
into the status cell is read from its text as before, so "Reviewed" still shows
needs review. The row status and the sourcing question ignore the cash, burn
and milestones cells, as before: a row whose runway and status read clean shows
verified, and is not asked about, even while its cash or burn is Unknown or any
of the three is reported as a gap.
A formula cell whose cached result is an error (stored as
`{ value: { error: "#DIV/0!" }, formula }`) still shows as JSON text and reads
verified, as before. No grid action accepts a figure the agent reported as
needs review: in the desktop grid the banker clears it by editing the cell to
different text (the grid does not save a retyped identical value).

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/bankerCoachPacket.test.ts`, seven new scenario tests. Three
write cells through the production write tools on the demo room; one of them
also types the banker's confirmations as grid edits, stores two runway values
(a figure and a gap note) as complete with upload evidence (the shape a
verified write takes; the in-memory tools have no receipt to verify against),
and re-stores a report in the shape Convex keeps (no `error` key). Three build
small rooms from stored cells (call notes, a sheet without a company column,
and a runway sheet with no findings; another company's rows listed first, names
that contain or sit inside the company's name, a highlighted company cell, a
company cell reported as a gap, and research exports parsed from CSV text with
a space after each comma, one with a "Company Name" header added to the room
and one with a "Company" header in a room of its own; no company column at all,
including a room holding only an uploaded export with a "Company Name"
header). One, "reads an uploaded runway
sheet from its text, as before", builds a runway sheet with the upload parser.
The first six fail on the previous code; the upload test passes on it and keeps
the new runway rule from changing how uploaded runway rows read. The
seeded-room comparison and the broken-version runs listed in the commit message
were one-off scripts, not kept in the repo.

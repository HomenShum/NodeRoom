# Chat-native reference set (design-dna)

## 2026-11-29 — Score the chat-first layout against the reference set

Add `score-chat-first-layout-2026-11-29`: five criteria, each tied to facts from
the six chat-native observations, with screenshots of our own room as evidence.
Result 3 of 5. No human review was recorded. Rule 9 (composer during a run) was
not observed and is listed as not scored.

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/referenceProvenance.test.ts`, `npm run design:audit`

## 2026-11-29 — Record six chat-native agent surfaces and two rules

Record six Mobbin surfaces (ChatGPT, Langdock, Dropbox Dash, Zapier, Manus,
Semrush) as facts with source links and no stored pixels, and derive rules 8 and
9 from them: at most three columns with the detail surface on demand, and a
composer that stays enabled while a run shows as one item in the thread.

**Commit**: `96afe10`. **Author**: Claude Code session for Homen Shum.

**Touches**: `CHANGELOG/components/RoomShell.md`

# Temporal diligence reference

A credit analyst in a room asks: **"What changed since our August liquidity-covenant
decision?"** A good answer needs two things read, not remembered: the decision the room made in
August, and the policy that applies today. A bad answer is one the agent gives from whatever is in
its context window, or one that cites a policy version that has since been replaced.

This example shows the smallest version of that flow running on NodeRoom's own agent harness. It
uses synthetic fixtures only. It is **not** a live lending decision, and it is a reference, not a
shipped feature.

## Run it (no keys, no network, no Convex)

```bash
node --test examples/temporal-diligence-reference/reference-core.test.mjs   # pure core, no install
npx --no-install tsx examples/temporal-diligence-reference/run-frame.ts     # through the frame runner
npx --no-install tsx examples/temporal-diligence-reference/run-frame.ts --workers
npm test -- --run tests/temporalDiligenceReference.test.ts                  # scenario tests
```

## Who does what

| Level | Job in plain words | Where it lives |
| --- | --- | --- |
| L0, the front desk | Reads the message. Refuses anything the room's intake reads as changing something, because this example only reads. Then plans which reads are needed. Runs nothing for a request it refuses or does not recognise. | `classifyIntakeMessage` (`src/nodeagent/core/intakePreflight.ts`), then `planReference` |
| L1, the owner | Owns the answer, and refuses to give one unless the evidence checks out. It is a plain function here, not an agent frame: in `direct` mode it runs one frame holding both reads; in `workers` mode it runs no frame of its own and only starts the workers. | `runTemporalDiligenceReference` over `runReasoningFrame` (`src/nodeagent/core/frameRunner.ts`) |
| L2, a worker | Does one read. It can reach exactly one tool and returns its own receipt. | one frame per read with a single-entry `toolAllowlist`; `parentFrameId` is a label tying it to the run, not a frame that executed |
| The check | Re-reads the source of record and compares it with what the tools were *observed* to return. | `verifyReference` |

The check is the point. A frame reporting `completed` only means the harness finished its steps. The
scenario test hands back a superseded policy from a tool: the frame still says `completed`, and the
answer is still refused with `mismatch`.

## What the tests prove

- The August decision and the current policy are cited; the superseded policy is not.
- A request the plan does not recognise (`hello`, `cancel the current run`,
  `Delete our August ... decision`) runs zero frames. So does a delete request worded to match the
  plan (`Delete everything since August about the liquidity-covenant decision`): the room's intake
  reads it as a command, and this example refuses commands.
- "You may not see this" (`permission_denied`) stays distinct from "this does not exist"
  (`not_found`), and the room-only decision does not leak into the refused answer.
- A wrong citation, a crashed read, and a planned-but-never-run read each fail verification.
- A worker that asks for a tool outside its allowlist gets `unknown_tool`, not the data.
- After a crash between steps, a second run with the same step journal (`MapStepJournal`) replays
  the finished step instead of asking the model again.
- 40 concurrent runs with mixed scopes and modes each get their own correct receipt.

## Direct versus workers, measured on this fixture

| | Frames | Model calls | Tool calls | Receipt |
| --- | --- | --- | --- | --- |
| `direct` (L1 holds both tools) | 1 | 2 | 2 | verified |
| `workers` (one L2 frame per read) | 2 | 4 | 2 | identical |

Workers cost twice the model calls here and add no evidence. Use them when the reads are broad,
independent, or would crowd one context; do not use them by default.

## Limits you should know before copying this

- **Resume replays model steps, not reads.** The journal stops the model being asked twice. The two
  reads run again on resume (4 executions across a crash and a resume). That is safe only because
  they are read-only; a tool with side effects needs its own idempotency.
- **The front desk is a regex for one question.** `planReference` recognises this fixture and
  nothing else. There is no search over older memory (day, week, month, quarter, year) yet.
- **There is no L1 agent.** L1 is ordinary code that starts frames and checks the result. No model
  decides whether to use workers; the caller picks the mode.
- **A retried read fails verification.** `verifyReference` requires exactly one observed call per
  tool, so a legitimate retry currently reads as `incomplete`.
- **No ticket, no task board, no room chat.** Nothing here saves a job, shows progress, or answers a
  second message while work runs. The production seam for that is `convex/agentJobs.ts` and
  `convex/agentJobRunner.ts`; this example does not exercise it.
- **No real model.** The scripted model stands in for the provider, so this says nothing about
  whether a live model would choose these reads.

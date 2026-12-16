# NodeRoom composer · T3 interaction contract

Reference observed directly in the public [T3 Chat](https://t3.chat/) on December 15, 2026.
The composer keeps a left model trigger with current model and cost, followed by separate speed,
Search and Attach controls; Send is at the right. The model picker opens above and aligns to the
trigger, autofocuses its own search, includes provider/favorite navigation and a filter, and
selecting a model closes the popup, updates the trigger, and returns focus to the draft.
The public T3 view also exposed locked models, a paid upgrade, per-model details, and provider-
dependent speed/effort. No sign-in was needed to inspect the public picker.

## Production candidate
- Existing NodeRoom composer now puts the model and run budget on the left, with Context and Attach
  in the same row. Existing upload, references, IME, Queue/Redirect and Stop behavior are retained.
- Desktop and the live mobile room use the same anchored chooser with autofocus, provider rail,
  favorites, a free filter, readable model labels, catalog prices, and current selection. Choose a
  model to close the picker and return to the draft. Private mobile asks still use the private
  agent's existing server-managed route.
- The selected catalog ID is passed through the existing public NodeAgent request. Desktop **Run
  budget** maps Quick to three workflow attempts; Standard keeps the server default. It does not set
  provider-specific reasoning effort. Account and room policy remain enforced by the existing server.
  The catalog is not a guarantee of a connected account or provider health.
- No paid upgrade funnel, invented tier locks, provider-effort control or local SQLite demo service
  in the deployment. The model-selection and mobile-routing tests prove real request construction,
  not a live provider result.

## Release verification
Run the composer, mobile routing and shell tests, TypeScript checks, then the repository CI and preview
gates. Verify the intended Vercel project and exact commit, and validate the hosted room and resulting
provider receipt before claiming live dispatch. Compare the production HTML commit and smoke result
before reporting successful promotion.

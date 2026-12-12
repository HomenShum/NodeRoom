# ExcelJS dependency hardening

## Decision

Keep the public `exceljs@4.4.0` API and harden its two ZIP dependency paths
without changing the workbook contract:

- `archiver` -> `@excel.js/archiver@0.0.5`
- ExcelJS reader -> local `@noderoom/exceljs-zip-reader@1.0.0` -> official
  [`unzipper@0.12.5`](https://github.com/advisories/GHSA-2756-j7rr-9464)

The writer remains the ExcelJS-compatible package published from
[`excel-js/excel-js`](https://github.com/excel-js/excel-js). ExcelJS only needs
`unzipper.Parse({ forceStream: true })`. The patched parser no longer depends on
`fstream`, so the old guard would no longer prevent extraction. The local reader
now exposes only `Parse` on a frozen object. Neither `Open` nor `Extract` is
available to ExcelJS.

The root `unzipper` file dependency anchors the `$unzipper` override. The reader
pins the upstream package under its real npm name so the lockfile records the
registry URL and integrity and npm can audit the parser. Verify each layer
with `npm ls exceljs unzipper --omit=dev` after a clean install.

## Original dependency paths

The July 2026 `brace-expansion` denial-of-service advisory affected every
release through `5.0.7`. ExcelJS 4.4.0 reached vulnerable legacy releases over
two independent production paths:

```text
exceljs -> archiver -> archiver-utils/readdir-glob -> glob/minimatch -> brace-expansion
exceljs -> unzipper -> fstream -> rimraf -> glob/minimatch -> brace-expansion
```

The same release gate also found three critical Auth.js advisories because the
application pinned `@auth/core@0.41.1`; the patched compatible version is
`0.41.3`. NodeRoom's custom email-provider normalizer also validated before
Unicode canonicalization, so it now applies bounded NFKC normalization before
checking the one-`@` address shape. This closes the application-specific form of
the Auth.js homoglyph advisory instead of relying on the dependency bump alone.

The clean-lock verification also surfaced newer high-severity advisories in the
development graph. The lock now selects `fast-uri@3.1.4`,
`postcss@8.5.24`, and its compatible `nanoid@3.3.16` transitive without changing
the declared dependency ranges.

## Compatibility considerations

- `npm audit fix --force` proposed downgrading ExcelJS to 4.1.1 and did not
  provide a compatibility argument.
- Overriding only `brace-expansion` is unsafe because legacy Minimatch expects a
  callable CommonJS export, while patched brace-expansion 5 exposes `expand` as
  a named export.
- Overriding ExcelJS to `archiver@8` is not compatible: ExcelJS expects a
  callable CommonJS factory and passes its legacy `StreamBuf`, which Archiver 8
  rejects.
- Changes in ZIP entry ordering can affect shared-string caching. Keep the
  sustained streaming check when updating the parser.
- The initially evaluated `@excel.js/unzipper@0.0.2` preserves the API shape but
  provides no reliability advantage. Stress diagnostics reproduced ExcelJS
  4.4's existing short-archive shared-string timing race with the original,
  scoped, and current `0.12` parser implementations. NodeRoom's application
  paths use `Workbook.xlsx.load/readFile`, not `WorkbookReader`, so the gate
  exercises the real application reader concurrently and retains one sustained
  `WorkbookReader` round trip to protect the dependency contract.
- Exposing the full upstream package to ExcelJS would restore unused filesystem
  operations. The compatibility test verifies the exact public export list.

## Verification

Run:

```powershell
npm ci
npm audit --audit-level=moderate
npm audit --omit=dev --audit-level=moderate
npm test -- --run tests/authEmailVerification.test.ts
npm test -- --run tests/exceljsDependencyCompatibility.test.ts tests/artifactXlsxExport.test.ts tests/spreadsheetParser.test.ts
npm run floor
npm run prod:gate
```

`tests/exceljsDependencyCompatibility.test.ts` protects the non-obvious
compatibility boundary with a 1,024-row streaming write/read, 16 waves of four
concurrent writers loaded through NodeRoom's application reader, truncated-input
failure, exact package-resolution checks, and a fail-closed extraction
assertion.

## Primary advisories

- [Auth.js malformed Bearer handling](https://github.com/advisories/GHSA-xmf8-cvqr-rfgj)
- [Auth.js email normalization](https://github.com/advisories/GHSA-7rqj-j65f-68wh)
- [Auth.js provider-bound OAuth cookies](https://github.com/advisories/GHSA-x445-f3h2-j279)
- [brace-expansion denial of service](https://github.com/advisories/GHSA-mh99-v99m-4gvg)
- [fast-uri host confusion](https://github.com/advisories/GHSA-v2hh-gcrm-f6hx)
- [fast-uri IDN canonicalization](https://github.com/advisories/GHSA-4c8g-83qw-93j6)
- [PostCSS source-map path traversal](https://github.com/advisories/GHSA-r28c-9q8g-f849)

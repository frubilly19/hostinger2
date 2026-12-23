# Validation of the Hostinger migration

## Passed

Validated with Node.js 22.24.0 (the Hostinger target) and Node.js 24.24.0.

- Clean dependency installation with npm ci; no third-party runtime packages required.
- Build succeeds without .openai/hosting.json or Cloudflare deployment metadata.
- All 13 original check scripts passed, including original SQLite-backed API tests and UI/import/authentication fixtures.
- Four Hostinger tests passed: HTTP startup with missing credentials; registered SQL coverage and parameter validation; HTML upstream response handling; full HTTP account/upload/download/audit/admin workflow through the new HTTPS storage adapter.
- SUPABASE_SETUP.sql executed in a local PostgreSQL engine (PGlite), including the actual PL/pgSQL RPC function. Setup ran twice without deleting data or failing.
- The full integration workflow passed against that PostgreSQL engine with simulated Supabase HTTPS endpoints. Tested account/file/report isolation, SQL-injection-shaped filename input, audit quota, saved-draft reuse, report storage, rules review, human-review requests, and private-bucket checks.
- Database RPC execution was denied for anon/authenticated roles and allowed for service_role in PostgreSQL tests.
- Every one of the original 30 frontend and asset files is byte-for-byte unchanged. Original server business-logic files are also unchanged.
- Hosted ChatGPT identity headers are stripped at the Node boundary. Supabase Auth is required for public account/report endpoints.
- File downloads retain attachment responses, while JSON endpoints receive readable JSON failures rather than HTML parsing errors.

## Not yet verified live

No private credentials were supplied. Live Supabase Auth/email delivery, Storage permissions/API behaviour, OpenAI key/model access and Hostinger process settings must be verified in the user's account. No browser rendering session or production DNS change was performed. Local database checks do not replace a live hosted integration test.

Historical Cloudflare database rows, saved reports and uploaded objects were not transferred. Existing Supabase adpilot_hostinger tables are retained by the SQL setup. Browser-saved drafts are tied to the original browser origin.

## Reproduce

npm ci
npm run build
npm test
npm run test:hostinger

The default Hostinger test uses SQLite behind a simulated HTTPS service. To additionally exercise the real PostgreSQL setup/function, install @electric-sql/pglite in a separate validation environment and run:

HOSTINGER_PGLITE_MODULE=/absolute/path/to/pglite/dist/index.js node --test scripts/hostinger.test.mjs

PGlite is a validation tool, not a production dependency and is not included in the deployment ZIP.

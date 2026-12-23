# Adspilot Studio — clean Hostinger edition

This is the original working ChatGPT export adapted for Hostinger Node.js. The files under src/ (pages, styling, logos, tutorials, browser logic) are unchanged. The original audit engine, login forms, admin controls and report logic are retained.

## 1. Prepare Supabase once

Use your existing Supabase project. Open SUPABASE_SETUP.sql in a text editor, copy its CONTENTS into Supabase SQL Editor and click Run. Do not enter the filename alone. It adds a fixed-query API and a private adpilot_hostinger schema. It can be rerun and preserves the existing tables from the earlier storage patch. Do not add this private schema to exposed Data API schemas. The RPC function in public is callable only by the server's service_role.

The private adpilot-private file bucket is created automatically on first use. If a bucket of that name already exists, it must be private. No public file policies are needed.

## 2. Upload this complete project

Prefer a NEW private GitHub repository so earlier experimental files cannot interfere. Upload ALL extracted contents at the repository root, not the ZIP and not an extra enclosing folder. package.json, scripts/, server/, src/ and SUPABASE_SETUP.sql should appear directly at the top level. Connect that repository/branch to your existing Hostinger Node.js application.

There is no need to manually edit any of the included code or install additional packages.

## 3. Hostinger settings

| Setting | Value |
| --- | --- |
| Framework | Other |
| Runtime | Node.js |
| Node version | 22.x |
| Root directory | ./ |
| Package manager | npm |
| Build command | npm run build |
| Output directory | Leave blank |
| Entry file | scripts/dev.mjs |
| Start command, if offered instead of entry file | npm start |

Never select src/app.js as the entry: it is browser code. Do not manually set PORT; the app uses the port supplied by Hostinger. Keep all source folders in the deployed app, not only dist/.

## 4. Hostinger environment variables

Required:

| Key | Value |
| --- | --- |
| SUPABASE_URL | Existing project's https://PROJECT-REF.supabase.co URL; no trailing slash |
| SUPABASE_PUBLISHABLE_KEY | Same project's publishable key used for sign-in |
| SUPABASE_SERVICE_ROLE_KEY | Same project's legacy service_role key; backend only |

Recommended:

| Key | Value |
| --- | --- |
| ADPILOT_ADMIN_EMAIL | Your existing admin email address |
| PUBLIC_ORIGIN | Exact HTTPS address visitors use, e.g. https://your-preview.hostingersite.com; no path |

Optional:

- SUPABASE_STORAGE_BUCKET: adpilot-private (the default).
- OPENAI_API_KEY and OPENAI_MODEL: provide both if enabling AI from environment settings. Use an actual model available to your API account. Without AI configuration, deterministic auditing still works.
- ADPILOT_INTEGRATION_KEY: only needed to save encrypted OpenAI credentials through the admin page; exactly 64 hexadecimal characters. For a fresh provider_settings table, generate a fresh random value locally using: node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))". Store it as a Hostinger secret. If existing provider_settings records contain saved encrypted keys, keep the same wrapping key or re-enter the OpenAI key; a new wrapping key cannot decrypt historical ciphertext.

DATABASE_URL, SUPABASE_DB_CA_CERT, postgres and a custom database TLS certificate are NOT used by this edition. Remove old DATABASE_URL and SUPABASE_DB_CA_CERT rows to avoid confusion. Do not set NODE_TLS_REJECT_UNAUTHORIZED=0; standard HTTPS certificate verification stays enabled.

Keep credentials out of GitHub. .env.example contains names only. Do not upload a real .env file. The service_role key is separate from the publishable key and is never sent to browsers.

## 5. Deploy and verify

Save variables and deploy the latest commit. Logs should include:

Adspilot Hostinger HTTPS-storage edition listening on port ...

Visit the temporary HTTPS address. Then test:

1. Homepage and navigation.
2. Sign-in with an existing confirmed Supabase user. In Supabase Authentication, keep Email enabled and add the preview origin to allowed redirect URLs for confirmation/recovery (the app uses /?auth=confirm and /?auth=recovery).
3. My account, a small CSV/XLSX upload and its download.
4. A new audit, reopening its report, and a human review request.
5. A second account must not access the first account's file/report URLs.
6. Admin login and rule controls. Once signed in as admin, /api/admin/hosting-health checks both database access and the private bucket.

/healthz checks that the Node server is running; it does NOT prove Supabase storage is ready. Missing credentials produce readable JSON API errors while the homepage still loads.

Only point adspillotstudio.com to Hostinger after the preview works. Update PUBLIC_ORIGIN and Supabase redirect URLs when changing the domain. Do not change DNS during initial testing.

## Existing data

Existing Supabase Auth users are retained. Earlier Supabase tables in adpilot_hostinger are retained. Historical Cloudflare D1 rows and R2 files remain on the old host and are NOT copied by this package. Browser-saved drafts also belong to their original website origin and do not automatically move to the Hostinger preview address.

## Verification and limits

See VALIDATION.md. Tests use local database engines and simulated external Auth/Storage responses. Actual Supabase credentials, email delivery, OpenAI billing/model access, Hostinger process configuration and custom-domain routing still require checks on your account. No claim is made that an untested external deployment is guaranteed error-free.

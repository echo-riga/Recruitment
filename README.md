# RDFS — Agency recruitment workspace

Next.js App Router, React Material UI (MUI), TypeScript, Drizzle ORM, and Neon PostgreSQL. The interface is designed for tablets and PCs, with large text, touch-friendly controls, and two pages. This is an agency recruitment tool; it does not integrate with Pru Life UK's internal systems.

## Run locally

Requires Node.js 20.9 or newer. On Windows PowerShell use `npm.cmd` if script execution policies block `npm`.

```sh
npm install
npm run dev
```

Open http://localhost:3000. With no `DATABASE_URL`, the application runs in clearly marked **demo mode**, using synthetic records stored in this browser's localStorage. No real authentication is claimed in demo mode. Clearing browser storage resets the demo. Do not use demo mode for confidential candidate data.

## Features

- A fixed floating menu in the top-left switches between Dashboard, Candidates, Clients, and Settings.
- Dashboard contains only four statistics: total candidates, licensed advisors, in progress, and passed examination.
- Candidates contains one searchable, paginated table, ordered by name, with 10/25/50 rows per page.
- Clients contains a separate searchable, filterable, paginated contact list: name, email, phone, address, and notes. Filters can match all or any selected fields. Add, view, edit, and delete use dialogs. More actions provides Excel/CSV import with mapping and review, plus export of all matching clients. Possible duplicates and invalid rows are skipped, and updates require a matching name and email or phone. This initial contact schema can be expanded once the agency supplies its client requirements.
- Settings controls Messenger replies and Gmail application intake. Both the master switch and channel switches default to off. Gmail messages are screened and shown in an email review queue.
- Filters, candidate details, add/edit forms, and delete confirmation all use MUI dialogs. Table rows open the full record. The delete operation persists in both demo and live mode.
- Birth dates use the MUI X responsive date picker with year/month/day selection and future-date validation. Dropdowns use MUI select menus across candidate forms, filters, and spreadsheet mapping. Dates are stored as calendar dates (`YYYY-MM-DD`).
- Loading spinners stay inside the active buttons for sign-in, saves, deletions, imports, exports, and filters. Settings saves use a small inline indicator. No loading dialogs are shown. Clients/settings show inline loading states and retry controls on load failure. Requests time out after 30 seconds with a recovery message; pending changes disable their controls to prevent duplicate submissions.
- Eight recruitment filters, AND/OR matching, age range, individually removable criteria, clear all, and result counts.
- Missing exam/debriefing/status values remain Unknown. Birth date takes precedence over a supplied age.
- The Candidates **More actions** menu keeps spreadsheet features out of the main workflow. `.xlsx` and CSV imports use a dialog with worksheet selection, preview, editable column mapping, validation, duplicate/update review, and explicit confirmation.
- Conservative identity matching: names alone are withheld for manual review. Conflicting identities and multiple matches are withheld. Matching names plus email, phone, or birth date permit updates. Blank incoming fields and Unknown values do not erase existing values. Ambiguous records can be corrected and reimported or edited in the directory.
- Excel and CSV export of **all matching results**, including additional result search, independently of pagination. Exported formula-like strings are escaped.
- Import, update, deletion, and applied-filter activity is still stored for traceability. There is no separate history screen in the simplified interface.
- **Public demo access.** Anyone with the link can click Login to view, export, change, or delete shared records and manage settings. Use synthetic data only. Sessions expire after eight hours.

Excel processing uses SheetJS 0.20.3 from its official distribution (the npm registry copy is outdated). Legacy `.xls` is not supported; save as `.xlsx` or `.csv`. Imports are limited to 5 MB, 2,000 rows, and 100 columns. CSV must use comma separators and a header row. Use the downloadable template. ISO dates (`YYYY-MM-DD`) and explicit Passed/Failed, Yes/No, and supported status labels give the most reliable imports. Phone and email formatting should be consistent across files.

## Connect Neon

1. Create a Neon PostgreSQL project and copy its connection string.
2. Copy `.env.example` to `.env` and populate `DATABASE_URL`, and `SESSION_SECRET` (at least 32 random characters). Never prefix secrets with `NEXT_PUBLIC_`.
3. Run `npm run db:migrate` to apply the included migration.
4. Restart the app and click Login. The live database starts empty; synthetic demo records are never silently copied to it.

Drizzle uses Neon's HTTP driver and batches import writes with the import history event atomically. No filesystem or process memory is used for live persistence. Candidate reads and writes stay on the server. Real imports are revalidated against the database at confirmation time. Simultaneous imports or overlapping edits from multiple operators are not serialized; coordinate imports to avoid conflicting updates. All visitors share the same access.

## Deploy to Vercel

Import this repository into Vercel as a Next.js project, set the two environment variables above, and deploy. Apply migrations from a trusted local/CI environment before first use; migrations intentionally do not run during `next build`. Vercel supplies HTTPS and the application uses secure cookies in production. A missing `DATABASE_URL` produces the sample demo.

Before connecting real records or integrations, replace public login with individual authenticated accounts and restrict access to authorized staff.

## Checks

```sh
npm run typecheck
npm test
npm run build
```

`npm run db:generate` creates future migration files after schema changes. `npm run db:studio` opens the database browser.

For browser checks, run the app on port 3000, then `npm run test:browser`. The configuration uses installed Microsoft Edge in headless mode. Tests cover the two-page navigation, pagination, filters, candidate add/edit/view/delete dialogs, deletion persistence, imports, exports, API access restrictions, and PC/tablet viewport sizes with readable text and large controls. Drizzle Kit's development-only dependency chain currently reports moderate esbuild advisories, so do not expose its development tooling publicly.

## Candidate résumés

Apply the Drizzle migrations before deployment. In the Vercel project, open Storage, create a **Private** Blob store in Singapore, connect it to Production and redeploy. Keep its generated environment variables server-only. For local testing use a separate private store with a server-only BLOB_READ_WRITE_TOKEN.

In Candidates, save the candidate first, then use the Résumé column to upload one PDF or DOCX up to 5 MB. Signed-in staff can open PDFs, download either format, replace the file or remove it. Remove the file before deleting a candidate. Demo mode has no uploads. Files are excluded from exports. Messenger accepts an optional CV after consent and before confirmation. Temporary uploads expire after one day. If a replacement logs a cleanup warning, check the private store for unlinked files.

Messenger reads text from DOCX files and the first five pages of PDFs to suggest missing fields. Scans without text can still be attached. Typed answers take priority. Applicants can type **Remove CV** to detach a file before confirming. Only the confirmed application links to the private file in the Résumé column. Unconfirmed uploads expire after one day.

## Messenger test Page

1. Apply the migrations. Set the four server-only Facebook variables in `.env.example` on the deployment. To enable AI extraction, also set the server-only `GROQ_API_KEY`; optionally set `GROQ_MODEL` (default `openai/gpt-oss-20b`). Use Node 22 or newer for native WebSocket support. Redeploy after changing credentials.
2. In Meta Messenger API Settings, verify the public HTTPS URL ending in `/api/webhooks/facebook` with the same verify token. Subscribe the Page to `messages`, `messaging_postbacks`, and `message_echoes`. Disable overlapping Page auto-replies.
3. Enable both automation switches. Test only with synthetic applicant details from an app-role account. The settings badge checks that credentials exist, not whether Meta has accepted them.
4. Send Hi, choose Become an FA, and consent. Try sending “Age: 23, taga Pasig” and then “Name: Ana Cruz, BSIT graduate”. Answer one question at a time or send several details together. Choose **Review my details**, make corrections and tap **Yes, save it**. Refresh Candidates to see the saved record. Each confirmed save creates a separate candidate, including after reviewing a previous submission. Choose **Start over** to submit another application from the same account with a blank form. Stop, a human handoff, or a manual Page echo pauses responses until Menu.

The webhook checks signatures and the Page ID. Neon transactions serialize updates by Page and sender. Each conversation retains its latest 128 message IDs for deduplication, draft answers until confirmation, and a link to the candidate. Deleting the candidate removes its thread. Existing manually entered records are never matched by name. After consent, Groq guides intake replies and extracts details. The current message, draft, question and up to four recent intake exchanges are sent to Groq; those recent exchanges are stored in the thread. The API key stays on the server. Older conversations continue using local replies until they start over and agree to the updated consent. When Groq is unavailable or unconfigured, local replies and extraction are used. Consent, human handoff, review and saving remain controlled by the app. Applicants review the draft before saving. Check Groq's current free-tier limits and data policies before use. Before public use, review the consent text, retention and deletion processes with the agency and complete Meta review.

## Gmail application intake

**Access warning:** this workspace currently uses a shared login that anyone with the link can obtain. Do not connect a real mailbox until deployment access is restricted to authorized staff with individual accounts or equivalent access protection.

1. Apply database migrations, then enable the Gmail API in a Google Cloud project. Create an OAuth **Web application** client and add `https://YOUR-APP-HOST/api/gmail/callback` as an authorized redirect URI. Add the Gmail readonly scope (`https://www.googleapis.com/auth/gmail.readonly`) to the OAuth consent screen and add test users while the app is in testing.
2. Set `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `APP_URL`, `CRON_SECRET`, and `GROQ_API_KEY` as server-only environment variables. `APP_URL` must be the deployed HTTPS origin. Set a long random `CRON_SECRET`; Vercel sends it to the five-minute scheduled inbox sync. The callback can also be set explicitly with `GMAIL_REDIRECT_URI`.
3. Sign in, open Settings, connect the Gmail or Workspace mailbox that receives applications, enable **Allow automations**, then enable **Gmail automation**. The app checks unread inbox messages from the last 30 days every five minutes; **Check inbox now** runs the same sync manually. Each Gmail message is processed once.

Groq labels each message as an application, spam, or uncertain and extracts only details stated in the email. Gmail's `Authentication-Results` header is included as a supporting signal. A high-confidence application with a valid first and last name is added to Candidates. Other messages stay in Settings for staff review; staff can add a candidate or mark the message as spam. Spam is never deleted from Gmail. Attachments are not imported; staff can upload a résumé from the candidate record. Sender addresses, passing mail authentication, and AI scores do not prove identity or intent, and AI may misclassify a message. The message text is sent to Groq for review, so check Groq's data policies and the agency's retention and consent requirements before using real applicant mail. Gmail readonly access is a restricted Google OAuth scope; public use may require Google verification and security review. During OAuth testing, only configured test users can connect, and Google testing-mode refresh tokens expire after seven days; use **Reconnect Gmail** if that happens. Publish and complete required Google verification before relying on continuous production access.

## Later integrations

Direct Google Sheets import and automatic synchronization are not implemented. Download Sheets as Excel/CSV for the current import flow. Automated hiring decisions are outside this implementation.

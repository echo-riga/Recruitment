# RDFS — Agency recruitment workspace

Next.js App Router, React Material UI (MUI), TypeScript, Drizzle ORM, and Neon PostgreSQL. The interface is designed for tablets and PCs, with large text, touch-friendly controls, and two pages. This is an agency recruitment tool; it does not integrate with Pru Life UK's internal systems.

See [REQUIREMENTS.md](REQUIREMENTS.md) for the production domain, webhook URLs, environment variables and integration status.

## Run locally

Requires Node.js 20.9 or newer. On Windows PowerShell use `npm.cmd` if script execution policies block `npm`.

```sh
npm install
npm run dev
```

Open http://localhost:3000. During development with no `DATABASE_URL`, the application runs in clearly marked **demo mode**, using synthetic records stored in this browser's localStorage. No real authentication is claimed in demo mode. Clearing browser storage resets the demo. Do not use demo mode for confidential candidate data.

## Features

- Use the desktop sidebar or the bottom bar on smaller screens for Dashboard, Inbox, Recruits, Clients and Settings. Sign out from the header. Open individual contact profiles from Inbox, Recruits or Clients.
- Dashboard contains only four statistics: total candidates, licensed advisors, in progress, and passed examination.
- Recruits contains one searchable, paginated table, ordered by name, with 10/25/50 rows per page.
- Clients contains a separate searchable, filterable, paginated contact list: name, email, phone, address, and notes. Filters can match all or any selected fields. Add, view, edit, and delete use dialogs. More actions provides Excel/CSV import with mapping and review, plus export of all matching clients. Possible duplicates and invalid rows are skipped, and updates require a matching name and email or phone. This initial contact schema can be expanded once the agency supplies its client requirements.
- Settings controls Facebook and [Gmail recruitment replies](gmail/README.md). The master and channel switches default to off. [Manual polling and tester links](gmail/README.md#manual-polling) require the optional Apps Script web app.
- Filters, candidate details, add/edit forms, and delete confirmation all use MUI dialogs. Table rows open the full record. The delete operation persists in both demo and live mode.
- Birth dates use the MUI X responsive date picker with year/month/day selection and future-date validation. Dropdowns use MUI select menus across candidate forms, filters, and spreadsheet mapping. Dates are stored as calendar dates (`YYYY-MM-DD`).
- Loading spinners stay inside the active buttons for sign-in, saves, deletions, imports, exports, and filters. Settings saves use a small inline indicator. No loading dialogs are shown. Clients/settings show inline loading states and retry controls on load failure. Requests time out after 30 seconds with a recovery message; pending changes disable their controls to prevent duplicate submissions.
- Eight recruitment filters, AND/OR matching, age range, individually removable criteria, clear all, and result counts.
- Missing exam/debriefing/status values remain Unknown. Birth date takes precedence over a supplied age.
- The Recruits **More actions** menu keeps spreadsheet features out of the main workflow. `.xlsx` and CSV imports use a dialog with worksheet selection, preview, editable column mapping, validation, duplicate/update review, and explicit confirmation.
- Conservative identity matching: names alone are withheld for manual review. Conflicting identities and multiple matches are withheld. Matching names plus email, phone, or birth date permit updates. Blank incoming fields and Unknown values do not erase existing values. Ambiguous records can be corrected and reimported or edited in the directory.
- Excel and CSV export of **all matching results**, including additional result search, independently of pagination. Exported formula-like strings are escaped.
- Import, update, deletion, and applied-filter activity is still stored for traceability. There is no separate history screen in the simplified interface.
- **Access.** Sign in with the configured administrator email and password. Sessions expire after eight hours. Rotate SESSION_SECRET to invalidate existing sessions.

Excel processing uses SheetJS 0.20.3 from its official distribution (the npm registry copy is outdated). Legacy `.xls` is not supported; save as `.xlsx` or `.csv`. Imports are limited to 5 MB, 2,000 rows, and 100 columns. CSV must use comma separators and a header row. Use the downloadable template. ISO dates (`YYYY-MM-DD`) and explicit Passed/Failed, Yes/No, and supported status labels give the most reliable imports. Phone and email formatting should be consistent across files.

## Connect Neon

1. Create a Neon PostgreSQL project and copy its connection string.
2. Copy `.env.example` to `.env` and populate `DATABASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` (at least 8 characters), and `SESSION_SECRET` (at least 32 random characters). Never prefix secrets with `NEXT_PUBLIC_`.
3. Run `npm run db:migrate` to apply the included migration.
4. Restart the app and sign in with the administrator email and password. The live database starts empty; synthetic demo records are never silently copied to it.

Drizzle uses Neon's HTTP driver and batches import writes with the import history event atomically. No filesystem or process memory is used for live persistence. Candidate reads and writes stay on the server. Real imports are revalidated against the database at confirmation time. Simultaneous imports or overlapping edits from multiple operators are not serialized; coordinate imports to avoid conflicting updates. The app supports a single administrator account.

## Deploy to Vercel

Import this repository into Vercel as a Next.js project, set the four environment variables above, and deploy. Apply migrations from a trusted local/CI environment before first use; migrations intentionally do not run during `next build`. Vercel supplies HTTPS and the application uses secure cookies in production. Production requires database and login configuration. Missing settings disable sign-in.

Gmail and Messenger authenticate separately from the workspace.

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

In Recruits, save the candidate first, then use the Résumé column to upload one PDF or DOCX up to 5 MB. Signed-in staff can open PDFs, download either format, replace the file or remove it. Remove the file before deleting a candidate. Demo mode has no uploads. Files are excluded from exports. Messenger accepts an optional CV with the applicant's answers. Temporary uploads expire after one day. If a replacement logs a cleanup warning, check the private store for unlinked files.

Messenger reads text from DOCX files and the first five pages of PDFs to suggest missing fields. Scans without text can still be attached. Typed answers take priority. Applicants can ask to remove a CV while their application is still in progress. Completed applications link to the private file in the Résumé column. Draft uploads expire after one day.

## Messenger test Pages

1. Keep `FACEBOOK_PAGE_ID` and `FACEBOOK_PAGE_ACCESS_TOKEN` for RDFS Testing (recruitment). Connect RDFS Inquire Testing (insurance plans) in the same Meta app under Messenger API settings. Set `FACEBOOK_INQUIRY_PAGE_ID` and `FACEBOOK_INQUIRY_PAGE_ACCESS_TOKEN` for this second Page. Use distinct numeric IDs and Page tokens. Both share `FACEBOOK_APP_SECRET` and `FACEBOOK_VERIFY_TOKEN`. Redeploy after changing variables. Existing installations need no new database migration for the second Page.
2. Keep the HTTPS callback ending in `/api/webhooks/facebook`. Subscribe each Page to `messages`, `messaging_postbacks` and `message_echoes`. Disable overlapping Page auto-replies.
3. In **Settings**, enable **Allow automations** and the desired Pages. Open **Welcome screen** for each Page and select **Publish welcome screen** to publish two actions on Hire and three on Inquire. **Check status** reads the saved profile. Meta controls greeting visibility. Turning a switch off stops automated replies and leaves published questions in place.
4. Test from an app-role account with synthetic details. Send **Hi** in existing chats or open Message with no prior conversation for the welcome screen. Check that Recruitment opens the application form directly and Insurance plans separates getting a plan from exploring available options. Verify confirmation before forwarding a plan request. Test **I want to talk to an advisor** on both. Verify the source in **Recruits → Waiting for review → General inquiries**. Public use requires appropriate Meta messaging access.

The webhook checks signatures and the Page ID. Neon transactions serialize updates by Page and sender. Each conversation retains its latest 128 message IDs for deduplication, draft answers until the application is complete, and a link to the candidate. Deleting the candidate removes its thread. Inquiries are stored in the review queue. Cloudflare Workers AI can classify potentially relevant messages and extract details from free-form answers after consent. Local rules handle extraction when the service is unavailable. The server owns the questionnaire, consent, handoff and submission. Check Cloudflare Workers AI's limits and data policies before use. Before public use, review the consent text, retention and deletion processes with the agency and complete Meta review.

## Later integrations

Direct Google Sheets import and automatic synchronization are not implemented. Download Sheets as Excel/CSV for the current import flow. Hiring decisions remain with staff.

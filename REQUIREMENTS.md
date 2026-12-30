# RDFS recruitment project reference

- **Résumé ranking.** Candidates → Filters → Résumé ranking uses the draft filters and attached PDF and DOCX files. Ask for skills, roles, industries or qualifications such as “programming skills”, “Python and SQL”, “sales or banking” or “2+ years in customer service”. The app interprets simple programming and duration prompts locally and can use Cloudflare Workers AI to interpret other search prompts. For skills and roles it sends up to 12 filtered professional excerpts of up to 220 characters per résumé to Workers AI in batches of four. Excerpts omit common contact lines and redact known candidate names, but free text may contain personal data. Files and database IDs stay on the server. Total employment duration alone requires no model call.
- **Skill results.** Hover over, tap or focus a bar for relevant excerpts and Open résumé. The model assesses meaning for each criterion, from listed skill to demonstrated project impact, and must cite an excerpt from the same résumé. The server checks the references. Missing AI or invalid output falls back to local term matching, identified in the popover. All required criteria need evidence unless the prompt specifies alternatives. Verify the original documents before acting. For role-specific duration, only count employment dates with the role on the date line or immediately above a standalone date range. Documents without verifiable required dates are excluded.
- **Reviewing results.** For total duration searches, rank by months of work, longest first. Merge overlapping periods, include a stated final month and count only completed months for ongoing jobs in Manila. Year-only dates use January boundaries and are estimates. A stated experience total is a fallback when no dated jobs are detected. Inspect the evidence and original files before making decisions. Missing files, unreadable text, PDFs over 20 pages and unclear histories do not receive a zero score. No OCR is performed. Compatible readings stay in memory while editing the prompt and clear on leaving the ranker. Ranking does not change candidate records.
Updated 2026-12-30. This file describes the recruitment app in the repository root. The separate `monster-roam/` folder is unrelated.

## Working style and web performance

The owner prioritizes a fast website and short development cycles. Build for production from the first implementation.

- Start with the simplest complete change. Reuse existing code and configuration. Avoid extra dependencies, switches and setup steps unless they solve a concrete problem.
- Keep page loads and interactions fast. Limit client JavaScript, fetch only the data a screen needs, and run independent requests in parallel. Keep slow AI and email work out of page loads.
- Check the affected workflow before handing it off. For performance changes, compare relevant measurements before and after when possible, such as load time, API latency or bundle size.
- Communicate directly and informally. Skip boilerplate, routine warnings and repeated confirmations. Flag concrete risks or blockers briefly when they affect the decision. Preserve authentication checks, data integrity and applicant privacy.

## Deployment and setup status

| Item | Value |
| --- | --- |
| Production site supplied by the owner | https://rc-jade.vercel.app/ |
| Gmail Apps Script WEBHOOK_URL | `https://rc-jade.vercel.app/api/webhooks/gmail` |
| Meta Messenger callback | `https://rc-jade.vercel.app/api/webhooks/facebook` |
| Hosting | Vercel, region `sin1` in [vercel.json](vercel.json) |
| Local site | http://localhost:3000 |
| App calendar | Asia/Manila |

On 2026-12-30, the RDFS Gmail Automation project had one live time-driven poll trigger. Its interval was changed from five minutes to one minute and verified in Google Apps Script. The live editor source was not replaced. This schedule check did not verify end-to-end replies or live database settings. The Settings badges check server configuration only.

## What the app does

RDFS tracks financial advisor applicants and agency clients. Staff make hiring decisions. There is no direct connection to Pru Life UK's internal systems.

- **Dashboard** shows total candidates, licensed advisors, applications in progress and passed examinations.
- **Candidates** supports search, filters, editing, spreadsheet import and export, and private résumé management.
- **Clients** maintains a separate contact directory with spreadsheet import and export.
- **Settings** stores a master automation switch and independent switches for recruitment Messenger, insurance Messenger and Gmail in Neon. All default to off. Both the master and relevant channel must be enabled.
- **Candidates.** Select the number beside the title to open **Waiting for review**. Use the three tabs **Candidates**, **Potential clients** and **General inquiries**. Count each application and confirmed quote separately, and group general inquiries by sender and channel. Show complete status or the number of missing fields for each form. Open an entry to inspect supplied and missing details. Show the receiving account avatar beside **Open in Messenger** or **Open in Gmail**. Omit account names and addresses from the labels. Use initials when a photo is unavailable. **Open in Gmail** loads the connected Google account’s name, address and photo separately from the review list. It targets the receiving mailbox and message, with a sender search for backfilled entries without a usable message ID. Access requires a Google session with permission to that mailbox. Look up the configured Page ID using its own access token. Retry missing names and pictures separately. If access fails, check the Page token’s permissions for reading Page metadata, including `pages_read_engagement`. Cache complete receiving profiles for five minutes and retry missing data on later requests. Open the conversation in a new tab or fall back to the Page inbox if Meta cannot return a link. Leave the review status unchanged. Open **More actions → Applications in progress** for drafts. Complete applications appear in **Candidates** as soon as the required details are received.

## Automated replies across every platform

Use the same workflow on Facebook, Gmail and future channels. Write applicant-facing messages like a brief, professional conversation with a recruiter. Say plainly what you need and what happens next. Accept ordinary replies without announcing how to reply. Leave out vendor names, internal roles, command words, required formatting and behind-the-scenes details. When an answer is unclear, ask one specific question in ordinary language.

- **Facebook Messenger.** Keep Messenger greetings and inquiry forms free of emojis. Omit the RDFS acronym from customer-facing replies. Both the published welcome text and the first automated reply begin with “Hi! This is your trusted career partner.” on Hire and “Hi! This is your trusted financial advisor.” on Inquire. Record the introduction per Page and sender on successful delivery. A welcome-screen postback matching a published starter reintroduces the Page even in an existing thread. Ordinary quick replies and typed button labels do not signal a welcome-screen tap. After at least 24 hours of inactivity, introduce the Page again for greetings and recognized new inquiries. Keep menu returns, form answers, plan changes, follow-ups and manual pauses in context. Deleting a chat does not reset server history. Treat existing threads without a marker as ongoing until the next session. Hire offers “I want to apply as a financial advisor” to open the application form. Inquire offers “I want to get an insurance plan” to collect the preferred plan and contact details before confirmation, and “I want to inquire about insurance plans” to explore plans without collecting personal information. Both menus end with “I want to talk to an advisor”. Publish each Page separately. Direct off-topic application or plan requests to the corresponding Page and preserve drafts. Keep role explanations available for typed questions. On the insurance Page, answer typed Messenger plan questions immediately, including first messages, without requiring a menu selection. Explain matching plans in plain language. If a requested plan is missing from the catalog, offer to ask an advisor without claiming it is unavailable everywhere. Ask which plan interests the person when no preference is given. Answer plan questions from the [local catalog](src/lib/insurance-plans.ts) based on the [advisor plan list](https://agnesmatienzo.vercel.app/#plans) and Pru Life UK product materials. Refresh the catalog manually when brochures change. Let people browse or change plans without notifying staff. Confirm before queuing a quote with the plan and question. Leave personal prices, eligibility and recommendations to the advisor. General inquiries immediately notify staff in Candidates. The waiting count refreshes every 30 seconds while visible. The server uses the Page token to fetch sender names and profile pictures, cached for five minutes. When unavailable, staff see a fallback avatar and sender ID.
- **Understanding Messenger messages.** At the menu, in quote conversations and for ambiguous messages during recruitment, interpret ordinary English, Filipino and Taglish through Cloudflare Workers AI when configured. Use the last three exchanges for references like "the second one." Keep each Page focused on its own service. Ask for clarification when unclear. Keep controls, quote confirmation, paused chats and application processing separate. A model suggestion alone cannot confirm a quote. Match plan names against the catalog and render benefits locally. For both channels, a model decision to ignore ends routing for that message. If classification fails or returns invalid output, respond to clear requests and recognized controls only. Incidental mentions of hiring, a company or a product must not open a form or trigger a sales reply. Before application consent, routing may send up to 800 characters of the current message plus recent routing context to Cloudflare Workers AI. The app masks common email addresses, long numbers and URLs, but free text may still contain personal details. Exclude saved applicant drafts, files and Facebook identifiers from routing. Recognizable form entries go to the intake processor. Keep incomplete applications visible when redirecting to the insurance Page. Interpret a question like 'yes?' as a request for clarification before sending a quote.
- **First application reply.** Send all application questions together. Request full name, birth date, home city, work location, course, mobile number and email. Prefill details already known, such as the sender's email when appropriate. Explain that an advisor will review the application and that the automated reply helps collect the details up front. End with a short notice explaining that sending application details gives permission to collect and use them for recruitment and follow-up.
- **Natural answers.** Accept plain replies in English, Filipino or Taglish. Accept common birth date formats and ask for the month by name only when a date is ambiguous. Accept a stated work status such as studying, unemployed or retired in place of a work location. AI can help extract details from both labeled replies and ordinary sentences.
- **Partial answers.** Save the details provided so far immediately in the web app as an incomplete recruit record, even when required fields are missing. Follow up only for the missing details, grouped in one reply. Update the same record as more answers or corrections arrive. Keep incomplete applications visible to staff and distinguish them from completed applications.
- **Complete answers.** Save the application directly to **Candidates** when all required details are available. Include any successfully attached CV. Send a thank-you message with the details received and explain that an advisor will review the application. Skip the separate confirmation step.
- **General inquiries.** Both Pages queue advisor requests here with a Page label. Track reviews separately per Page and sender. In Messenger, route questions about the advisor, including their age, directly to the waiting queue even during an FA application. Recognize questions without a question mark and preserve the application draft. A waiting inquiry or quote leaves Messenger available to answer new questions. Route new topics normally and acknowledge extra details sent to the advisor. Older paused threads with handoff enabled resume automatically. Keep manual pauses and opt-outs in effect. Acknowledge the message and say an advisor will review it and follow up. Keep the reply simple and avoid promising a specific turnaround. Show the inquiry in **Candidates → Waiting for review**.
- **Quote contacts.** After explicit confirmation of a catalog quote, Gmail and Messenger queue the plan and question in **Potential clients** and request full name, phone, email and address. Gmail uses the sender email unless corrected. Save partial responses on the same request and ask for missing fields. Keep these details separate from applications. No client record is automatically created.
- **Staff review.** The total and tab badges count only entries awaiting review. Both menu bells stay visible while that total is positive. Opening the list or expanding a row does not change the counts. **Mark as reviewed** clears that entry's notification and leaves it in its original tab with a Reviewed label, full details and any Messenger link. New form details and new inquiries reopen the entry. Use the trash icon and confirm to delete a review entry without deleting the candidate, client, draft or original conversation. For grouped general inquiries, each action covers messages through the displayed message for that sender and channel, scoped to the original Facebook Page.

The review queue requires migrations through `0005_review_categories`. This migration adds linked applications and consented drafts to the queue and categorizes prior Facebook quotes with a quote subject. Historical Gmail messages lack a reliable quote marker and remain under General inquiries. Incomplete recruits use the persisted application draft in `messenger_threads`. When all required details arrive, the application becomes a candidate and leaves the applications-in-progress list.

## Configuration

The table describes code requirements. Check Vercel for actual values and deployment scopes. The owner previously listed Blob variables for Production and Preview and the Facebook and session credentials for Production. Keep credentials server-side in Vercel or an ignored local `.env`. Use [the environment template](.env.example) for names. Never commit secret values, candidate details or real email samples.

| Variable | Current use |
| --- | --- |
| `DATABASE_URL` | Neon PostgreSQL runtime connection. When absent, only local development can use synthetic browser data. Webhooks need the live database. |
| `DATABASE_URL_UNPOOLED` | Optional direct connection for Drizzle migrations. Defaults to DATABASE_URL. |
| `SESSION_SECRET` | At least 32 characters for signed eight-hour website sessions. Gmail webhook authentication is independent of website login. |
| `ADMIN_EMAIL` | Required administrator email. The server trims whitespace and ignores email case. |
| `ADMIN_PASSWORD` | Required administrator password of at least 8 characters. The server compares the exact password. |
| `GMAIL_WEBHOOK_SECRET` | At least 32 random characters. Also signs manual poll requests. Match it in Script Properties. The server checks the X-Gmail-Secret header. |
| `GMAIL_MAILBOX` | Optional fallback address until Apps Script supplies the live mailbox. If neither is available, Gmail uses the browser’s default Google account. |
| `GMAIL_POLL_URL` | Optional server-only Google Apps Script web app deployment URL for signed mailbox profile requests and on-demand polling. |
| `CLOUDFLARE_ACCOUNT_ID` | Server-side Cloudflare account identifier for Gmail, Messenger and résumé search. |
| `CLOUDFLARE_API_TOKEN` | Account-scoped Workers AI token. Both channels use local rules if either credential is missing or the request fails. |
| `CLOUDFLARE_MODEL` | Optional model override. The default is GPT-OSS 120B on Workers AI. |
| `FACEBOOK_PAGE_ID` | Numeric ID of the recruitment Page. |
| `FACEBOOK_PAGE_ACCESS_TOKEN` | Authorizes recruitment Messenger replies and Messenger Profile reads and updates. In Settings, **Check status** reads the default greeting and questions independently without publishing. **Publish welcome screen** updates only unconfirmed fields, preserves translations and retries verification without repeating the write. |
| `FACEBOOK_INQUIRY_PAGE_ID` | Numeric ID of the separate insurance Page. |
| `FACEBOOK_INQUIRY_PAGE_ACCESS_TOKEN` | Insurance Page token from the same Meta app. This Page defaults to off until connected and enabled. For both Pages, Check status and Publish verify the deployed token against Meta's /me ID first. A mismatch blocks publishing. Diagnostics include numeric authentication subcodes when available and omit raw Meta errors and tokens. |
| `FACEBOOK_APP_SECRET` | Verifies Meta signatures on incoming POST requests. |
| `FACEBOOK_VERIFY_TOKEN` | Matches Meta's verification token during the GET handshake. |
| `BLOB_STORE_ID` | Identifies the connected private Vercel Blob store. The dashboard accepts this as a storage configuration signal. |
| `BLOB_WEBHOOK_PUBLIC_KEY` | Vercel-managed public key for Blob callback verification. The app has no custom Blob webhook handler. |
| `BLOB_READ_WRITE_TOKEN` | Optional storage credential. Current Gmail attachment handling explicitly checks for it even if BLOB_STORE_ID exists. Without it, Gmail replies work but CVs stay in Gmail. |

**Workspace access.** Production was verified to reject anonymous access to the four workspace APIs on 2026-12-21. The temporary sign-in bypass has been removed. All live workspace reads and writes require a signed administrator session. Previous password-only and anonymous sessions are invalid. Production sign-in is disabled if the database or any required sign-in setting is missing. Rotate SESSION_SECRET to invalidate all sessions. Facebook and Gmail webhooks use separate credentials.

**Settings actions.** Open **Welcome screen** for a Facebook Page to preview, check or publish its greeting and options. Publishing is only needed after welcome changes. Gmail’s **Run Gmail poll** checks eligible inbox mail. Administrators can create an eight-hour tester link scoped to a single sender. The link grants polling access only. These are live runs, including replies, records and advisor notifications. The scheduled poll remains independent. See [manual polling setup](gmail/README.md#manual-polling). The web app deployment and live manual polling require separate verification.

## Agnes portfolio contact form

The portfolio sends a JSON POST to `/api/website-contact`. This path is independent of the Gmail chatbot. It does not send a chatbot response, enroll an applicant or create a client. The database already stores channel as text and contact details as JSON. No new migration is required after `0005_review_categories`.

Configure the following server variables only in the recruitment app and redeploy it before publishing the portfolio.

| Variable | Use |
| --- | --- |
| `CONTACT_MAIL_URL` | The Agnes Website Email Sender Apps Script web app URL ending in `/exec`. Use the separate contact sender deployment. |
| `CONTACT_MAIL_SECRET` | Match the sender project's Script Property exactly, at least 32 characters. Keep private and separate from the Gmail polling secret. |
| `CONTACT_WEBSITE_ORIGINS` | Comma-separated public website origins including scheme, without paths or trailing slashes. Only allow the active portfolio domains in production. |

For local testing serve the portfolio on port 3000 and run recruitment on port 3001. Use an isolated test database and test sender. The Apps Script deployment determines the recipient. Testing a configured production sender delivers real mail.

The server accepts five new forms per hashed source address in ten minutes. Retrying the same form ID and content reuses its review. Each accepted submission appears separately under Waiting for review. Careers go to Candidates, plan and quote messages to Potential clients, and unclear or mixed messages to General inquiries. Classification uses the existing router on redacted message text when configured, otherwise local rules.

The portfolio owner receives the notification with the visitor's Reply-To. Staff see the original message in the review and can open an unsent draft in the recruitment mailbox. Only incoming recruitment Gmail threads have original conversation links there. A notification marked unconfirmed needs manual follow-up. Check the recipient inbox before resending. The visitor's success message confirms the saved inquiry, not inbox delivery.

## Gmail handoff

See the [Gmail cases and expected responses](gmail/CASES.md). Gmail uses the [shared conversation router](src/lib/messenger-routing.ts) and plan catalog. Broad plan availability questions list the full catalog by category, even if AI suggests only a few individual plans. It removes quoted history, standalone links and common signature blocks before classification and contact extraction. It considers the subject and latest body on first contact, ignores standalone greetings and thanks, explains FA careers before collecting data, and waits for explicit confirmation before forwarding a quote question. New topics remain available during advisor review. Apply resumes a draft after interruptions. An explicit restart resets it. Reviewing a completed submission requires the same thread, linked candidate and matching sender email. The Workers AI migration needs a server redeployment. Live Cloudflare credentials and responses remain unverified. For dynamic Gmail profiles, [update the Apps Script and manifest](gmail/README.md#update-an-existing-deployment), authorize the owner and publish a new version of the existing web app. The owner reported updating the Google deployment. Live photo retrieval remains unverified. A signed profile request reads the effective user’s basic profile only and never runs a poll.

Follow the [Gmail setup guide](gmail/README.md). Deploy the app after changing server variables. Use one dedicated mailbox and a private standalone Google Apps Script project. Copy [Code.gs](gmail/Code.gs) into the Google editor after script changes. Deploying the website does not update Google's copy.

| Google Script Property | Value |
| --- | --- |
| `WEBHOOK_URL` | `https://rc-jade.vercel.app/api/webhooks/gmail` |
| `GMAIL_WEBHOOK_SECRET` | Same private value as Vercel |

Gmail sends replies automatically when both website switches are enabled. Use those switches as the only delivery controls. No separate mode property is needed. Run `install` once and authorize Google access. It records the initial start time and schedules `poll` every minute. For an existing installation, update Code.gs and rerun `install` as the original trigger owner to replace the previous schedule without resetting the inbox cursor. Test with a new message from another account. Check Gmail Sent, the `RDFS-Review` label and Apps Script Executions. The script checks the latest message per thread. Staff should check for multiple replies between polls.

Eligible email text goes to the server. With Cloudflare Workers AI configured, routing can send up to 800 characters of redacted message text, the selected plan, conversation stage and up to three earlier routing exchanges to Cloudflare Workers AI. After consent, free-form answers may also go to Cloudflare Workers AI. Review data sharing before using real mail. Gmail accepts one PDF or DOCX up to 3 MB with the completed form or while the application is still in progress. Messenger and dashboard uploads allow up to 5 MB.

## Where to work

| Area | Files |
| --- | --- |
| Stack and commands | [package.json](package.json) · Next.js App Router, React, TypeScript, MUI, Drizzle, Neon. Use Node 22+ for webhook WebSockets. |
| Database | [schema](src/db/schema.ts), [migrations](drizzle/). Gmail reuses messenger_threads with separate Gmail identifiers. |
| Sessions and settings | [auth](src/lib/auth.ts), [session route](src/app/api/session/route.ts), [agency route](src/app/api/agency/route.ts), [Settings UI](src/components/settings-page.tsx) |
| Gmail | [endpoint](src/app/api/webhooks/gmail/route.ts), [intake](src/lib/gmail.ts), [script](gmail/Code.gs), [tests](tests/gmail.test.ts) |
| Facebook | [endpoint](src/app/api/webhooks/facebook/route.ts), [Page integration](src/lib/facebook.ts), [welcome screen](src/lib/messenger-profile.ts). Meta subscriptions include messages, messaging_postbacks and message_echoes. |
| Shared intake | [conversation](src/lib/messenger.ts), [extraction](src/lib/messenger-extract.ts), [Workers AI client](src/lib/cloudflare-ai.ts), [AI extraction](src/lib/recruitment-ai.ts), [CV processing](src/lib/messenger-cv.ts) |

Read [AGENTS.md](AGENTS.md) and the relevant installed Next.js guide before coding. See [README.md](README.md) for local setup, migrations and integration tests. On Windows use `npm.cmd run dev`, `npm.cmd run typecheck`, `npm.cmd test` and `npm.cmd run build`. Local tests do not establish live delivery. Update this reference when configuration, behavior or confirmed deployment status changes.

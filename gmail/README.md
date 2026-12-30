# Connect a recruitment Gmail inbox

Use one dedicated recruitment mailbox and one private Apps Script project. Start with fake applicant details. Scheduled polling does not require a web app. The optional manual poll below needs a signed web app deployment.

## 1. Deploy the server

Use an HTTPS deployment accessible to Google. A local development address or a deployment behind a provider login will fail. Use hosting suitable for agency work. Keep the existing Neon database, migrations and SESSION_SECRET. Gmail uses the existing messenger_threads table with a separate Gmail namespace. If setting up a new database, follow the root README first.

Set these server environment variables and redeploy. Use a password manager to generate separate random secrets. Never put them in the repository, a NEXT_PUBLIC_ variable or a chat.

| Server variable | What to set |
| --- | --- |
| ADMIN_EMAIL | Required web administrator email. |
| ADMIN_PASSWORD | Required web administrator password of at least 8 characters. |
| GMAIL_WEBHOOK_SECRET | A different random value of at least 32 characters. Copy this one into Apps Script too. |
| CLOUDFLARE_ACCOUNT_ID | Shared Cloudflare account identifier for Gmail and Messenger. |
| CLOUDFLARE_API_TOKEN | Server-only Workers AI token. Missing credentials or failed requests trigger local rules. |
| CLOUDFLARE_MODEL | Optional override for GPT-OSS 120B. |
| BLOB_READ_WRITE_TOKEN | Optional private Vercel Blob store for CVs. Without it, files stay in Gmail. |

The live workspace requires administrator sign-in. Gmail independently authenticates with GMAIL_WEBHOOK_SECRET.

Log in and enable **Settings → Allow automations** and **Gmail**. Check the Facebook toggle first if you want it to stay off. The script still needs installation.

## 2. Connect Google

1. Sign in to the intended recruitment account at [Google Apps Script](https://script.google.com/). Create a new standalone project.
2. Replace the editor's Code.gs with the complete [Code.gs](Code.gs) file and save.
3. In **Project Settings → Script Properties**, add only these two values. Keep the project private. Editors can access credentials and change what runs.

| Property | Value |
| --- | --- |
| WEBHOOK_URL | `https://rc-jade.vercel.app/api/webhooks/gmail` |
| GMAIL_WEBHOOK_SECRET | Exactly the same value as on the server |

4. Return to the editor. Select **install** and click **Run** once. Review the requested Gmail, trigger and external request permissions. Authorize only your own reviewed script in the intended account. If blocked by Workspace policy, ask the administrator.
5. Check **Triggers** for one time-driven **poll** trigger scheduled every minute. To upgrade an existing schedule, sign in as the original trigger owner, update Code.gs, save and run **install** once. This replaces the owner's scheduled poll triggers and preserves the start time and message history. The first install records the start time. Older messages are skipped. For a 401, check that GMAIL_WEBHOOK_SECRET matches exactly. For a 503, check DATABASE_URL, migrations and the server webhook secret length (32 characters minimum). Website login credentials are separate. See **Executions** for errors.

## 3. Verify automatic sending

Use the [Gmail case guide](CASES.md) for expected replies, saved records, manual review and delivery errors.

With both switches on, the installed script sends replies automatically. From a different account, send a new email saying “How do I apply to become a financial advisor?” Wait for the next one-minute check or run **poll** manually. Check Gmail Sent and the test inbox. Reply from the test address in the same thread, above any quoted text.

1. Check that the first reply contains the full questionnaire and the consent notice.
2. Reply directly with these sample details, leaving out the last two lines to test grouped follow-ups if desired. Sending application details gives consent.

```text
Full name: Ana Cruz
Birth date: 12 January 1995
City of residence: Pasig
Work location: Makati
Course: BSIT
Mobile number: 09171234567
```

3. Check **Candidates → More actions → Applications in progress** as soon as you send partial details. Reply with any missing fields or corrections. Once all required details arrive, look for the record in **Candidates** and the thank-you email with the received details.
4. Send a separate email with the subject “General inquiry”. Verify the advisor acknowledgment and select the number beside **Candidates** for the **Waiting for review** notification. Use **Mark as seen** to acknowledge it and **Mark as reviewed** after handling it. Unrelated emails should get no reply. Check Gmail's **RDFS-Review** label for exceptions such as mixed participants, failed replies and duplicate candidate matches. Apply the label before staff take over a Gmail thread. STOP pauses the conversation.
5. To pause, disable Gmail automation in the app. To disconnect, delete the poll trigger and revoke script access in your Google account.

## Scope and data handling

- The script checks the newest message per inbox thread, including read messages. Multiple replies between polls may require manual review. It looks back at most 48 hours after downtime. Over 100 matching threads stops a poll until staff reduce the backlog. Review failed deliveries manually before resending.
- Eligible mail sends sender, message identifiers, subject and up to 12,000 characters of plain text to your server for classification, including before applicant consent. Use a dedicated mailbox. Avoid personal correspondence. Local filtering skips common automated senders. Email classification can make mistakes.
- When both Cloudflare credentials are present, Gmail may send Cloudflare Workers AI up to 800 characters of redacted message text, the selected plan, conversation stage and up to three earlier routing exchanges, including before application consent. Basic redaction does not guarantee anonymity. After consent, free-form answers may also go to Cloudflare Workers AI. Review [Google's data policy](https://developers.google.com/workspace/workspace-api-user-data-developer-policy), provider terms and agency privacy requirements before connecting Gmail.
- Draft details persist in Neon until replaced, canceled or removed. Set a staff retention and deletion process for abandoned applications. Gmail retains its own mail. Applicants can include one PDF or DOCX up to 3 MB with their details. Resend an earlier attachment with the form. Draft uploads expire after about a day. Completed applications use the existing private resume storage.
- Check [Apps Script quotas](https://developers.google.com/apps-script/guides/services/quotas) and [Workers AI limits](https://developers.cloudflare.com/workers-ai/platform/limits/). Email, storage, hosting, and AI usage depend on your plans.

## Mailbox profile in Waiting for review

The Google account running the web app supplies the receiving name, email and photo. The app requests these fields only for signed-in staff viewing Gmail entries. Profile requests cannot run a poll. The web app returns only profile fields and keeps Google tokens inside Apps Script.

### Update an existing deployment

1. Sign in as the receiving Gmail account at [Apps Script](https://script.google.com/). Open the existing polling project. Keep the trigger, Script Properties and deployment.
2. Open **Project Settings** and enable **Show "appsscript.json" manifest file in editor**. Return to **Editor**.
3. Replace **Code.gs** with [Code.gs](Code.gs). Copy the `oauthScopes` array from [appsscript.json](appsscript.json) into your manifest, preserving any other project settings. For an unmodified standalone project you can use the whole supplied manifest. Save both files.
4. In the function selector choose **checkMailboxProfile**, select **Run** and authorize the requested permissions for the mailbox owner. Look for **Mailbox photo available** in the execution log. This check reads only the signed-in profile. The manifest retains access needed for the existing trigger, Gmail processing and webhook calls. Complete authorization before relying on the next scheduled poll.
5. Choose **Deploy → Manage deployments**, select the existing web app, click **Edit** (pencil), choose **New version**, then **Deploy**. Keep **Execute as Me** and the same web app URL. No need to reinstall the trigger or change Vercel when the URL stays the same.
6. Open **Candidates → Waiting for review** and choose a tab containing a Gmail entry. The mailbox avatar should appear beside **Open in Gmail**. Allow up to five minutes for cached profiles to refresh. No test email is necessary.

The profile uses Google's [effective-user identity](https://developers.google.com/apps-script/reference/script/script-app#getIdentityToken()) and [UserInfo endpoint](https://developers.google.com/identity/openid-connect/openid-connect#obtainuserinfo). If Google withholds a photo the app shows initials. If the deployment is unavailable or still running an earlier script, `GMAIL_MAILBOX` supplies the fallback address. When changing mailbox owners, configure the new owner's deployment URL in `GMAIL_POLL_URL` and update or clear the fallback address.

## Manual polling

The one-minute trigger continues to work without this feature. Keep the existing Script Properties, trigger and Gmail account. Do not share the script project with testers.

1. As the mailbox owner, replace the existing script with [Code.gs](Code.gs) and save. If the script already polls successfully, skip installation.
2. Choose **Deploy → New deployment → Web app**. Set **Execute as** to **Me** and **Who has access** to **Anyone** so the backend can POST without an interactive Google login. Authorize only the intended script. Use the deployed URL ending in `/exec`, never `/dev`. For updates, edit the existing deployment and select a new version. See [Google’s web app guide](https://developers.google.com/apps-script/guides/web).
3. In Vercel add the web app URL as `GMAIL_POLL_URL` for Production and redeploy. The server signs each request using the existing `GMAIL_WEBHOOK_SECRET`. The script rejects invalid signatures, stale requests and rapid repeats before reading Gmail. It returns counts only. If your organization blocks anonymous web apps, keep scheduled polling and leave the URL unset.
4. Enable **Allow automations** and **Gmail**. **Run Gmail poll** checks all eligible inbox mail immediately. To delegate, choose **Tester link**, enter the intern’s sending address, create the link and send it privately. Anyone holding that link can trigger checks for that sender for eight hours. It does not grant administrator access, inbox access or permission to create links.
5. Have the tester send a sample email from the specified address to the recruitment inbox, open the link and select **Run Gmail poll**. Use fictional data. Replies, candidate records and advisor notifications are real. The regular trigger may have handled the email already. A simple greeting may deliberately get no reply.

Wait at least ten seconds between manual requests. If the dashboard times out, check Gmail Sent and Apps Script Executions before retrying. To pause all Gmail processing, disable Gmail in Settings. To turn off manual polling only, archive the web app deployment and remove `GMAIL_POLL_URL` from Vercel, then redeploy.

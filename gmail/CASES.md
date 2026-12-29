# Gmail cases and expected responses

Use a separate test sender and synthetic details. Start each independent case in a new thread. For follow-ups, reply above the quoted text in the same thread from the same address. The server tracks each thread and sender separately.

## First contact

Gmail checks the subject and newest unquoted text together on first contact. A greeting alone never starts an application. Gmail and Facebook share the same conversation routing, role explanation and insurance catalog. Gmail skips unrelated mail and uses plain text without Messenger buttons. An ignore decision ends routing. When the model is unavailable or returns an invalid decision, only recognized controls and explicit requests should trigger a reply. Model decisions can vary with wording.

| Example | Expected outcome |
| --- | --- |
| Hi, Hello!, Kumusta po, Good morning, Salamat | No reply, form, lead or inquiry. Wait for a meaningful message. |
| Subject “Hello” with an empty body, or “Hi” above quoted application text | No reply. Quoted history alone does not establish intent. |
| Subject “Lunch tomorrow?” with “Hello” | No reply. |
| Apply, I want to apply, Become an FA | Clear application request. Send the form. |
| How do I apply? or Paano po mag-apply? | Send the form. |
| How do I become a financial advisor? What does an FA do? | Explain the role and next steps. Wait for an application request before asking for personal details. |
| Can I apply and get a quote? | Ask which topic to handle first. |
| Subject “Apply” with an empty body or “Hi” | The subject opens the form. |
| Are you hiring financial advisors? | Local rules send the form. With AI configured, classification can vary. |
| Full details or a CV included in the very first application email | The first response asks for details and gives the consent notice. Resend details and any CV after that notice. No candidate is saved yet. |
| How much can I earn? or Magkano ang sahod? | Acknowledge and queue for an advisor. |
| What are the requirements? Is part-time possible? How much is the exam? | Acknowledge and queue for an advisor. |
| General inquiry, I have a question, Talk to an advisor | Acknowledge and queue for an advisor. The subject alone can request review. |
| Questions about my policy or claims | Queue for an advisor. |
| “Interested” without a role or meaningful subject | No action with insufficient context. |
| “Apply” as subject and “How can I apply the discount?” as body | Ignore. The word “apply” alone in the subject does not override the body. |
| “I want to apply for a loan”, scholarship or visa | No recruitment reply. |
| “Menu” or “Restart” as a new unrelated email | No application. Restart applies to an existing conversation. |
| No subject, a shared link and a “Best regards” signature mentioning a life insurance agency | No reply, lead or advisor notification. The signature and standalone link are removed before routing. |
| A routine file handoff with an insurance signature | Ignore. The sender's title and employer do not imply a request. |
| A genuine question followed by a signature | Classify the question without using the signature as contact information. |
| Lunch tomorrow? or an empty email without a subject | No reply or inquiry. A meaningful subject takes precedence over a greeting alone. |
| OTP, verification code, password reset, automatic reply, out of office | No automated reply, even if the message includes application words. |

The form requests full name, birth date, city of residence, work location or status, course and mobile number. Gmail supplies the sender address unless the applicant gives another email. The optional CV line appears when storage is configured.

## Insurance and quotes

| Example | Expected outcome |
| --- | --- |
| I want a quote | Ask which plan. No staff notification yet. |
| What plans do you offer? | List all available plans from the catalog, grouped under Life and accident, Health, Income and savings, and Investment-linked. Do not limit a broad availability reply to a few AI-suggested matches. |
| Do you have PRULifetime Income? | Explain the named plan and offer to request a quote. |
| Magkano po? after selecting a plan | Keep the selected plan in context and offer an advisor quote. |
| A plan outside the catalog | Offer to ask the advisor to check. |
| Yes? or an AI prediction of confirmation | No submission. Ask for confirmation when a request is pending. |
| Yes, send it or Opo with a pending quote | Queue the plan and question under Potential clients. Ask for full name, phone and address. Use the sender email unless corrected. |
| Send only name and phone | Update the same request, show one missing field and ask for the address. |
| Provide the remaining address | Mark the form complete and acknowledge advisor follow-up. Keep it waiting for review. |
| No thanks during plan selection | Cancel the request without notifying staff. |

## Replies and records

| Case | Expected outcome |
| --- | --- |
| A standalone greeting or thanks during intake | No reply. Preserve the current draft. |
| “Yes” without recognizable application details | Repeat the form at the consent step. |
| “Full name: Ana Cruz” | Save an incomplete application in **Candidates → More actions → Applications in progress** and ask for the remaining fields together. |
| Another partial reply or correction | Update the same draft. Ask only for missing details. |
| “03/04/1998” as a birth date | Ask for the month in words. Keep other valid answers. |
| Impossible or future birth date | Ask the applicant to check the date. |
| Student, unemployed or retired | Recognized work status satisfies the work location field. |
| Invalid mobile number or email detected | Leave the affected field incomplete and ask again. |
| Complete details after the form | Save in Candidates and send a summary. No confirmation step. |
| Existing candidate with the same email | Keep the existing candidate unchanged. Send a receipt for the newly supplied details and label the thread RDFS-Review. |
| “Review my details” after completion | Return the linked candidate's application summary and CV status only if the sender matches. No new candidate. |
| Same request, missing link or different candidate email | No summary. Label the thread RDFS-Review for staff. |
| Same request in a fresh thread | No lookup of earlier applications. |
| Thanks, confirmation, unsolicited change or attachment after completion | No automatic update. Staff must handle corrections or late CVs. |
| A question during intake | Answer recognized plan questions or refer staff questions to an advisor. Keep the draft. |
| Further messages after advisor handoff | Handle new topics independently. Queue additional details for staff without repeating the acknowledgment. Skip standalone greetings and thanks. |
| Stop, No thanks, Ayoko, Cancel my application | No reply. Pause an existing conversation and clear the active draft. This does not delete a saved candidate or block all mail from the address. |
| Apply after asking about plans | Resume a saved draft and request only missing fields. Otherwise open the form. |
| Restart or Start over | Start a fresh form and clear the draft. Existing candidate records remain. A labeled thread is excluded from polling. |

**Advisor acknowledgment**

> Thanks for reaching out. An advisor will review your message and get back to you. You can reply here with any other details you'd like them to see.

Look in **Candidates → Waiting for review** for the message, subject, sender, channel, received time and **Waiting for review** status. Marking it seen does not mark it reviewed. **RDFS-Review** is a separate Gmail label for exceptions and staff takeover.

## Attachments

| Case | Expected outcome |
| --- | --- |
| One PDF or DOCX up to 3 MB with answers after the notice, or during intake | With storage enabled, stage the CV and use recognized details to fill gaps. Confirm attachment on successful completion. |
| CV alone before any recognizable answers at the consent step | Repeat the form. Resend the file with details. |
| More than one file, unsupported type, oversized file or failed upload | Continue with the supplied text. Explain the attachment problem when processing the application. |
| Storage unavailable | No CV upload. Original stays in Gmail. |
| “Remove CV” during intake | Detach the staged CV from the application. |
| Draft CV expires or cannot be retained at completion | Save the application without the new CV and ask the applicant to share it with the advisor. |
| Inline images | Excluded from the attachment count. |

## Delivery and troubleshooting

| Case | Expected outcome or staff action |
| --- | --- |
| Master or Gmail switch off | No automated sending. Installation also checks both switches. |
| Normal polling | Every five minutes, including read inbox mail. Only the latest message per thread is evaluated. Check earlier replies manually if several arrive between polls. |
| Old, archived, draft, own address, alias, already processed or labeled for review | Skip. The search starts at installation, overlaps the last successful poll by ten minutes and looks back at most 48 hours. |
| Invalid sender, recognized no-reply address, mailing list, bulk or auto-response headers | Skip before sending message contents to the server. |
| Different Reply-To, CC, multiple To recipients, or other participants | Label RDFS-Review without replying. |
| Another message arrives before delivery | Label RDFS-Review and suppress the stale reply. Server processing may already have saved the record. |
| Gmail delivery throws an error | The script marks the message before sending and labels the thread for review on failure. Check Sent before replying manually. |
| Duplicate webhook | Recent message IDs prevent repeat processing. A pending reply may be returned again. The script also checks its own sent markers. |
| Another poll is running | Skip the overlapping run. |
| More than 100 matching threads | Poll stops. Staff should review and archive the backlog. |
| HTTP 400, 401, 413 or 503 | Check payload format, shared secret, request size or server configuration and database availability respectively. Inspect Apps Script Executions. |
| AI unavailable or times out | Local classification and extraction still run. Wording outside the recognized patterns can be missed. |

This guide describes the local implementation. Live delivery depends on the deployed server, database, Google authorization, trigger and automation switches.

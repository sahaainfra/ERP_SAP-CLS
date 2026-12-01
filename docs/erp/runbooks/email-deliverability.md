# Runbook: e-mail that arrives (SPF, DKIM, DMARC) and the outbound channels (PACK-60, ADR-814)

The ERP sends e-mail through one connector of type **email**:
- `smtp`: any relay. Amazon SES in Mumbai (`email-smtp.ap-south-1.amazonaws.com:587`), Zoho, Microsoft 365, or the company's Postfix.
- `sendgrid`: the SendGrid API.

Whether the mail reaches the inbox depends on the sending domain more than on the ERP. Do the steps below once per domain, before the first real message.

## 1. Choose the sending address
Use a sub-domain dedicated to the system, for example `noreply@erp.example.in` or `noreply@notify.example.in`, never the domain people use for their own mail. A complaint or a bounce storm then cannot hurt the company's own mail.

## 2. SPF: who may send for the domain
Add one TXT record on the sending domain:

| Relay | TXT record on `erp.example.in` |
|---|---|
| Amazon SES (MAIL FROM `bounce.erp.example.in`) | `v=spf1 include:amazonses.com -all` on the MAIL FROM domain |
| SendGrid | `v=spf1 include:sendgrid.net -all` |
| Zoho Mail | `v=spf1 include:zoho.in -all` |
| Microsoft 365 | `v=spf1 include:spf.protection.outlook.com -all` |
| Own Postfix on the ERP host | `v=spf1 ip4:<the Elastic IP of infra/terraform> -all` |

- A domain has one SPF record; join several relays into it.
- `-all` refuses everyone else. Use `~all` for the first week if old senders may still exist.

## 3. DKIM: a signature the receiver checks
The relay signs; the ERP does not hold a DKIM key.
- **Amazon SES:** Easy DKIM. Add the 3 CNAME records SES shows (`<token>._domainkey.erp.example.in`).
- **SendGrid:** domain authentication. Add the CNAMEs `s1._domainkey` and `s2._domainkey` it shows.
- **Zoho or Microsoft 365:** enable DKIM in the admin console, then publish the selector record.
- **Own Postfix:** run OpenDKIM with a 2048-bit key. Publish `<selector>._domainkey` with the public key, and keep the private key on the host only (never in the repository or the secret JSON).

## 4. DMARC: what receivers do with mail that fails
Publish `_dmarc.erp.example.in` TXT `v=DMARC1; p=none; rua=mailto:dmarc@example.in; adkim=s; aspf=s`.
- Read the reports for two weeks.
- Then move to `p=quarantine`, and later to `p=reject`.
- `adkim=s` and `aspf=s` require the From domain to match exactly.

## 5. Check before go-live
- Send one message from each environment to a test mailbox. Its headers must show `spf=pass`, `dkim=pass` and `dmarc=pass`.
- Check the sending IP or domain against public block lists.
- Staging sends only to test addresses. A sandbox installation (`ERP_SANDBOX=true`) sends to nobody: the integration hub refuses every non-sandbox e-mail, SMS, WhatsApp and push connector there.

## 6. Delivery reports and bounces
- **SendGrid:** point the Event Webhook at `https://<host>/api/v1/core/webhooks/<connector code>` with the connector's webhook secret. Delivered, opened, bounced and dropped events update the communication log. `unsubscribe` and `spamreport` opt the address out of e-mail (consent register, source API).
- **SMTP:** the relay's `250` accepts the message. Later bounces arrive as mail to the bounce address, and Amazon SES can also post them as SNS notifications. Watch the bounce rate (SES suspends a sender above about 10 %).

## 7. WhatsApp (Meta Cloud API) and text messages (DLT)
- **WhatsApp:** a business-initiated message is an approved template. Register each template in English, Hindi and Telugu in Meta's WhatsApp Manager (category UTILITY for payslips, approvals and alerts), then record each name and language in the channel settings (`comm_wa_templates`). The ERP asks for the template in the person's language and falls back to English. Point the webhook at the connector as above.
- **Text messages:** under TRAI's TCCCPR rules every commercial-route SMS needs the company's DLT entity id, a registered header (sender ID) and a registered content template.
  - Register each template's text with `{#var#}` placeholders, and the Telugu and Hindi versions as Unicode templates.
  - The ERP refuses a text that does not match its template, and tells the provider when a text is Unicode.
  - A Unicode part is 70 characters (153 or 160 for English), so a Telugu message costs about 2.3 times an English one. See the communication costs report.
- **Costs:** set the prices of the company's contracts in the parameters `comm.cost.email_paise`, `comm.cost.sms_part_paise` and `comm.cost.whatsapp_paise`. The report at `/api/v1/comm/costs` (behind `ff.core.pack60`) shows the messages, parts and cost per month and channel.

# PACK-60 provider fixtures

The responses of the providers the communication gateway talks to, used by `tests/comm-pack60.test.js` as recorded contract fixtures:

- **SMTP:** a Postfix submission session on port 587, with a 220 greeting, multi-line EHLO with STARTTLS and AUTH, 235, 250, 354, and "250 2.0.0 Ok: queued as …".
- **SendGrid:** `/v3/mail/send` answers `202` with an empty body and the `X-Message-Id` header. The event webhook is a JSON array of `processed`, `delivered`, `open`, `bounce`, `dropped`, `unsubscribe` and `spamreport` events whose `sg_message_id` starts with that id.
- **WhatsApp Cloud API:** a send answers `{ messaging_product, contacts, messages: [{ id: "wamid…" }] }`. The status webhook is `entry[].changes[].value.statuses[]`.
- **SMS:** an Indian DLT provider's delivery receipt (DLR) with SMPP states `DELIVRD`, `UNDELIV`, `EXPIRED` and `REJECTD`.

**These are not captures from live accounts.** Sending to real people or providers is out of scope (pack scope, contract §8). Each file follows the provider's published API reference. The addresses and numbers are reserved test values: `example.com`, and `+91 98xxxxxxxx` numbers that belong to no one in the tests. Replace a fixture with a capture from the company's own sandbox account when one exists.

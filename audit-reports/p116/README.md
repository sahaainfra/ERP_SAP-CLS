# P116 Field Forms

The registered route is `/field/forms`, with the optional deep link `?form=<code>`. The company flag is `ff.eng.p0415`. The registry declares no route permission. On checking, the route is open to any signed-in person, and each form is gated by its own permission, such as `eng.sample.use` for the sample document. The phone lists only the forms the person may use. No access was added.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) |
| Tablet 768 × 1024 | [Before](before-768.png) | [After](after-768.png) |
| Phone 360 × 740 | [Before](before-360.png) | [After](after-360.png) |

Baseline commit `d86122569ee93a08c61b966e4c56036239ce549b`. Implementation commits `cd24fb44` and `fc1c9635` (the styles moved into `styles.css`).

## Route behavior

In the baseline, errors from the phone's cached rules appeared only under each field. Nothing took focus, the project select was never marked invalid, and the asterisk was never explained. A deep link to a form the person may not use, or to an unknown code, silently showed the list. Back and Forward changed the address without changing the page. Some strings were untranslated.

In the updated form, a focused error summary links to each field. Each control is described by its own message, a note explains `*`, and typed values stay after a refused save. A deep link to an unavailable form shows a notice, and `popstate` keeps the page in step with `?form=`. The queue counts and planned-form labels are translated, and controls reach 44 px. The encrypted queue, the validation rules, the command shape and the send order are unchanged.

A separate page stylesheet would load with the page's lazy chunk and fail offline, so the styles live in `styles.css` beside the part 04.15 rules. The existing offline test (AC-01) caught this, and it passes after the move.

## Acceptance checks

- **Maker (SE `p116-maker`).** Opened the page from the role menu and selected the sample document. An untouched Save produced a focused summary listing the required Title and Amount. Its link moves focus to Amount, which carries `aria-invalid` and the description "this is required." Invalid values `ab` and `-5`, plus a chosen project, stayed after the refused save.
- **Limited connectivity.** Offline, the form saved on the phone, cleared, and showed "1 waiting to be sent". When the connection returned, the queue emptied, and the server holds exactly one sample document.
- **Navigation.** Back returned to the form list, and Forward reopened the form.
- **Unrelated requester (EMP).** The deep link showed the "not available" notice, the tile is `aria-disabled` and no form opened. An unknown form code shows the same notice. Switching off the company flag gated the route and removed the menu entry.
- **Accessibility.** At all three sizes there was no overflow. Buttons, inputs, selects and status links measure at least 44 × 44 CSS pixels. The axe WCAG 2/2.1 A and AA scan found zero violations, both on the clean form and with errors shown.

The brief, the repository's part 04.15 records and the Form floorplan supplied the reference. The separately named contracts and execution guide were unavailable. Visual approval is pending a page-owner review.

The build, TypeScript and changed-file ESLint passed. The `offline`, `offline-pack66`, `field`, `field-p16603`, `documents` and `engg` specs ran: 51 passed and 10 mobile repeats were skipped. One case failed: `field.spec.js` "FR-04 P057 a photo lookup can be retried after reconnecting" (desktop). It fails the same way at the baseline commit when `field.spec.js` runs in full, and passes when run alone on both commits. It belongs to the scanner page, not this route.

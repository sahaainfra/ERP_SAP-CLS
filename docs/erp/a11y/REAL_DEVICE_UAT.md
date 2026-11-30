# Real-device UAT sheet (PACK-44, part 30.07, D-146)

This sheet is for **people** with real phones and tablets. The automated checks (`e2e/tst-device-matrix.spec.js`, `e2e/pages.spec.js`, and the PACK-44 sweep
`pack-reports/tools/overflow-sweep.spec.js`) run in desktop Chromium that *pretends* to be a phone: a fake camera, a granted position, a stand-in code reader,
an emulated screen. They cannot show how a real camera, GPS, keyboard, network or battery saver behaves. **Every result below is blank until a tester fills it
in. Do not mark a step passed without running it on the device named.** Record the build (commit or the About page's build ID), the date and the tester.

## 1. Devices

| # | Device (example models) | OS and browser | Why it is in the set | Tester | Build | Date |
|---|---|---|---|---|---|---|
| A1 | Low-end Android, 2-3 GB RAM, 720 px wide (Samsung Galaxy A03/A04, Redmi A2, Realme C30) | Android 11-13, Chrome current | what many site supervisors and foremen carry; slow CPU, small screen | | | |
| A2 | Mid-range Android, 6 GB RAM (Redmi Note 12/13, Samsung Galaxy M14/A15, Vivo T-series) | Android 13-14, Chrome current | the common engineer's phone | | | |
| A3 | Android 10-inch tablet (Samsung Galaxy Tab A8/A9+, Lenovo Tab M10) | Android 13-14, Chrome current | site office and stores counter | | | |
| I1 | iPhone SE (2nd/3rd gen), 4.7-inch | iOS 16-17, Safari | the narrowest iPhone in use; Safari's own rules for camera and position | | | |
| I2 | Recent iPhone, 6.1-inch (iPhone 13/14/15) | iOS 17-18, Safari | the managers' phone; notch and home bar | | | |

Optional: a rugged Android phone with a hardware barcode trigger, if the stores team uses one.

## 2. Set-up for every device

| Setting | Value |
|---|---|
| Server | the UAT host (never production data); note its address |
| Accounts | test users only: SE (site engineer), PM (project manager), STK (storekeeper), HRMGR |
| Network | run each journey once on Wi-Fi and once on mobile data; J6 also with flight mode |
| Languages | English, then Hindi, then Telugu (Profile › Appearance › Language) |
| Text size | the phone's default, then the largest system font size (Android "Font size" max; iOS Larger Text on) for J1 and J3 |
| Battery saver | on, for J5 |
| Installed app | open the site in the browser first; then "Add to Home screen" / "Install app" and repeat J1 from the icon |

How to record a step: **P** (passed: done, nothing cut off or hidden), **F** (failed: what you saw; add a screenshot), **B** (blocked: why). For a failure note the
page address and the language. Times are seconds from the tap to the result.

## 3. Journeys

### J1. Sign in, Home and the menu
| # | Do | Expect | A1 | A2 | A3 | I1 | I2 |
|---|---|---|---|---|---|---|---|
| 1 | Open the sign-in page | the whole form visible without sideways scrolling; the keyboard does not cover the Sign in button | | | | | |
| 2 | Sign in as SE | Home opens; no part of the page scrolls sideways | | | | | |
| 3 | Open the menu, open three pages, go back each time | the menu opens and closes; Back returns to the previous page | | | | | |
| 4 | Turn the phone to landscape and back | the page redraws; nothing is cut off | | | | | |
| 5 | Largest system font size: repeat 1-3 | text wraps, nothing overlaps or is cut off | | | | | |

### J2. Camera: photograph and scan
| # | Do | Expect | A1 | A2 | A3 | I1 | I2 |
|---|---|---|---|---|---|---|---|
| 1 | DPR entry › add a photo › Take photo | the phone asks for the camera once; the photo is attached and shown | | | | | |
| 2 | Deny the camera, try again | the page says how to allow it; it does not hang | | | | | |
| 3 | Scan (Field Home › Scan) a printed material QR code | the item opens (Android). On iPhone the page offers typing or a scanner gun (D-146: no in-browser decoder on Safari) | | | | | |
| 4 | Scan a worn or angled code | read within 5 s, or the typing option is offered | | | | | |

### J3. Position: punch in and out
| # | Do | Expect | A1 | A2 | A3 | I1 | I2 |
|---|---|---|---|---|---|---|---|
| 1 | Punch In inside the site fence, with a selfie | accepted; the time and site shown | | | | | |
| 2 | Punch with location off | the page says the location is needed and how to turn it on | | | | | |
| 3 | Punch 200 m outside the fence | refused or flagged as outside, with the distance | | | | | |
| 4 | Note the accuracy shown (m) | — record the number | | | | | |

### J4. Forms, lists and tables on a small screen
| # | Do | Expect | A1 | A2 | A3 | I1 | I2 |
|---|---|---|---|---|---|---|---|
| 1 | Open a list (Purchase Orders), filter, open a row | cards on a phone, a table on the tablet; no sideways scroll of the page | | | | | |
| 2 | Open a wide table (BOQ, attendance register) | the table scrolls inside its box; the page does not | | | | | |
| 3 | Fill a long form (material request) with the on-screen keyboard | the field being typed in stays visible above the keyboard; Save is reachable | | | | | |
| 4 | Pick a date and a value from a lookup | the picker fits the screen and closes | | | | | |
| 5 | Hindi and Telugu: repeat 1 and 3 | no label or button text cut off | | | | | |

### J5. Messages and voice notes
| # | Do | Expect | A1 | A2 | A3 | I1 | I2 |
|---|---|---|---|---|---|---|---|
| 1 | Open a conversation, send text and an emoji | sent; emoji drawn | | | | | |
| 2 | Record a 10 s voice note and send it | the phone asks for the microphone once; the other person can play it | | | | | |
| 3 | Attach a photo from the gallery | uploaded with progress shown (flag ff.msg.pack42) | | | | | |
| 4 | Lock the phone, receive a mention | a notification arrives (if push is enabled on the host); tapping it opens the conversation | | | | | |

### J6. Offline
| # | Do | Expect | A1 | A2 | A3 | I1 | I2 |
|---|---|---|---|---|---|---|---|
| 1 | Flight mode on; open Field Home | the offline banner shows; the page works from what was kept | | | | | |
| 2 | Fill a DPR and save | kept on the phone; shown as waiting | | | | | |
| 3 | Write a chat message | waits in the outbox (flag ff.msg.pack40) | | | | | |
| 4 | Flight mode off | the DPR and the message are sent once; nothing is doubled | | | | | |

### J7. Speed on the low-end phone (A1 only)
| # | Do | Record |
|---|---|---|
| 1 | Cold start: clear the browser cache, open Home on mobile data | seconds until the Home cards are drawn |
| 2 | Open the DPR entry from Home | seconds |
| 3 | Open the approvals inbox with 20+ items | seconds; does scrolling stutter? |

## 4. After the run

- Any **F** becomes a row in `docs/erp/DEFECTS.md` (area, device, page, language, screenshot path), target part 30.07.
- When every step is P or B-with-a-reason on all five devices, D-146 can be closed with this filled sheet as evidence.

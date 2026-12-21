# Nail Up — Public Pages Manual Browser QA Log (Feature Spec 03)

QA log for Task 21 of `.kiro/specs/nail-up-public-pages/tasks.md` (design: "Manual Browser QA").
Only observations actually made and reported by a human reviewer are recorded here. jsdom tests,
source scans and config-shape tests are **not** a substitute for these checks and are not recorded
as browser evidence. Nothing is marked as passed without explicit evidence.

## Status summary

| Subtask | Scope (design Manual QA) | Status |
| --- | --- | --- |
| 21.1 | Responsive layout, overflow, 200% text zoom, hydration layout shift (QA 1, 2, 9) | Partially performed: user-reported partial results for C1 (overflow) and C2 (Lookbook columns) only; see the session log. Not complete. Text zoom and hydration layout shift not yet performed |
| 21.2 | Keyboard, focus, Lookbook order, Lightbox, reduced motion, no-JavaScript Lookbook (QA 3, 4, 5, 6, 8) | Not yet performed |
| 21.3 | Contact_Form and CSP header in a real browser (QA 7(a) to 7(h)) | Not yet performed |
| 21.4 | Outcomes, defects, open items, Baseline Record summary | Not yet performed |

## Session log

### 2026-12-19: General visual review (user-performed)

| Field | Value |
| --- | --- |
| Date | 2026-12-19 |
| Reviewer | User |
| Environment | Windows laptop |
| Server command | `npm run dev` (development server) |
| Browser name and version | Not recorded |
| Viewport dimensions | Not recorded |
| Pages | The generated Nail Up website pages (individual routes not recorded) |
| Result | Visually inspected the generated Nail Up website pages; the UI looks good and is approved by the user |

**Scope of this entry.** This is a general visual approval only. It is **not** evidence for any
specific Task 21.1 to 21.3 acceptance check. In particular, it does not record a pass for: the
eight-width responsive and horizontal-overflow checks, the Lookbook column breakpoints, 200% text
zoom, hydration layout shift, keyboard and focus, Lookbook visual versus Tab order, Lightbox
behaviour, reduced motion, no-JavaScript behaviour, the Contact_Form checks, real IME composition,
Network-panel checks or the CSP header checks.

**Deviation from the task's server setup.** Task 21 specifies `npm run build` then `npm run start`
(a production build). This review used `npm run dev`. Development mode differs from the production
build (for example, development-only overlays and unoptimised output), so the 21.1 to 21.3 checks,
and in particular the CSP checks in 21.3(h), still need the production build.

### 2026-12-20 to 2026-12-21: Task 21.1 C1 and C2, partial (user-reported)

These are **user-reported, partial observations**. They were performed by the user and reported in
conversation, and they were not independently verified by Kiro. They do not complete Task 21.1, and
no row below is a formal pass for Task 21.1 as a whole.

| Field | Value |
| --- | --- |
| Reviewer | User |
| Environment | Windows laptop, Microsoft Edge with Developer Tools (device toolbar, Responsive) |
| Server | Production build, `npm run start -- -H 127.0.0.1`, at `http://127.0.0.1:3000` |
| Dates | C1: not recorded (reported before 2026-12-20). C2 at 375, 390 and 430 px: 2026-12-20. C2 at 768 px and wider: 2026-12-21 |
| Edge version | Not recorded |
| Windows display scale | Not recorded |
| Viewport height | 900 px (C2) |
| Device type | Mobile at every width, including 1024 px and wider (testing deviation: the guide specified Desktop from 1024 px) |

**C1, horizontal overflow (Requirement 1.8), as reported:**

| Widths | Pages | User-reported result | Limitations |
| --- | --- | --- | --- |
| 375, 390, 430 px | All five | Visually checked: no horizontal scrolling and no content beyond the viewport observed | Visual only. No Console values (`innerWidth`, `clientWidth`, `scrollWidth`, `pass`) reported |
| 768, 1024 px | All five | The Console overflow check returned `pass: true` | Individual measurements and a separate visual check not reported |
| 1280, 1440, 1920 px | All five | `pass: true` was reported, but these widths are **unconfirmed** | During C2 the Edge device toolbar stopped at 1232 px, so it is not confirmed that these widths were actually tested. Not recorded as passed |

**C2, Lookbook columns (Requirement 4.2), as reported from the Console column check:**

| Width | `computedColumnCount` | Rendered columns | `display` | Items | Outside list / zero size | Page overflow check | Limitations |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 375 px | 1 | 1 | block | 5 | none / none | true | Visual clipping or splitting not stated |
| 390 px | 1 | 1 | block | 5 | none / none | true | Visual clipping or splitting not stated |
| 430 px | 1 | 1 | block | 5 | none / none | true | Visual clipping or splitting not stated |
| 768 px | 2 | 2 | block | 5 | none / none | true | Visual clipping or splitting not stated |
| 1024 px | 3 | 3 | block | 5 | none / none | true | Device type Mobile; visual clipping or splitting not stated |
| 1232 px | 3 | 3 | block | 5 | none / none | true | **Not a required width.** It was reached in place of 1280 px because the device toolbar stopped at 1232 px. Device type Mobile |
| 1280, 1440, 1920 px | Not tested | Not tested | Not tested | Not tested | Not tested | Not tested | Not performed |

**Not performed in this session:** C2 at 1280, 1440 and 1920 px; the optional 767 and 1023 px edge
checks; 200% text zoom (C3); and hydration layout shift on the Lookbook and Contact pages (C4, C5),
including the Contact `min-height` decision. Whether K-C1 and K-C2 were seen in this session was not
reported.

## Known observations (recorded, not changed)

| ID | Observation | Status |
| --- | --- | --- |
| K-C1 | `/contact` at 375 px: visible gap before the full stop after the email link ("email ."). | Known; recorded; no change. 44 px targets kept (Requirement 8.7). |
| K-C2 | `/contact` at 375 px: uneven line spacing caused by the 44 px inline link targets. | Known; recorded; no change. 44 px targets kept (Requirement 8.7). |
| K-L1 | Lightbox layout issue observed at 1280 px. | Known; deferred by the user; not fixed in Task 21. |
| K-V1 | Vercel delivery. | `Vercel delivery not checked` |

## Outstanding checks and evidence needed

Each item needs the date, browser and version, viewport and result recorded (Task 21).

### 21.1 (Requirements 1.8, 4.2, 10.9)

Partial user-reported results exist for C1 and C2 (see the session log). Every item below is still
outstanding as a formal check; the C1 and C2 widths need confirmed results, recorded with the browser
version and display scale.

- All five pages (`/services`, `/lookbook`, `/love-notes`, `/about`, `/contact`) at 375, 390, 430,
  768, 1024, 1280, 1440 and 1920 px: no horizontal scroll (`scrollWidth` ≤ `clientWidth`).
- Lookbook columns: 1 below 768 px, 2 from 768 px, 3 from 1024 px.
- 200% text zoom usable on all five pages (method recorded: text-only or page zoom).
- Hydration layout shift at 375 and 1280 px on the throttled profile (Slow 3G plus 6× CPU slowdown,
  or the nearest available, recorded): no visible Lookbook filter-bar jump; Contact one-time shift
  judged small or jarring, with the `min-height` decision recorded.

### 21.2 (Requirements 1.9, 1.10, 4.15, 4.16, 5.3 to 5.7, 5.13, 10.2, 10.8)

- Tab order and visible focus on all five pages; filter buttons with Enter and Space.
- Lookbook visual versus Tab and Lightbox order at 1, 2 and 3 columns; unique trigger names.
- Lightbox: initial focus, Tab trapping, background not focusable or clickable, Escape, Close,
  backdrop, focus return, scroll lock and release, no stuck state after navigating away or Back.
- Reduced motion removes the filter fade and Lightbox transitions.
- JavaScript disabled: complete gallery, no operable filter or enlarge control.

### 21.3 (Requirements 8.7, 8.12 to 8.25, 10.7, 12.3, 12.7)

- (a) JavaScript off; (b) throttled pre-hydration; (c) buttons and Enter after hydration with zero
  network requests, physical Enter and Space activation, measured 44 × 44 px targets at 375 and
  1280 px; (d) real IME, or "real IME check not performed"; (e) keyboard and screen-reader pass (no
  screen-reader claim unless one was used); (f) autofill; (g) no hidden controls and no `submit`
  event; (h) CSP: local `curl -I` on `/contact`, `/contact/` and other routes against the production
  build, the console probe on `/contact` and `/services`, and no violation in normal use.

### 21.4 (Requirements 10.1 to 10.9, 13.12)

- Summary of outcomes, defects and open items, including a summary of the Task 1 Baseline Record.
- List every check not performed and why.
- Contrast (Requirement 10.1): no Task 21 subtask defines an explicit measurement. Record as
  "not performed" unless a measurement is made.

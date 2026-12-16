# Task acceptance contract

## Objective
- Intended outcome: validate the existing local consumables tracker and photo page; repair reproducible issues without changing their intended workflows.
- Scope: local registration, counters, monthly/yearly statistics, CSV and backup, basic local password gate, input validation, photo selection and size limits.
- Exclusions: no real clinical/usage records, external photo transfer, email, deployment, or change to the third-party recipient/endpoint.
- Target runtime: modern browser with localStorage and Web Crypto, including desktop/mobile.
- Deliverables: scoped HTML fixes, deterministic tests and acceptance evidence.

## Acceptance gates

| ID | Observable acceptance criterion | Verification method / evidence | Status |
|---|---|---|---|
| A1 | Counters, first/second half month, leap-year dates and annual aggregate operate correctly | Node VM DOM/localStorage mock; regression suite | PASS (mock) |
| A2 | Custom project CRUD, valid backup and zero/data handling preserved; invalid/malicious imports rejected atomically | Node VM mock; regression suite | PASS (mock) |
| A3 | Invalid date/quantity, storage failure and malformed preexisting data handled without overwriting valid data | Node VM mock; regression suite | PASS (mock) |
| A4 | CSV formula-shaped labels neutralized; existing local password setup, mismatch, wrong and correct scenarios | Node VM mock; regression suite using Web Crypto | PASS (mock) |
| A5 | Photo validation, removal, cumulative size, supported format and simulated submit behavior | Node VM form/DataTransfer mock, no network | PASS (mock) |
| A6 | Actual Chromium end-to-end interactions, desktop and mobile layout, real download/attachment rendering | Browser test provided; environment lacks actual Chromium executable | NOT RUN |
| A7 | Real third-party transfer/delivery and server-side authentication | External write and real data excluded; application currently local-only | NOT RUN / out of scope |

## Handoff
- Initial deterministic run: 4 of 10 tests passed, 6 failed.
- Fixed deterministic run: 10 of 10 tests passed; all inline scripts parse with Node.
- Reproduce: from repository root run `node tests/test_vm.js .` (Node 18+).
- Optional actual browser gate: `python tests/test_browser.py .` with Python Playwright and a valid Chromium installation; set CHROMIUM_PATH if needed. The test intercepts the third-party POST, never actually sends.
- Local password gate remains basic privacy against casual access, not authentication/encryption. Browser storage/database is not suitable for identifiable medical data. Browser/UI and external delivery are not certified by mock tests.

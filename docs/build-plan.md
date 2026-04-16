# Build Plan

## Team Split

### Person 1: Target App + Seeded Bugs

Own the demo app and keep it stable. Seed exactly the vulnerabilities listed in `seeded-vulnerabilities.md`. Do not add extra bugs.

Definition of done:

- App boots locally in one command
- Sample products, users, and one admin exist
- Two chosen attack chains are reproducible by hand

### Person 2: Orchestrator + Recon

Own the run lifecycle, recon output, attack scheduling, and event streaming.

Definition of done:

- Clicking `Go` starts a run
- Recon output identifies the seeded weak points
- Attack steps execute in order
- WebSocket events drive the dashboard

### Person 3: Dashboard

Own the graph, timer, evidence panel, and rerun comparison view.

Definition of done:

- Live graph renders branches for both chains
- Timer starts and stops reliably
- Evidence panel shows request/response payloads and screenshots
- Repair state flips nodes from red to green

### Person 4: Repair Flow + Tests

Own patch generation, test generation, and rerun state.

Definition of done:

- Each chain produces one patch set
- Each chain has one regression test
- Re-run marks both chains blocked

## Recommended Stack

- App: Next.js API routes or Express + SQLite/Postgres
- Orchestrator: Node.js with TypeScript
- Dashboard: React + `reactflow` or `vis-network`
- Transport: WebSocket
- Tests: Playwright for end-to-end or Jest/Vitest + Supertest for API

Do not spend hackathon time integrating a heavyweight multi-agent framework unless your team already knows it cold. A simple orchestrator with task objects and event streaming is enough to sell the concept.

## 8-Hour Build Order

### Hour 1

- Create the target app
- Add products, users, admin, cart, checkout, reset password, admin page
- Stub the orchestrator and WebSocket server

### Hour 2

- Seed the `₹1 Laptop` vulnerability
- Seed the `Ghost Admin` vulnerabilities
- Build a static recon pass that emits a structured attack surface map

### Hour 3

- Implement Chain A exploit end to end
- Stream graph events for recon, exploit start, exploit success
- Start dashboard graph and timer

### Hour 4

- Implement Chain B exploit end to end
- Add evidence panel with payloads and short human-readable summaries
- Add "full compromise" terminal state

### Hour 5

- Implement patch templates for both chains
- Add regression tests for both chains
- Add repair-state events to the dashboard

### Hour 6

- Wire the rerun flow
- Confirm attacks succeed before patches and fail after patches
- Tighten visuals, labels, and timings

### Hour 7

- Rehearse the 3-minute demo
- Replace any flaky dynamic steps with deterministic scripts
- Remove unnecessary features

### Hour 8

- Polish README and architecture slide
- Record fallback demo video
- Add explicit judge-facing callouts in the UI

## Demo Script

Use this exact shape:

1. "Raid reads source code, not just traffic."
2. Click `Go`.
3. Show recon nodes appearing around the app.
4. Show `₹1 Laptop` branch complete with order proof.
5. Show `Ghost Admin` chain reach admin access.
6. Stop timer at compromise.
7. Trigger repair.
8. Show patches and tests appearing.
9. Click `Go` again.
10. Show the same branches fail.

That is enough to win attention.

## Non-Negotiables

- Deterministic demo flow beats ambitious autonomy
- Evidence beats claims
- Two chains beat five half-working chains
- One clean rerun beats a complex deployment story
- Tests are required for credibility

## Nice-To-Haves If Time Remains

- A third chain for PII exfiltration
- Screenshot capture for evidence
- Diff view for generated patches
- Severity score and estimated business impact
- Voiceover or narrated timeline

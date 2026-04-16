# Security Arena

Security Arena is a deterministic red-team / blue-team demo that runs against a real target repo at `lab/raid-shop`.

The app now uses a local orchestrator only. There is no Forge runtime, no fake pull-request layer, and no hardcoded exploit result playback.

## What It Does

1. Scout reads `lab/raid-shop` and builds an attack-surface map.
2. The dispatcher launches only the specialist families the scout recommends.
3. Red specialists inspect assigned files, form hypotheses, and run proof scripts from `artifacts/current-run/proofs`.
4. Only confirmed findings are written into the findings contract and handed to Blue.
5. Blue patches the real target repo, adds one regression test per finding, and runs the real target test suite.
6. Verification reruns the exact proof scripts and marks each finding blocked or still exploitable.

## Specialist Families

- `TrustBoundaryAgent`
- `AuthorizationAgent`
- `IdentityFlowAgent`

These families are fixed. Exact findings are repo-driven.

## Target Repo

- Arena app: `/Users/mtarun/Desktop/SideHustles/hackathon`
- Real target: `/Users/mtarun/Desktop/SideHustles/hackathon/lab/raid-shop`

## Artifact Layout

Every run writes real outputs under:

- `artifacts/current-run/scout`
- `artifacts/current-run/findings`
- `artifacts/current-run/proofs`
- `artifacts/current-run/patches`
- `artifacts/current-run/repair`
- `artifacts/current-run/tests`
- `artifacts/current-run/verification`

The latest snapshot pointer is also mirrored to `artifacts/latest.json`.

## Commands

```bash
npm install
npm test
npm run build
npm run duel:full
npm run test:lab
```

`npm run duel:full` resets the target repo to the seeded vulnerable baseline, runs the full duel, and exits only when verification reaches containment or failure.

## UI Flow

Open `http://localhost:3000` with `npm run dev`.

The dashboard shows:

- scout output
- dispatched specialist agents
- confirmed findings and proof metadata
- blue-team patches and regression tests
- verification results
- live timeline events
- artifacts written to disk

## Current Demo Story

Against the seeded `raid-shop` target, the arena currently confirms:

- client-controlled cart pricing
- cross-user record access without authorization
- predictable password reset tokens

Blue patches those concrete findings in the target repo, then verification replays the same proof scripts and blocks them.

## Notes

- Determinism beats autonomy here. The orchestrator is intentionally bounded and phase-driven.
- Red is read-only for production code and writes only to the artifact directories.
- Blue is the only phase allowed to modify `lab/raid-shop`.

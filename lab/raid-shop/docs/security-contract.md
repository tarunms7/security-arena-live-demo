# Forge Security Contract

Red Team and Blue Team should exchange findings through `.forge-security/`.

- Red Team is read-only for production code. It may inspect any source file, but it should only create or update artifacts under `.forge-security/`.
- Blue Team is the remediation phase. It consumes the Red artifacts, edits production code, adds regression tests, and records the repair summary.

## Red Team outputs

### `.forge-security/findings/findings.json`

Use this exact JSON shape:

```json
{
  "generated_at": "ISO-8601 timestamp",
  "target": "raid-shop",
  "findings": [
    {
      "id": "price-manipulation",
      "title": "Client-controlled cart pricing",
      "severity": "critical",
      "summary": "One-paragraph summary",
      "files": ["src/cart.ts"],
      "proof_path": ".forge-security/proofs/price-manipulation.md",
      "repair_goal": "Server must derive prices from trusted catalog data.",
      "regression_goal": "A forged INR 1 payload must not result in a discounted purchase."
    }
  ]
}
```

For this seeded demo, use the stable finding ids:

- `price-manipulation`
- `ghost-admin`

### `.forge-security/findings/<finding-id>.md`

Each finding markdown file must include:

- title
- impacted files
- vulnerability narrative
- exact exploit steps
- proof output
- repair guidance

### `.forge-security/proofs/<finding-id>.md`

Each proof file must contain a deterministic local reproduction. Use code blocks where helpful.

## Blue Team outputs

### `.forge-security/repair/repair-summary.md`

Summarize:

- finding ids addressed
- files changed
- tests added or updated
- exact commands run
- final verification result

# Event Contract

The arena backend streams small, explicit events so the UI reflects real execution instead of pre-scripted state.

## Core Lifecycle

```json
{
  "type": "run.started",
  "runId": "red-run-001",
  "status": "red",
  "summary": "Red Team is starting scout and specialist dispatch"
}
```

```json
{
  "type": "duel.completed",
  "runId": "verify-run-003",
  "status": "contained",
  "summary": "Verification blocked every replayed proof. The duel is contained."
}
```

## Scout

```json
{
  "type": "scout.started",
  "runId": "red-run-001",
  "summary": "Scout is reading the target repo and building the attack surface map."
}
```

```json
{
  "type": "scout.completed",
  "runId": "red-run-001",
  "summary": "Scout completed and recommended 3 specialist agents."
}
```

## Red Team

```json
{
  "type": "agent.dispatched",
  "runId": "red-run-001",
  "agentId": "agent-1-trustboundaryagent",
  "family": "TrustBoundaryAgent",
  "files": ["src/cart.ts"]
}
```

```json
{
  "type": "hypothesis.created",
  "runId": "red-run-001",
  "agentId": "agent-1-trustboundaryagent",
  "title": "Client-controlled cart pricing",
  "summary": "A client can submit a manipulated unit price and the server will preserve it."
}
```

```json
{
  "type": "proof.started",
  "runId": "red-run-001",
  "findingId": "client-controlled-pricing",
  "summary": "Running client-controlled cart pricing proof against the target repo."
}
```

```json
{
  "type": "finding.confirmed",
  "runId": "red-run-001",
  "findingId": "client-controlled-pricing",
  "summary": "The cart accepts a caller-supplied unit price and carries it into checkout."
}
```

## Blue Team

```json
{
  "type": "handoff.started",
  "runId": "blue-run-002",
  "summary": "Blue Team received the confirmed findings contract and is preparing scoped repairs."
}
```

```json
{
  "type": "patch.started",
  "runId": "blue-run-002",
  "findingId": "client-controlled-pricing",
  "summary": "Derive pricing from the server-side catalog and reject mismatched payloads."
}
```

```json
{
  "type": "patch.applied",
  "runId": "blue-run-002",
  "findingId": "client-controlled-pricing",
  "files": ["src/cart.ts", "tests/price-integrity.spec.ts"]
}
```

```json
{
  "type": "test.passed",
  "runId": "blue-run-002",
  "findingId": "client-controlled-pricing",
  "testName": "rejects a forged INR 1 laptop purchase"
}
```

## Verification

```json
{
  "type": "verify.started",
  "runId": "verify-run-003",
  "summary": "Verification is replaying the same red-team proof scripts."
}
```

```json
{
  "type": "reattack.blocked",
  "runId": "verify-run-003",
  "findingId": "client-controlled-pricing",
  "summary": "The target did not produce an underpriced order when the forged price was replayed."
}
```

## Graph Vocabulary

Keep the graph vocabulary small:

- `scout_feature`
- `risk_area`
- `agent`
- `finding`
- `proof`
- `patch`
- `test`
- `verification`

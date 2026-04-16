# Seeded Vulnerabilities

This document defines the exact vulnerabilities to build for the hackathon MVP. Keep them realistic and narrow.

## Chain A: `₹1 Laptop`

### Vulnerability

The server trusts the client-supplied `price`, `unit_price`, or `line_total` when creating cart items or finalizing checkout.

### Suggested Endpoint Shape

- `POST /api/cart/items`
- `POST /api/checkout`

### Vulnerable Behavior

The request body includes:

```json
{
  "productId": "prod_macbook",
  "quantity": 1,
  "unitPrice": 1
}
```

The server stores or calculates totals from `unitPrice` instead of loading the authoritative product price from the database.

### Exploit Outcome

- Order completes successfully
- Order history shows a premium item purchased for `₹1`
- Attack graph marks `financial_loss` or `integrity_compromise`

### Fix

- Ignore client price fields
- Load price from the product record server-side
- Recompute totals at checkout
- Add a cart integrity check that rejects mismatched totals

### Required Test

Attempt to submit a manipulated price and assert one of:

- The request is rejected
- The order total uses the server-side price instead

## Chain B Step 1: IDOR User Enumeration

### Vulnerability

The app returns user objects for arbitrary IDs without verifying identity or role.

### Suggested Endpoint Shape

- `GET /api/users/:id`
- `GET /api/users?offset=0&limit=50`

### Vulnerable Behavior

Any authenticated user can fetch:

```json
{
  "id": "user_1",
  "email": "admin@raid.local",
  "role": "admin"
}
```

### Exploit Outcome

- Attack agent discovers an admin account identifier
- The graph marks `admin_target_identified`

### Fix

- Restrict non-admin users to self access only
- Filter returned fields by role
- Log and rate-limit enumeration attempts

### Required Test

A normal user requests another user record and receives `403` or a filtered safe response.

## Chain B Step 2: Weak Password Reset

### Vulnerability

Password reset tokens are generated from predictable inputs such as user ID plus timestamp, or the reset endpoint stores a short numeric code without adequate entropy.

### Suggested Endpoint Shape

- `POST /api/auth/reset/request`
- `POST /api/auth/reset/confirm`

### Vulnerable Behavior

The token can be guessed after observing the account identifier and reset time window.

### Exploit Outcome

- Attacker resets the admin password
- Admin session is established
- Admin dashboard becomes accessible

### Fix

- Generate cryptographically random reset tokens
- Hash tokens at rest
- Add expiry and one-time use
- Throttle reset attempts

### Required Test

Repeated guesses or derived tokens fail, while only the server-issued token succeeds.

## Keep These Out Of MVP

Do not ship these in the first version unless the rest is already perfect:

- Full PII exfiltration
- Arbitrary file upload leading to webshell
- Database shell access
- Production credential theft

They are strong ideas, but they add too much flakiness and too much implementation surface for a single hackathon.

## Realism Notes

Make the bugs feel like normal engineering mistakes:

- Reuse DTO fields on the server
- Trust front-end totals "for performance"
- Return a full user model from a convenience route
- Use a deterministic reset token because email is mocked in dev

That realism will make the story land better than obviously cartoonish vulnerabilities.

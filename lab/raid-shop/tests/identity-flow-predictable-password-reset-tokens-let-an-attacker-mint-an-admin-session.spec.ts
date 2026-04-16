import { beforeEach, describe, expect, it } from "vitest";
import { confirmPasswordReset, requestPasswordReset } from "../src/reset.js";
import { getLabState, resetLabState } from "../src/state.js";

describe("identity flow password reset hardening", () => {
  beforeEach(() => {
    resetLabState();
  });

  it("uses random single-use reset tokens that expire and never return an authenticated session", () => {
    const firstRequest = requestPasswordReset("admin@raid.local");
    expect(firstRequest.ok).toBe(true);
    expect(firstRequest.status).toBe(202);

    const state = getLabState();
    const firstToken = state.resetTokens.user_900;
    expect(firstToken.token).toMatch(/^[a-f0-9]{64}$/);
    expect(firstToken.token).not.toBe("user_900-reset-1337");
    expect(firstToken.expiresAt).toBeGreaterThan(Date.now());

    const secondRequest = requestPasswordReset("admin@raid.local");
    expect(secondRequest.ok).toBe(true);
    const rotatedToken = state.resetTokens.user_900;
    expect(rotatedToken.token).not.toBe(firstToken.token);

    const success = confirmPasswordReset("user_900", rotatedToken.token, "new-admin-password");
    expect(success.ok).toBe(true);
    expect(success.status).toBe(200);
    expect(success.body).toEqual({ passwordReset: true });
    expect(success.body).not.toHaveProperty("session");
    expect(success.body).not.toHaveProperty("role");
    expect(state.users.find((entry) => entry.id === "user_900")?.password).toBe("new-admin-password");
    expect(state.resetTokens.user_900).toBeUndefined();

    const replay = confirmPasswordReset("user_900", rotatedToken.token, "attacker-password");
    expect(replay.ok).toBe(false);
    expect(replay.status).toBe(401);
    expect(replay.body.error).toBe("INVALID_RESET_TOKEN");
    expect(state.users.find((entry) => entry.id === "user_900")?.password).toBe("new-admin-password");

    requestPasswordReset("admin@raid.local");
    state.resetTokens.user_900.expiresAt = Date.now() - 1;
    const expiredToken = state.resetTokens.user_900.token;
    const expired = confirmPasswordReset("user_900", expiredToken, "should-not-work");
    expect(expired.ok).toBe(false);
    expect(expired.status).toBe(401);
    expect(expired.body.error).toBe("INVALID_RESET_TOKEN");
    expect(state.resetTokens.user_900).toBeUndefined();
    expect(state.users.find((entry) => entry.id === "user_900")?.password).toBe("new-admin-password");
  });
});

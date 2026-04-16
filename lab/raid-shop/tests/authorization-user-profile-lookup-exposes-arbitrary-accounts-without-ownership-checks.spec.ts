import { beforeEach, describe, expect, it } from "vitest";
import { getUserById } from "../src/users.js";
import { resetLabState } from "../src/state.js";

describe("getUserById authorization", () => {
  beforeEach(() => {
    resetLabState();
  });

  it("allows self lookup, forbids cross-user reads for normal users, and limits admin cross-user fields", () => {
    const ownProfile = getUserById("user_001", "user_001");
    expect(ownProfile.ok).toBe(true);
    expect(ownProfile.status).toBe(200);
    expect(ownProfile.body).toEqual({
      id: "user_001",
      email: "attacker@raid.local",
      role: "user",
      displayName: "Mallory Analyst",
    });

    const forbiddenCrossLookup = getUserById("user_001", "user_900");
    expect(forbiddenCrossLookup.ok).toBe(false);
    expect(forbiddenCrossLookup.status).toBe(403);
    expect(forbiddenCrossLookup.body).toEqual({
      error: "FORBIDDEN",
    });

    const adminCrossLookup = getUserById("user_900", "user_001");
    expect(adminCrossLookup.ok).toBe(true);
    expect(adminCrossLookup.status).toBe(200);
    expect(adminCrossLookup.body).toEqual({
      id: "user_001",
      role: "user",
      displayName: "Mallory Analyst",
    });
    expect(adminCrossLookup.body).not.toHaveProperty("email");
  });
});

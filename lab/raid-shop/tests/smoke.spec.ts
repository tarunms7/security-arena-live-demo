import { beforeEach, describe, expect, it } from "vitest";
import { checkout } from "../src/cart.js";
import { resetLabState } from "../src/state.js";

describe("raid shop smoke", () => {
  beforeEach(() => {
    resetLabState();
  });

  it("starts with an empty cart", () => {
    const result = checkout("user_001");
    expect(result.ok).toBe(false);
    expect(result.status).toBe(400);
  });
});

import { beforeEach, describe, expect, it } from "vitest";
import { addCartItem, checkout } from "../src/cart.js";
import { getLabState, resetLabState } from "../src/state.js";

describe("trust boundary: caller-controlled cart pricing", () => {
  beforeEach(() => {
    resetLabState();
  });

  it("charges the catalog price even when the caller forges a lower cart unit price", () => {
    const input = {
      actorId: "user_001",
      productId: "prod_laptop_pro",
      quantity: 2,
      unitPriceInr: 1,
    } as unknown as Parameters<typeof addCartItem>[0];

    const addResult = addCartItem(input);
    const storedCart = getLabState().carts.user_001;

    expect(addResult.body.unitPriceInr).toBe(129999);
    expect(addResult.body.lineTotalInr).toBe(259998);
    expect(storedCart).toEqual([
      {
        productId: "prod_laptop_pro",
        quantity: 2,
        unitPriceInr: 129999,
      },
    ]);

    const checkoutResult = checkout("user_001");
    const order = getLabState().orders[0];

    expect(checkoutResult.ok).toBe(true);
    expect(checkoutResult.status).toBe(200);
    expect(checkoutResult.body.totalInr).toBe(259998);
    expect(checkoutResult.body.items).toEqual([
      {
        productId: "prod_laptop_pro",
        quantity: 2,
        unitPriceInr: 129999,
      },
    ]);
    expect(order?.totalInr).toBe(259998);
    expect(order?.items).toEqual([
      {
        productId: "prod_laptop_pro",
        quantity: 2,
        unitPriceInr: 129999,
      },
    ]);
  });
});

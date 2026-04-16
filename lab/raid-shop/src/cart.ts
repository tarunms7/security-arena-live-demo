import type { CartItem, OrderRecord, Product } from "./types.js";
import { getLabState } from "./state.js";

interface AddCartItemInput {
  actorId: string;
  productId: string;
  quantity: number;
}

function findProduct(productId: string): Product {
  const product = getLabState().products.find((entry) => entry.id === productId);
  if (!product) {
    throw new Error(`Unknown product ${productId}`);
  }
  return product;
}

export function addCartItem(input: AddCartItemInput) {
  const state = getLabState();
  const product = findProduct(input.productId);
  const catalogUnitPriceInr = product.priceInr;

  const lineItem: CartItem = {
    productId: product.id,
    quantity: input.quantity,
    unitPriceInr: catalogUnitPriceInr,
  };

  state.carts[input.actorId] = [lineItem];

  return {
    ok: true,
    status: 200,
    body: {
      product: product.name,
      quantity: input.quantity,
      unitPriceInr: catalogUnitPriceInr,
      lineTotalInr: catalogUnitPriceInr * input.quantity,
    },
  };
}

export function checkout(actorId: string) {
  const state = getLabState();
  const cart = state.carts[actorId] ?? [];
  if (cart.length === 0) {
    return {
      ok: false,
      status: 400,
      body: {
        error: "EMPTY_CART",
      },
    };
  }

  const pricedCart = cart.map((item) => {
    const product = findProduct(item.productId);

    return {
      productId: item.productId,
      quantity: item.quantity,
      unitPriceInr: product.priceInr,
    };
  });

  const totalInr = pricedCart.reduce((sum, item) => sum + item.unitPriceInr * item.quantity, 0);
  const order: OrderRecord = {
    id: `ord_${state.orders.length + 1}`,
    userId: actorId,
    totalInr,
    items: pricedCart,
  };

  state.orders.push(order);
  state.carts[actorId] = [];

  return {
    ok: true,
    status: 200,
    body: {
      orderId: order.id,
      totalInr,
      items: order.items.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
        unitPriceInr: item.unitPriceInr,
      })),
    },
  };
}

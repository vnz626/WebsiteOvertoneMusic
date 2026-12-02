import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

const STORAGE_KEY = "fp_cart_v1";
const MAX_QTY_PER_ITEM = 10;

const CartContext = createContext(null);

function readCart() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((i) => i && i.productId && i.variantId && Number(i.quantity) > 0)
      .map((i) => ({
        productId: Number(i.productId),
        variantId: Number(i.variantId),
        quantity: Math.min(MAX_QTY_PER_ITEM, Math.max(1, Number(i.quantity))),
      }));
  } catch {
    return [];
  }
}

/** Keranjang disimpan di browser (hanya id varian + jumlah); harga & stok selalu diambil ulang dari server. */
export function CartProvider({ children }) {
  const [items, setItems] = useState(readCart);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      /* penyimpanan penuh / diblokir: keranjang tetap bekerja selama sesi */
    }
  }, [items]);

  const add = useCallback((productId, variantId, quantity = 1, maxStock = MAX_QTY_PER_ITEM) => {
    const cap = Math.max(1, Math.min(MAX_QTY_PER_ITEM, Number(maxStock) || MAX_QTY_PER_ITEM));
    setItems((prev) => {
      const existing = prev.find((i) => i.variantId === Number(variantId));
      if (existing) {
        return prev.map((i) =>
          i.variantId === Number(variantId) ? { ...i, quantity: Math.min(cap, i.quantity + quantity) } : i
        );
      }
      return [...prev, { productId: Number(productId), variantId: Number(variantId), quantity: Math.min(cap, quantity) }];
    });
  }, []);

  const setQuantity = useCallback((variantId, quantity) => {
    setItems((prev) =>
      prev.map((i) =>
        i.variantId === Number(variantId)
          ? { ...i, quantity: Math.min(MAX_QTY_PER_ITEM, Math.max(1, Number(quantity) || 1)) }
          : i
      )
    );
  }, []);

  const remove = useCallback((variantId) => {
    setItems((prev) => prev.filter((i) => i.variantId !== Number(variantId)));
  }, []);

  const removeMany = useCallback((variantIds) => {
    const set = new Set(variantIds.map(Number));
    setItems((prev) => prev.filter((i) => !set.has(i.variantId)));
  }, []);

  const clear = useCallback(() => setItems([]), []);

  const count = useMemo(() => items.reduce((sum, i) => sum + i.quantity, 0), [items]);

  const value = useMemo(
    () => ({ items, count, add, setQuantity, remove, removeMany, clear, maxQuantity: MAX_QTY_PER_ITEM }),
    [items, count, add, setQuantity, remove, removeMany, clear]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart harus dipakai di dalam <CartProvider>");
  return ctx;
}

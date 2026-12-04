"use client";

import type { ServiceOffering } from "@tig/contracts";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { AccountShell, buttonClass, fieldClass, linkClass, Notice, servicePanelClass } from "@/components/account-ui";
import Link from "@/components/site-link";
import { accountMutation, ApiRequestError, errorMessage } from "@/lib/auth-api";

const key = "tig-product-cart";
type CartItem = { id: string; title: string; quantity: number };

function snapshot() {
  try { return localStorage.getItem(key) ?? "[]"; } catch { return "[]"; }
}
function empty() { return "[]"; }
function subscribe(update: () => void) {
  window.addEventListener("tig-cart-change", update);
  window.addEventListener("storage", update);
  return () => {
    window.removeEventListener("tig-cart-change", update);
    window.removeEventListener("storage", update);
  };
}

function parseItems(value: string): CartItem[] {
  try {
    const items: unknown = JSON.parse(value);
    if (Array.isArray(items)) return items.filter((item): item is CartItem => item && typeof item === "object" &&
      typeof item.id === "string" && /^[a-f0-9]{24}$/.test(item.id) && typeof item.title === "string" &&
      Number.isInteger(item.quantity) && item.quantity >= 1 && item.quantity <= 20);
  } catch { return []; }
  return [];
}

function save(items: CartItem[]) {
  localStorage.setItem(key, JSON.stringify(items));
  window.dispatchEvent(new Event("tig-cart-change"));
}

export function AddToCart({ offering }: { offering: ServiceOffering }) {
  const [notice, setNotice] = useState("");
  const [error, setError] = useState(false);
  const capacity = Math.min(20, offering.capacity ?? 20);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const quantity = Number(new FormData(event.currentTarget).get("quantity"));
    try {
      const items = parseItems(snapshot());
      const others = items.filter(({ id }) => id !== offering.id);
      save([...others, { id: offering.id, quantity, title: offering.title }]);
      setError(false);
      setNotice("Added to your cart.");
    } catch {
      setError(true);
      setNotice("Your browser couldn’t save the cart.");
    }
  }
  return <form className={servicePanelClass} onSubmit={submit}>
    {capacity ? <>
      <label className="block">Quantity<input className={fieldClass} name="quantity" type="number" min={1} max={capacity} defaultValue={1} required /></label>
      <button className={buttonClass}>Add to cart</button>
    </> : <p>Currently out of stock.</p>}
    <p><Link className={linkClass} href="/services/cart">View cart</Link></p>
    {notice && <Notice message={notice} error={error} />}
  </form>;
}

export function ProductCart() {
  const items = parseItems(useSyncExternalStore(subscribe, snapshot, empty));
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [signIn, setSignIn] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>, item: CartItem) {
    event.preventDefault();
    setPending(true);
    setError("");
    const fields = new FormData(event.currentTarget);
    try {
      await accountMutation("/me/services", {
        offeringId: item.id, quantity: Number(fields.get("quantity")), shippingAddress: fields.get("shippingAddress"), consent: false,
      });
      save(parseItems(snapshot()).filter(({ id }) => id !== item.id));
      router.push("/services/my");
    } catch (cause) {
      setError(errorMessage(cause));
      setSignIn(cause instanceof ApiRequestError && cause.status === 401);
    } finally { setPending(false); }
  }

  return <AccountShell title="iPhone cart">
    <Link className={linkClass} href="/services/product-selling">Continue shopping</Link>
    {error && <Notice message={error} error />}
    {signIn && <Link className={linkClass} href="/login">Sign in to continue</Link>}
    {items.length ? <p>Each model is checked out as a separate order.</p> : <p>Your cart is empty.</p>}
    {items.map((item) => <form key={item.id} className={servicePanelClass} onSubmit={(event) => void submit(event, item)}>
      <h2 className="text-lg font-semibold">{item.title}</h2>
      <fieldset className="space-y-2" disabled={pending}>
        <label className="block">Quantity<input className={fieldClass} type="number" name="quantity" min={1} max={20} defaultValue={item.quantity} required /></label>
        <label className="block">Shipping address<textarea className={fieldClass} name="shippingAddress" autoComplete="street-address" rows={3} maxLength={500} required /></label>
        <div className="flex flex-wrap items-center gap-3">
          <button className={buttonClass}>Continue to order review</button>
          <button className={linkClass} type="button" onClick={() => save(items.filter(({ id }) => id !== item.id))}>Remove</button>
        </div>
      </fieldset>
    </form>)}
  </AccountShell>;
}

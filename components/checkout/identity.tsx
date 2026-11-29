"use client";
import { flushSync } from "react-dom";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { auth, onAuthStateChanged } from "@/lib/auth";
import { getSupabase } from "@/lib/supabase/client";
export type CheckoutIdentity = {
  uid: string;
  controller: AbortController;
  current: () => boolean;
  token: () => Promise<string>;
};
export function CheckoutIdentityBoundary({
  children,
}: {
  children: (identity: CheckoutIdentity) => ReactNode;
}) {
  const router = useRouter(),
    current = useRef<CheckoutIdentity | null>(null);
  const [owner, setOwner] = useState<CheckoutIdentity | null>(null);
  useEffect(() => {
    const off = onAuthStateChanged(auth, (user) => {
      if (user && current.current?.uid === user.uid) return;
      const old = current.current;
      old?.controller.abort();
      const controller = new AbortController();
      const identity: CheckoutIdentity | null = user
        ? {
            uid: user.uid,
            controller,
            current: () =>
              current.current === identity &&
              !controller.signal.aborted &&
              auth.currentUser?.uid === user.uid,
            token: async () => {
              if (!identity?.current()) throw Error("Account changed");
              const { data, error } = await getSupabase().auth.getSession();
              if (
                error ||
                !identity.current() ||
                data.session?.user.id !== user.uid
              )
                throw Error("Sign in again to continue");
              return data.session.access_token;
            },
          }
        : null;
      current.current = identity;
      if (old) flushSync(() => setOwner(identity));
      else setOwner(identity);
      if (!user) router.replace("/auth/login");
    });
    return () => {
      current.current?.controller.abort();
      current.current = null;
      off();
    };
  }, [router]);
  return owner?.current() ? (
    <div key={owner.uid}>{children(owner)}</div>
  ) : (
    <p role="status" className="card p-8">
      Checking your account…
    </p>
  );
}
export async function checkoutFetch(
  identity: CheckoutIdentity,
  path: string,
  body?: unknown,
) {
  const token = await identity.token();
  if (!identity.current()) throw Error("Account changed");
  const response = await fetch(path, {
    cache: "no-store",
    signal: identity.controller.signal,
    method: body === undefined ? "GET" : "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await response.json();
  if (!identity.current()) throw Error("Account changed");
  if (!response.ok)
    throw Error(data.error || "This request could not complete. Please retry.");
  return data;
}

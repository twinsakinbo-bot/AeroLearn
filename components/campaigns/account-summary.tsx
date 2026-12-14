"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckoutIdentityBoundary,
  checkoutFetch,
  type CheckoutIdentity,
} from "@/components/checkout/identity";
import { expiryText } from "@/lib/retail/contracts";
import {
  remainingDuration,
  type PromotionalGrant,
} from "@/lib/campaigns/contracts";
export function CampaignAccountSummary() {
  return (
    <CheckoutIdentityBoundary>
      {(identity) => <Summary identity={identity} />}
    </CheckoutIdentityBoundary>
  );
}
function Summary({ identity }: { identity: CheckoutIdentity }) {
  const [data, setData] = useState<{
      grants: PromotionalGrant[];
      access: { name: string };
    } | null>(null),
    [error, setError] = useState(false);
  useEffect(() => {
    const load = async () => {
      try {
        const body = await checkoutFetch(identity, "/api/campaigns");
        if (identity.current()) {
          setData(body);
          setError(false);
        }
      } catch {
        if (identity.current()) {
          setData(null);
          setError(true);
        }
      }
    };
    void load();
    const timer = setInterval(() => void load(), 30000);
    return () => clearInterval(timer);
  }, [identity]);
  if (!data?.grants.length && !error) return null;
  return (
    <section
      className="card mb-6 p-5 sm:p-6"
      aria-label="Promotional account summary"
    >
      <p className="text-overline uppercase text-accent">Promotional access</p>
      {error ? (
        <p role="alert" className="mt-2">
          Current promotional status could not be verified. Refresh to check
          your access.
        </p>
      ) : (
        <>
          <h2 className="mt-2 text-h3 font-semibold">{data?.access.name}</h2>
          {data?.grants.map((g) => (
            <p key={g.id} className="mt-3 text-body-sm text-muted">
              {g.name} · {remainingDuration(g.expiresAt)} ·{" "}
              {expiryText(g.expiresAt)}
            </p>
          ))}
        </>
      )}
      <Link className="link-inline mt-4 inline-block" href="/app/promotions">
        View your promotional access
      </Link>
    </section>
  );
}

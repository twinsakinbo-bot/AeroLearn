"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Check,
  Clock,
  Gift,
  ShieldCheck,
} from "lucide-react";
import {
  CheckoutIdentityBoundary,
  checkoutFetch,
  type CheckoutIdentity,
} from "@/components/checkout/identity";
import { expiryText } from "@/lib/retail/contracts";
import type { RetailContext } from "@/lib/retail/contracts";
import {
  remainingDuration,
  type PromotionalGrant,
} from "@/lib/campaigns/contracts";
type Invitation = {
  campaign?: { name: string; description: string; duration_days: number };
  canClaim?: boolean;
  grant?: PromotionalGrant;
  invitationExpiresAt?: string;
};
type Account = {
  access: RetailContext["entitlement"];
  grants: PromotionalGrant[];
  schools: { name: string; expiresAt: string }[];
};
export function CampaignStudent() {
  return (
    <CheckoutIdentityBoundary>
      {(identity) => <Student identity={identity} />}
    </CheckoutIdentityBoundary>
  );
}
function Student({ identity }: { identity: CheckoutIdentity }) {
  const [token, setToken] = useState(""),
    [invitation, setInvitation] = useState<Invitation | null>(null),
    [account, setAccount] = useState<Account | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [welcome, setWelcome] = useState(false),
    [confirmed, setConfirmed] = useState(false);
  const offerVersion = useRef(0);
  const load = useCallback(async () => {
    const data = await checkoutFetch(identity, "/api/campaigns");
    if (identity.current()) setAccount(data);
  }, [identity]);
  const inspect = useCallback(
    async (value: string) => {
      const version = ++offerVersion.current;
      const current = () =>
        identity.current() && offerVersion.current === version;
      setBusy(true);
      setError("");
      setInvitation(null);
      setWelcome(false);
      setConfirmed(false);
      try {
        const data = await checkoutFetch(identity, "/api/campaigns", {
          action: "inspect",
          token: value,
        });
        if (current()) setInvitation(data);
      } catch (e) {
        if (current())
          setError(e instanceof Error ? e.message : "Invitation unavailable.");
      } finally {
        if (current()) setBusy(false);
      }
    },
    [identity],
  );
  useEffect(() => {
    // Fragment is removed before any API call. It is never sent to the server,
    // referer, logs, browser persistence or analytics. Account change unmounts it.
    const value = new URLSearchParams(window.location.hash.slice(1)).get(
      "invite",
    );
    if (window.location.hash)
      window.history.replaceState(null, "", window.location.pathname);
    if (value) {
      setToken(value);
      void inspect(value);
    }
    void load().catch(() => {
      if (identity.current())
        setError("Could not verify your access. Please refresh.");
    });
    const refresh = () => {
      void load().catch(() => {
        if (identity.current()) setAccount(null);
      });
    };
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [identity, inspect, load]);
  async function claim() {
    if (busy || !confirmed) return;
    setBusy(true);
    setError("");
    setWelcome(false);
    try {
      const data = await checkoutFetch(identity, "/api/campaigns", {
        action: "claim",
        token,
      });
      if (identity.current()) {
        setInvitation((old) => ({
          ...old,
          grant: data.grant,
          canClaim: false,
        }));
        setWelcome(data.grantedNew === true);
        await load();
      }
    } catch (e) {
      if (identity.current())
        setError(e instanceof Error ? e.message : "Could not confirm a grant.");
    } finally {
      if (identity.current()) setBusy(false);
    }
  }
  const grant = invitation?.grant,
    name = invitation?.campaign?.name || "Student Early Access";
  const duration = invitation?.campaign?.duration_days;
  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-overline uppercase tracking-widest text-accent">
            Your learning, a little further
          </p>
          <h1 className="mt-2 text-h1 font-semibold">A place to grow.</h1>
        </div>
        <span className="badge-accent">Synthetic preview only</span>
      </header>
      <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
        <section
          className="card relative overflow-hidden p-6 sm:p-9"
          aria-label="Invitation details"
        >
          <div className="mb-7 inline-flex rounded-2xl bg-accent/10 p-4 text-accent">
            <Gift size={30} aria-hidden="true" />
          </div>
          <p className="text-overline uppercase text-accent">
            You bring the curiosity
          </p>
          <h2 className="mt-3 text-h2 font-semibold">{name}</h2>
          <p className="mt-4 text-body text-muted">
            {invitation?.campaign?.description ||
              "An invitation to explore core Pro learning, completely free. Check your invitation to see your verified offer."}
          </p>
          <ul className="mt-7 space-y-4 text-body-sm">
            <li className="flex gap-3">
              <BookOpen
                className="shrink-0 text-accent"
                size={20}
                aria-hidden="true"
              />
              <span>
                Core Pro: approved lessons, up to 200 new bank questions and 3
                full mocks per day. Your saved work stays yours.
              </span>
            </li>
            <li className="flex gap-3">
              <Clock
                className="shrink-0 text-accent"
                size={20}
                aria-hidden="true"
              />
              <span>
                {duration
                  ? `${duration} days from a successful claim.`
                  : "Student Early Access offers 30 days from a successful claim."}{" "}
                Your exact expiry is shown in WAT after confirmation.
              </span>
            </li>
            <li className="flex gap-3">
              <ShieldCheck
                className="shrink-0 text-accent"
                size={20}
                aria-hidden="true"
              />
              <span>
                No card, payment receipt, automatic renewal or charge. Billed AI
                is excluded.
              </span>
            </li>
          </ul>
          <p className="mt-8 border-t border-hairline pt-5 text-caption text-muted">
            Eligibility is verified for your signed-in synthetic account. Active
            paid, permanent and school access holders, and previous recipients
            of this campaign, cannot receive another grant.
          </p>
        </section>
        <section className="card p-6 sm:p-8" aria-label="Claim your invitation">
          <h2 className="text-h3 font-semibold">Your invitation</h2>
          <p className="mt-2 text-body-sm text-muted">
            Invitations are private, account-bound and valid for 15 minutes.
            Admission depends on the current batch.
          </p>
          <form
            className="mt-6"
            onSubmit={(e) => {
              e.preventDefault();
              void inspect(token);
            }}
          >
            <label className="field-label" htmlFor="campaign-token">
              Invitation token
            </label>
            <input
              id="campaign-token"
              type="password"
              className="input-premium w-full"
              value={token}
              onChange={(e) => {
                ++offerVersion.current;
                setBusy(false);
                setToken(e.target.value);
                setInvitation(null);
                setWelcome(false);
                setConfirmed(false);
              }}
              autoComplete="off"
              spellCheck={false}
              maxLength={43}
              required
            />
            <button
              className="btn-secondary mt-3 w-full"
              disabled={busy || token.length !== 43}
            >
              Check invitation
            </button>
          </form>
          {busy && (
            <p role="status" className="mt-4 text-body-sm">
              Verifying with the server…
            </p>
          )}
          {error && (
            <p role="alert" className="mt-4 text-body-sm text-danger">
              {error}
            </p>
          )}
          {invitation && !grant && (
            <div className="mt-5">
              {invitation.canClaim ? (
                <>
                  <p className="text-body-sm">
                    This offer is available to your account. Your place is
                    confirmed only after a successful claim.
                  </p>
                  <label className="mt-4 flex items-start gap-3 text-body-sm">
                    <input
                      type="checkbox"
                      className="mt-1 accent-accent"
                      checked={confirmed}
                      onChange={(e) => setConfirmed(e.target.checked)}
                    />
                    <span>
                      I understand this free access ends after the stated
                      duration, with no automatic payment.
                    </span>
                  </label>
                  <button
                    className="btn-primary mt-5 w-full"
                    disabled={busy || !confirmed}
                    onClick={() => void claim()}
                  >
                    Claim free core Pro{" "}
                    <ArrowRight size={17} aria-hidden="true" />
                  </button>
                </>
              ) : (
                <p role="status" className="text-body-sm">
                  New admissions are unavailable for this invitation. Existing
                  learning and valid access are retained.
                </p>
              )}
            </div>
          )}
          {grant && (
            <div
              className={`mt-6 rounded-xl border p-5 ${welcome ? "border-success/30 bg-success/10 text-success" : "border-hairline"}`}
              role="status"
              data-testid={welcome ? "campaign-welcome" : "campaign-confirmed"}
            >
              <Check size={24} aria-hidden="true" />
              <h3 className="mt-2 font-semibold">
                {welcome ? "Welcome to core Pro!" : "Your grant is recorded"}
              </h3>
              <p className="mt-2 text-body-sm">
                {expiryText(grant.expiresAt)} ·{" "}
                {remainingDuration(grant.expiresAt)}
              </p>
              <p className="mt-3 text-body-sm">
                You will not be charged. Your saved learning stays with your
                account.
              </p>
              <Link
                href="/app/practice"
                className="link-inline mt-4 inline-block"
              >
                Continue learning
              </Link>
            </div>
          )}
        </section>
      </div>
      <section
        className="card p-6 sm:p-8"
        aria-label="Promotional access in your account"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-overline uppercase text-accent">
              In your account
            </p>
            <h2 className="mt-2 text-h3 font-semibold">
              {account?.access.name || "Checking your current access…"}
            </h2>
          </div>
          <button
            className="btn-secondary btn-sm"
            onClick={() =>
              void load().catch(() => setError("Could not refresh access."))
            }
          >
            Refresh access
          </button>
        </div>
        {account && (
          <>
            <p className="mt-2 text-body-sm text-muted">
              {account.access.tier === "basic"
                ? "Basic is ready whenever you are. Your saved learning history is retained."
                : `Current access expiry: ${expiryText(account.access.expiresAt)}`}
            </p>
            {account.schools?.map((school, index) => (
              <p className="mt-4 text-body-sm" key={index}>
                <strong>{school.name} remains active.</strong> School expiry:{" "}
                {expiryText(school.expiresAt)}. School capabilities keep their
                existing terms.
              </p>
            ))}
            {account.grants.length === 0 ? (
              <p className="mt-4 text-body-sm text-muted">
                No promotional grant recorded yet.
              </p>
            ) : (
              <ul className="mt-5 divide-y divide-hairline">
                {account.grants.map((g) => (
                  <li className="py-4" key={g.id}>
                    <strong>{g.name}</strong>
                    <p className="mt-1 text-body-sm text-muted">
                      {remainingDuration(g.expiresAt)} ·{" "}
                      {expiryText(g.expiresAt)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-4 text-caption text-muted">
              A campaign ending does not remove independently earned access.
              Purchases and school access keep their own terms.
            </p>
            <Link href="/app/upgrade" className="link-inline mt-4 inline-block">
              Explore plans when you choose
            </Link>
          </>
        )}
      </section>
    </div>
  );
}

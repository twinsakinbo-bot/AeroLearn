"use client";
import { receiptScreeningText } from "@/lib/receipt-security/contracts";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import {
  CheckoutIdentityBoundary,
  checkoutFetch,
  type CheckoutIdentity,
} from "./identity";
import { ReceiptDownload } from "./checkout";
import { type CheckoutOrder, statusText } from "@/lib/checkout/contracts";
import { naira, expiryText } from "@/lib/retail/contracts";

export default function PaymentReview() {
  return (
    <CheckoutIdentityBoundary>
      {(identity) => <ReviewSession identity={identity} />}
    </CheckoutIdentityBoundary>
  );
}
function ReviewSession({ identity }: { identity: CheckoutIdentity }) {
  const [orders, setOrders] = useState<CheckoutOrder[]>([]),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  const generation = useRef(0);
  const load = useCallback(async () => {
    const ticket = ++generation.current;
    try {
      const data = await checkoutFetch(identity, "/api/checkout?admin=true");
      if (identity.current() && ticket === generation.current) {
        setOrders(data.orders);
        setError("");
      }
    } catch (e) {
      if (identity.current() && ticket === generation.current) {
        setOrders([]);
        setError(
          e instanceof Error ? e.message : "Payment review unavailable.",
        );
      }
    } finally {
      if (identity.current() && ticket === generation.current)
        setLoading(false);
    }
  }, [identity]);
  useEffect(() => {
    void load();
    return () => {
      // Invalidate late queue responses; this is a counter, not a DOM ref.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      generation.current++;
    };
  }, [load]);
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header>
        <p className="text-overline uppercase text-accent">
          Synthetic payment operations
        </p>
        <h1 className="mt-3 text-h1 font-bold">Payment review</h1>
        <p className="mt-3 text-muted">
          Confirm the exact amount and a unique bank transaction before
          approval. A receipt alone is not proof of settlement.
        </p>
      </header>
      <button className="btn-secondary" onClick={() => void load()}>
        Refresh queue
      </button>
      {loading && <p role="status">Loading authorized review queue…</p>}
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      {!loading && !error && !orders.length && (
        <p className="card p-6">No orders to review.</p>
      )}
      {orders.map((order) => (
        <ReviewOrder
          key={`${order.id}:${order.status}:${order.current_receipt}`}
          identity={identity}
          order={order}
          onChange={() => void load()}
        />
      ))}
    </div>
  );
}
function ReviewOrder({
  identity,
  order,
  onChange,
}: {
  identity: CheckoutIdentity;
  order: CheckoutOrder;
  onChange: () => void;
}) {
  const [decision, setDecision] = useState("reject"),
    [amount, setAmount] = useState(""),
    [reference, setReference] = useState(""),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const retry = useRef<{ fingerprint: string; id: string } | null>(null);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const fields =
      decision === "approve"
        ? {
            verifiedAmount: Number(amount),
            transactionReference: reference.trim(),
          }
        : { reason: reason.trim() };
    const payload = {
      action: "review",
      orderId: order.id,
      receiptId: order.current_receipt,
      decision,
      ...fields,
    };
    const fingerprint = JSON.stringify(payload);
    if (retry.current?.fingerprint !== fingerprint)
      retry.current = { fingerprint, id: crypto.randomUUID() };
    setBusy(true);
    setError("");
    try {
      await checkoutFetch(identity, "/api/checkout", {
        ...payload,
        decisionId: retry.current.id,
      });
      if (identity.current()) onChange();
    } catch (e) {
      if (identity.current())
        setError(e instanceof Error ? e.message : "Review could not complete.");
    } finally {
      if (identity.current()) setBusy(false);
    }
  }
  return (
    <section className="card min-w-0 p-6">
      <div className="flex flex-wrap justify-between gap-3">
        <h2 className="text-h3 font-semibold">
          {order.plan_name} · {naira(order.amount)}
        </h2>
        <span className="badge-accent">{statusText[order.status]}</span>
      </div>
      <p className="mt-3 break-all font-mono text-body-sm">{order.reference}</p>
      <p className="mt-2 text-caption text-muted">
        Created {expiryText(order.created_at)} · {order.days} days · catalog{" "}
        {order.catalog_version}
      </p>
      <Link
        className="link-inline mt-3 inline-block"
        href={`/app/checkout/orders/${order.id}`}
      >
        View complete order history
      </Link>
      <ul className="mt-4 space-y-3">
        {order.receipts
          .filter((r) => r.state === "ready")
          .map((r) => (
            <li key={r.id} className="rounded-xl border border-hairline p-4">
              <p className="mb-2 text-body-sm">
                Revision {r.revision}
                {r.id === order.current_receipt
                  ? " · current receipt"
                  : " · retained original"}
              </p>
              <ReceiptDownload
                identity={identity}
                orderId={order.id}
                receiptId={r.id}
                simulated={order.receipt_security?.required}
              />
            </li>
          ))}
      </ul>
      {order.receipt_security?.required && (
        <p role="status" className="mt-4 text-body-sm">Synthetic screening foundation: {receiptScreeningText(order.receipt_security.state)}. Simulated fixtures are not malware screening. Payment decisions remain blocked.</p>
      )}
      {order.status === "pending_verification" && !order.receipt_security?.required && (
        <form onSubmit={submit} className="mt-5 space-y-4">
          <label className="block">
            Decision
            <select
              className="input mt-2 w-full"
              value={decision}
              onChange={(e) => setDecision(e.target.value)}
              disabled={busy}
            >
              <option value="reject">Reject — new receipt required</option>
              <option value="approve">Approve verified payment</option>
            </select>
          </label>
          {decision === "approve" ? (
            <>
              <label className="block">
                Verified amount (NGN)
                <input
                  className="input mt-2 w-full"
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  disabled={busy}
                />
              </label>
              <label className="block">
                Verified bank transaction reference
                <input
                  className="input mt-2 w-full"
                  required
                  maxLength={80}
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  disabled={busy}
                />
              </label>
              <p className="text-caption text-muted">
                Use only synthetic references here. Approval is permanent and
                retries cannot activate the order twice.
              </p>
            </>
          ) : (
            <label className="block">
              Explanation for the learner
              <textarea
                className="input mt-2 w-full"
                required
                minLength={5}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                disabled={busy}
              />
            </label>
          )}
          {error && (
            <p role="alert" className="text-danger">
              {error}
            </p>
          )}
          <button className="btn-primary" disabled={busy}>
            {busy
              ? "Saving verified decision…"
              : decision === "approve"
                ? "Approve verified payment"
                : "Reject with explanation"}
          </button>
        </form>
      )}
      {order.decisions.map((d) => (
        <p key={d.id} className="mt-4 text-body-sm text-muted">
          {d.decision === "approve" ? "Approved" : "Rejected"}{" "}
          {expiryText(d.created_at)}
          {d.reason ? ` · ${d.reason}` : ""}
        </p>
      ))}
    </section>
  );
}

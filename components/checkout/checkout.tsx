"use client";
import { receiptScreeningText } from "@/lib/receipt-security/contracts";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
  UploadCloud,
  X,
} from "lucide-react";
import {
  CheckoutIdentityBoundary,
  checkoutFetch,
  type CheckoutIdentity,
} from "./identity";
import {
  RECEIPT_MAX_BYTES,
  RECEIPT_TYPES,
  statusText,
  type CheckoutOrder,
  type CheckoutPlan,
} from "@/lib/checkout/contracts";
import { naira, expiryText } from "@/lib/retail/contracts";
const PdfPreview = dynamic(() => import("./pdf-preview"), {
  ssr: false,
  loading: () => <p role="status">Loading PDF preview…</p>,
});

export default function Checkout({ orderId }: { orderId?: string }) {
  return (
    <CheckoutIdentityBoundary>
      {(identity) => <CheckoutSession identity={identity} orderId={orderId} />}
    </CheckoutIdentityBoundary>
  );
}
function CheckoutSession({
  identity,
  orderId,
}: {
  identity: CheckoutIdentity;
  orderId?: string;
}) {
  const router = useRouter(),
    loadTicket = useRef(0),
    createId = useRef<{ plan: string; id: string } | null>(null);
  const [plans, setPlans] = useState<CheckoutPlan[]>([]),
    [orders, setOrders] = useState<CheckoutOrder[]>([]),
    [order, setOrder] = useState<CheckoutOrder | null>(null);
  const [planId, setPlanId] = useState("term"),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [celebrate, setCelebrate] = useState(false);
  const load = useCallback(async () => {
    const ticket = ++loadTicket.current;
    try {
      const d = await checkoutFetch(
        identity,
        orderId ? `/api/checkout?order=${orderId}` : "/api/checkout",
      );
      if (!identity.current() || ticket !== loadTicket.current) return;
      if (orderId) setOrder(d);
      else {
        setPlans(d.plans);
        setOrders(d.orders);
      }
      setError("");
    } catch (e) {
      if (identity.current() && ticket === loadTicket.current)
        setError(e instanceof Error ? e.message : "Checkout unavailable.");
    } finally {
      if (identity.current() && ticket === loadTicket.current)
        setLoading(false);
    }
  }, [identity, orderId]);
  useEffect(() => {
    const plan = new URLSearchParams(location.search).get("plan");
    if (["weekly", "monthly", "term", "annual"].includes(plan || ""))
      setPlanId(plan!);
    void load();
    const timer = orderId ? setInterval(() => void load(), 5000) : null;
    return () => {
      // This ref is a generation counter, not a DOM reference. Invalidate late reads.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      loadTicket.current++;
      if (timer) clearInterval(timer);
    };
  }, [load, orderId]);
  useEffect(() => {
    if (order?.status !== "approved" || order.access?.tier !== "pro") return;
    let live = true;
    void checkoutFetch(identity, "/api/checkout", {
      action: "claim_welcome",
      orderId: order.id,
    })
      .then((d) => {
        if (
          live &&
          identity.current() &&
          d.celebrate &&
          !matchMedia("(prefers-reduced-motion: reduce)").matches
        )
          setCelebrate(true);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [identity, order?.id, order?.status, order?.access?.tier]);
  async function create(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    if (createId.current?.plan !== planId)
      createId.current = { plan: planId, id: crypto.randomUUID() };
    try {
      const d = await checkoutFetch(identity, "/api/checkout", {
        action: "create",
        orderId: createId.current.id,
        planId,
      });
      if (identity.current()) router.push(`/app/checkout/orders/${d.id}`);
    } catch (e) {
      if (identity.current())
        setError(e instanceof Error ? e.message : "Could not create an order.");
    } finally {
      if (identity.current()) setBusy(false);
    }
  }
  if (loading)
    return (
      <p role="status" className="card p-8">
        Loading your checkout…
      </p>
    );
  const selected = plans.find((p) => p.id === planId);
  const approved = order?.status === "approved";
  return (
    <div
      className="mx-auto max-w-6xl space-y-7 pb-8"
      data-testid="secure-checkout"
    >
      <header>
        <Link href="/app/upgrade" className="link-inline text-body-sm">
          ← Your plans
        </Link>
        <p className="mt-6 text-overline uppercase tracking-widest text-accent">
          AeroLearn · {order ? "Your subscription order" : "Secure checkout"}
        </p>
        <h1 className="mt-3 text-h1 font-bold tracking-tight">
          {approved && order.access?.tier === "pro"
            ? "Welcome to AeroLearn Pro"
            : approved
              ? "Your payment history"
              : order
                ? "One step closer to your goals"
                : "Invest in your next chapter"}
        </h1>
        <p className="mt-3 max-w-2xl text-muted">
          {approved
            ? "Your payment has been verified. Your learning history stays with you."
            : "One bank transfer. A clear review process. Your subscription starts only after payment is verified."}
        </p>
      </header>
      <p
        role="note"
        className="rounded-xl border border-warn/30 bg-warn/5 px-4 py-3 text-body-sm"
      >
        Private checkout preview. All payment details here are synthetic. Do not
        make a real transfer.
      </p>
      {error && (
        <div role="alert" className="card border-danger/30 p-5">
          <p className="text-danger">{error}</p>
          <button onClick={() => void load()} className="btn-secondary mt-3">
            <RefreshCw size={16} /> Retry status
          </button>
        </div>
      )}
      {approved && order && (
        <section
          aria-label="Approved subscription"
          className={`relative overflow-hidden rounded-2xl border border-success/30 bg-success/5 p-7 text-center sm:p-10 ${celebrate ? "checkout-celebrate" : ""}`}
        >
          <span className="checkout-check mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-success text-white">
            <Check size={42} aria-hidden="true" />
          </span>
          {celebrate && (
            <div aria-hidden="true" className="checkout-confetti">
              {Array.from({ length: 12 }, (_, n) => (
                <i
                  key={n}
                  style={{
                    left: `${5 + n * 8}%`,
                    animationDelay: `${n * 40}ms`,
                    backgroundColor: n % 2 ? "#16a34a" : "#f59e0b",
                  }}
                />
              ))}
            </div>
          )}
          <h2 className="mt-5 text-h2 font-semibold text-success">
            Payment approved
          </h2>
          <p className="mt-3 font-medium">
            {order.plan_name} · {naira(order.amount)}
          </p>
          <p className="mt-2 text-muted">
            {order.granted_expires_at
              ? `Purchased access expires: ${expiryText(order.granted_expires_at)}`
              : "Your existing permanent purchased access is preserved."}
          </p>
          {order.access?.tier !== "pro" && (
            <p className="mt-3 text-muted">
              This is a past approval. Check your current plan for today’s
              access.
            </p>
          )}
          <Link href="/app/practice" className="btn-primary mt-6">
            Start learning <ArrowRight size={17} />
          </Link>
        </section>
      )}
      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="min-w-0 space-y-6">
          {!order && (
            <form onSubmit={create} className="card p-6 sm:p-8">
              <Step n="1" title="Choose your learning time" />
              <p className="mb-5 text-body-sm text-muted">
                The same core Pro learning, whichever duration you choose. Basic
                remains free.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                {plans.map((p) => (
                  <label
                    key={p.id}
                    className={`relative cursor-pointer rounded-xl border p-5 focus-within:ring-2 focus-within:ring-accent ${planId === p.id ? "border-accent bg-accent/5 ring-1 ring-accent" : "border-hairline"}`}
                  >
                    <input
                      className="sr-only"
                      type="radio"
                      name="plan"
                      value={p.id}
                      checked={planId === p.id}
                      onChange={() => setPlanId(p.id)}
                      disabled={busy}
                    />
                    <span className="flex items-center justify-between gap-2 font-semibold">
                      {p.name}
                      {p.recommended && (
                        <span className="badge-accent">Recommended</span>
                      )}
                    </span>
                    <span className="mt-3 block text-h3 font-bold">
                      {naira(p.amount)}
                    </span>
                    <span className="mt-1 block text-body-sm text-muted">
                      {p.days} days · no automatic renewal
                    </span>
                  </label>
                ))}
              </div>
              <button
                type="submit"
                disabled={busy || !selected}
                className="btn-primary mt-6 w-full"
              >
                {busy ? "Preparing your order…" : "Continue to payment"}
                <ArrowRight size={17} />
              </button>
            </form>
          )}
          {order && (
            <>
              <section className="card p-6 sm:p-8">
                <Step n="1" title="Your bank transfer details" />
                <dl className="divide-y divide-hairline">
                  {[
                    ["Bank", order.payment_snapshot.bank_name],
                    ["Account name", order.payment_snapshot.account_name],
                    ["Account number", order.payment_snapshot.account_number],
                    ["Exact amount", naira(order.amount)],
                    ["Order reference", order.reference],
                  ].map(([label, value]) => (
                    <CopyRow
                      key={`${label}:${value}`}
                      label={label}
                      value={value}
                    />
                  ))}
                </dl>
                <ol className="mt-6 list-decimal space-y-2 pl-5 text-body-sm text-muted">
                  <li>Use the exact amount and order reference shown above.</li>
                  <li>
                    Keep your transfer confirmation and submit a clear receipt
                    below.
                  </li>
                  <li>
                    We verify the transfer before enabling your purchased
                    subscription. Nothing renews automatically.
                  </li>
                </ol>
              </section>
              <section className="card p-6 sm:p-8">
                <Step n="2" title="Your payment status" />
                <p
                  className={`inline-flex rounded-full px-3 py-1 text-body-sm font-semibold ${approved ? "bg-success/10 text-success" : order.status === "rejected" ? "bg-danger/10 text-danger" : "bg-accent/10 text-accent"}`}
                  role="status"
                >
                  {statusText[order.status]}
                </p>
                {order.receipt_security?.required && (
                  <p role="status" className="mt-3 text-body-sm">Synthetic quarantine: {receiptScreeningText(order.receipt_security.state)}. No real screening has occurred. Payment decisions remain blocked.</p>
                )}
                <dl className="mt-5 grid gap-4 text-body-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-muted">Order created</dt>
                    <dd className="mt-1">{expiryText(order.created_at)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Receipt submitted</dt>
                    <dd className="mt-1">
                      {order.submitted_at
                        ? expiryText(order.submitted_at)
                        : "Not yet submitted"}
                    </dd>
                  </div>
                </dl>
                {order.status === "pending_verification" && (
                  <p className="mt-4 text-body-sm text-muted">
                    {order.receipt_security?.required
                      ? "Your original remains in private quarantine. No real screening or payment decision is available in this synthetic preview."
                      : "Your receipt is safely stored and awaiting a payment administrator’s review. Refresh or sign in again using this order link to check its status."}
                  </p>
                )}
                {order.status === "rejected" && (
                  <div
                    role="alert"
                    className="mt-5 rounded-xl border border-danger/30 bg-danger/5 p-4"
                  >
                    <h3 className="font-semibold">Please send a new receipt</h3>
                    <p className="mt-2 text-body-sm">
                      {order.rejection_reason}
                    </p>
                    <p className="mt-2 text-caption text-muted">
                      The original receipt and review are retained. Your new
                      submission creates another revision.
                    </p>
                  </div>
                )}
              </section>
              {["awaiting_payment", "receipt_submitted", "rejected"].includes(
                order.status,
              ) && (
                <ReceiptUpload
                  identity={identity}
                  order={order}
                  onChange={() => void load()}
                />
              )}
              {order.receipts.length > 0 && (
                <section className="card p-6">
                  <h2 className="text-h3 font-semibold">
                    Receipt & decision history
                  </h2>
                  <ul className="mt-4 divide-y divide-hairline">
                    {order.receipts.map((r) => (
                      <li key={r.id} className="py-4">
                        <div className="flex flex-wrap justify-between gap-3">
                          <span>
                            Receipt revision {r.revision}
                            <span className="mt-1 block text-caption text-muted">
                              {r.mime === "application/pdf"
                                ? "PDF"
                                : r.mime
                                    .replace("image/", "")
                                    .toUpperCase()}{" "}
                              · {(r.bytes / 1024).toFixed(1)} KiB ·{" "}
                              {expiryText(r.created_at)}
                            </span>
                          </span>
                          {r.state === "ready" && (
                            <ReceiptDownload
                              identity={identity}
                              orderId={order.id}
                              receiptId={r.id}
                              simulated={order.receipt_security?.required}
                            />
                          )}
                        </div>
                        {order.decisions
                          .filter((d) => d.receipt_id === r.id)
                          .map((d) => (
                            <p
                              key={d.id}
                              className="mt-3 text-body-sm text-muted"
                            >
                              {d.decision === "approve"
                                ? "Approved"
                                : "Rejected"}{" "}
                              · {expiryText(d.created_at)}
                              {d.reason ? ` · ${d.reason}` : ""}
                            </p>
                          ))}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
        </div>
        <aside
          className="card min-w-0 p-6 lg:sticky lg:top-6"
          aria-label="Subscription summary"
        >
          <p className="text-overline uppercase text-muted">
            Your subscription
          </p>
          <h2 className="mt-3 text-h3 font-semibold">
            {order?.plan_name || selected?.name || "Choose a plan"}
          </h2>
          <p className="mt-5 text-[2.25rem] font-bold tracking-tight">
            {naira(order?.amount || selected?.amount || 0)}
          </p>
          <p className="mt-1 text-body-sm text-muted">
            {order?.days || selected?.days || "—"} days · one payment
          </p>
          <ul className="my-6 space-y-3 border-y border-hairline py-6 text-body-sm">
            {[
              "Core Pro learning access",
              "Approved lessons & worked review",
              "Your learning history stays safe",
              "No automatic renewal",
            ].map((t) => (
              <li key={t} className="flex gap-2">
                <CheckCircle2 size={17} className="shrink-0 text-success" />
                {t}
              </li>
            ))}
          </ul>
          <p className="flex gap-2 text-caption text-muted">
            <LockKeyhole size={16} className="shrink-0" />
            Your receipt is private. Uploading it never activates a
            subscription.
          </p>
          <p className="mt-4 flex gap-2 text-caption text-muted">
            <ShieldCheck size={16} className="shrink-0" />
            Payment details and pricing are saved with your order.
          </p>
        </aside>
      </div>
      {!order && orders.length > 0 && (
        <section className="card p-6">
          <h2 className="text-h3 font-semibold">Your recent orders</h2>
          <ul className="mt-3 divide-y divide-hairline">
            {orders.map((o) => (
              <li key={o.id}>
                <Link
                  href={`/app/checkout/orders/${o.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 py-4"
                >
                  <span>
                    {o.plan_name}
                    <span className="mt-1 block text-caption text-muted">
                      {expiryText(o.created_at)}
                    </span>
                  </span>
                  <span className="text-body-sm">
                    {naira(o.amount)} · {statusText[o.status]} →
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
function Step({ n, title }: { n: string; title: string }) {
  return (
    <h2 className="mb-5 flex items-center gap-3 text-h3 font-semibold">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent/10 text-body-sm text-accent">
        {n}
      </span>
      {title}
    </h2>
  );
}
function CopyRow({ label, value }: { label: string; value: string }) {
  const feedbackId = useId(),
    manualId = useId();
  const attempt = useRef(0);
  const [feedback, setFeedback] = useState<{
    kind: "success" | "failed" | "unavailable";
    attempt: number;
  } | null>(null);
  async function copy() {
    const currentAttempt = ++attempt.current;
    try {
      if (typeof navigator.clipboard?.writeText !== "function") {
        setFeedback({ kind: "unavailable", attempt: currentAttempt });
        return;
      }
      await navigator.clipboard.writeText(value);
      if (currentAttempt === attempt.current)
        setFeedback({ kind: "success", attempt: currentAttempt });
    } catch {
      if (currentAttempt === attempt.current)
        setFeedback({ kind: "failed", attempt: currentAttempt });
    }
  }
  const manual = feedback && feedback.kind !== "success";
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-4">
      <dt className="text-body-sm text-muted">{label}</dt>
      <dd className="min-w-0 max-w-full font-semibold">
        <div className="flex min-w-0 items-center justify-end gap-2">
          <span className="min-w-0 select-text break-words text-right">
            {value}
          </span>
          <button
            type="button"
            className="btn-ghost shrink-0"
            aria-label={`Copy ${label.toLowerCase()}`}
            aria-describedby={feedbackId}
            onClick={() => void copy()}
          >
            {feedback?.kind === "success" ? (
              <Check size={16} />
            ) : (
              <Copy size={16} />
            )}
          </button>
        </div>
        <p
          id={feedbackId}
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className={`${feedback ? "mt-2" : ""} text-body-sm font-normal ${manual ? "text-danger" : "text-success"}`}
        >
          {feedback && (
            <span key={feedback.attempt}>
              {feedback.kind === "success"
                ? `${label} copied.`
                : `${feedback.kind === "unavailable" ? "Automatic copying is unavailable in this browser." : "Copy failed. Your browser did not allow clipboard access."} Use the field below: focus it to select the value, then press Ctrl+C (Command+C on Mac), or use your device’s Copy menu.`}
            </span>
          )}
        </p>
        {manual && (
          <div className="mt-3">
            <label htmlFor={manualId} className="text-body-sm font-normal">
              {label} for manual copying
            </label>
            <input
              id={manualId}
              aria-describedby={feedbackId}
              className="mt-2 w-full min-w-0 rounded-lg border border-hairline bg-surface-sunken px-3 py-2 font-mono text-body-sm text-foreground"
              readOnly
              value={value}
              onFocus={(e) => e.currentTarget.select()}
              onClick={(e) => e.currentTarget.select()}
            />
          </div>
        )}
      </dd>
    </div>
  );
}
function ReceiptUpload({
  identity,
  order,
  onChange,
}: {
  identity: CheckoutIdentity;
  order: CheckoutOrder;
  onChange: () => void;
}) {
  const [file, setFile] = useState<File | null>(null),
    [url, setUrl] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [progress, setProgress] = useState(0);
  const uploadId = useRef(crypto.randomUUID()),
    input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!file) {
      setUrl("");
      return;
    }
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  function select(f?: File) {
    setError("");
    setProgress(0);
    if (!f) {
      setFile(null);
      return;
    }
    if (f.size > RECEIPT_MAX_BYTES || !f.size) {
      setFile(null);
      if (input.current) input.current.value = "";
      setError("Choose a receipt up to 5 MiB.");
      return;
    }
    if (!(RECEIPT_TYPES as readonly string[]).includes(f.type)) {
      setFile(null);
      if (input.current) input.current.value = "";
      setError("Use PNG, JPEG, WebP or PDF.");
      return;
    }
    uploadId.current = crypto.randomUUID();
    setFile(f);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      let receiptId = order.current_receipt;
      if (file) {
        const token = await identity.token();
        if (!identity.current()) return;
        const uploaded: CheckoutOrder = await new Promise((resolve, reject) => {
          const xhr = new XMLHttpRequest(),
            abort = () => xhr.abort();
          identity.controller.signal.addEventListener("abort", abort, {
            once: true,
          });
          xhr.open("POST", `/api/checkout/orders/${order.id}/receipt`);
          xhr.setRequestHeader("Authorization", `Bearer ${token}`);
          xhr.setRequestHeader("Content-Type", file.type);
          xhr.setRequestHeader("X-Upload-Id", uploadId.current);
          xhr.upload.onprogress = (e) => {
            if (identity.current() && e.lengthComputable)
              setProgress(Math.round((e.loaded / e.total) * 100));
          };
          xhr.onloadend = () =>
            identity.controller.signal.removeEventListener("abort", abort);
          xhr.onload = () => {
            try {
              const d = JSON.parse(xhr.responseText);
              if (xhr.status >= 200 && xhr.status < 300) resolve(d);
              else
                reject(Error(d.error || "The receipt could not be uploaded."));
            } catch {
              reject(Error("The receipt could not be uploaded."));
            }
          };
          xhr.onerror = () =>
            reject(Error("Upload interrupted. Keep this page open and retry."));
          xhr.onabort = () => reject(Error("Upload cancelled."));
          xhr.send(file);
        });
        receiptId = uploaded.current_receipt;
      }
      if (!receiptId) throw Error("Choose a receipt first.");
      await checkoutFetch(identity, "/api/checkout", {
        action: "submit",
        orderId: order.id,
        receiptId,
      });
      if (identity.current()) {
        setFile(null);
        onChange();
      }
    } catch (e) {
      if (identity.current())
        setError(
          e instanceof Error
            ? e.message
            : "Your receipt could not be submitted.",
        );
    } finally {
      if (identity.current()) setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="card p-6 sm:p-8">
      <Step
        n="3"
        title={
          order.status === "rejected"
            ? "Submit a new receipt"
            : "Upload your receipt"
        }
      />
      <p className="mb-4 text-body-sm text-muted">
        PNG, JPEG, WebP or PDF · up to 5 MiB. Choose a clear receipt showing the
        amount and transfer reference.
      </p>
      <label className="flex cursor-pointer flex-col items-center rounded-xl border-2 border-dashed border-hairline bg-surface-sunken p-7 text-center">
        <UploadCloud size={30} className="text-accent" />
        <span className="mt-3 font-semibold">
          {file ? "Replace receipt" : "Choose receipt"}
        </span>
        <input
          ref={input}
          type="file"
          accept={RECEIPT_TYPES.join(",")}
          className="mt-4 max-w-full text-body-sm"
          aria-label="Receipt file"
          disabled={busy}
          onChange={(e) => select(e.target.files?.[0])}
        />
      </label>
      {file && (
        <div className="mt-4 rounded-xl border border-hairline p-4">
          <div className="mb-3 flex min-w-0 items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="break-all text-body-sm font-medium">{file.name}</p>
              <p className="text-caption text-muted">
                {(file.size / 1024).toFixed(1)} KiB
              </p>
            </div>
            <button
              type="button"
              className="btn-ghost"
              aria-label="Remove receipt"
              disabled={busy}
              onClick={() => {
                setFile(null);
                if (input.current) input.current.value = "";
              }}
            >
              <X size={18} />
            </button>
          </div>
          {order.receipt_security?.required ? (
            <p role="status">Original preview withheld during quarantine. Any later simulated fixture is not a rendered receipt or malware-screening result.</p>
          ) : file.type === "application/pdf" ? (
            <>
              <p className="mb-2 flex items-center gap-2 text-body-sm">
                <FileText size={18} />
                PDF receipt preview
              </p>
              <PdfPreview file={file} />
            </>
          ) : (
            // Local blob previews must never pass through an image optimizer.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={url}
              alt="Selected receipt preview"
              className="max-h-72 w-full rounded-lg object-contain"
            />
          )}
        </div>
      )}
      {busy && (
        <div className="mt-4">
          <label htmlFor="receipt-progress" className="text-body-sm">
            Uploading receipt: {progress}%
          </label>
          <progress
            id="receipt-progress"
            max={100}
            value={progress}
            className="mt-2 h-2 w-full accent-accent"
          />
        </div>
      )}
      {error && (
        <p role="alert" className="mt-4 text-body-sm text-danger">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy || (!file && order.status !== "receipt_submitted")}
        className="btn-primary mt-5 w-full"
      >
        {busy ? "Securing your receipt…" : "Submit receipt for verification"}
        <ArrowRight size={17} />
      </button>
      <p className="mt-3 text-caption text-muted">
        {order.receipt_security?.required
          ? "Synthetic quarantine only. No real screening is available; payment decisions remain blocked."
          : "Your access changes only after an administrator confirms the bank transaction."}
      </p>
    </form>
  );
}
export function ReceiptDownload({
  identity,
  orderId,
  receiptId,
  simulated = false,
}: {
  identity: CheckoutIdentity;
  orderId: string;
  receiptId: string;
  simulated?: boolean;
}) {
  const [error, setError] = useState("");
  async function download() {
    try {
      const token = await identity.token();
      if (!identity.current()) return;
      const r = await fetch(
        `/api/checkout/orders/${orderId}/receipt?revision=${receiptId}`,
        {
          cache: "no-store",
          signal: identity.controller.signal,
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!r.ok) throw Error("Receipt unavailable. Try again.");
      if (r.headers.has("X-Receipt-Screening") && !simulated)
        throw Error("Simulated fixture only; this is not a rendered receipt or malware-screening result. Use the labeled synthetic fixture API for review.");
      const blob = await r.blob();
      if (!identity.current()) return;
      const url = URL.createObjectURL(blob),
        a = document.createElement("a");
      a.href = url;
      a.download = simulated ? "SIMULATED-NOT-A-RECEIPT.png" : "receipt";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      if (identity.current())
        setError(e instanceof Error ? e.message : "Receipt unavailable.");
    }
  }
  return (
    <div>
      <button
        type="button"
        className="link-inline text-body-sm"
        onClick={() => void download()}
      >
        {simulated ? "Download simulated fixture (not receipt)" : "Download private receipt"}
      </button>
      {simulated && <p className="text-caption">Fixture preview only, not malware screening or a rendering of your receipt.</p>}
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

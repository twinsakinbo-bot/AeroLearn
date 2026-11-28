"use client";
import { useEffect, useState } from "react";
import { auth, onAuthStateChanged } from "@/lib/auth";
import type { CostReport } from "@/lib/institutional/ai-cost-http";
import { reportTime } from "@/lib/institutional/report-time";
const money = (micros: string | null, currency: string) =>
  micros === null
    ? "Unknown"
    : `${currency} ${(BigInt(micros) / 1000000n).toString()}.${(BigInt(micros) % 1000000n).toString().padStart(6, "0")}`;
export default function CostPanel() {
  const [uid, setUid] = useState(""),
    [day, setDay] = useState(""),
    [offset, setOffset] = useState(0),
    [revision, setRevision] = useState(0),
    [report, setReport] = useState<CostReport | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const [event, setEvent] = useState(""),
    [input, setInput] = useState(""),
    [output, setOutput] = useState(""),
    [cached, setCached] = useState(""),
    [evidence, setEvidence] = useState("");
  async function request(query: string, body?: unknown, signal?: AbortSignal) {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw Error("Sign in as an authorized operator.");
    const response = await fetch("/api/institutional/ai-costs" + query, {
      cache: "no-store",
      signal,
      method: body ? "POST" : "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error || "Finance unavailable.");
    return data;
  }
  useEffect(() => onAuthStateChanged(auth, (u) => setUid(u?.uid || "")), []);
  useEffect(() => {
    const refresh = () => setRevision((x) => x + 1);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  useEffect(() => {
    setReport(null);
    setError("");
    setLoading(true);
    if (!uid) return;
    const c = new AbortController();
    void request(
      "?" +
        new URLSearchParams({
          offset: String(offset),
          ...(day ? { day } : {}),
        }),
      undefined,
      c.signal,
    )
      .then((data) => {
        if (!c.signal.aborted) setReport(data);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [uid, day, offset, revision]);
  function selectEvent(id: string) {
    setEvent(id);
    setInput("");
    setOutput("");
    setCached("");
    setEvidence("");
    setMessage("");
  }
  async function command(action: "recover" | "reconcile") {
    if (
      !confirm(
        action === "reconcile"
          ? "Confirm these are final provider-billed units supported by the referenced evidence. Never submit an estimated zero."
          : "Recover stale accounting state. Dispatched costs remain reserved and unknown.",
      )
    )
      return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await request("", {
        action,
        event_id: event,
        ...(action === "reconcile"
          ? {
              units: {
                input: Number(input),
                output: Number(output),
                cached: Number(cached),
              },
              evidence_ref: evidence,
            }
          : {}),
      });
      setMessage(
        "Financial state updated. Original reservation and pricing version retained.",
      );
      setRevision((x) => x + 1);
    } catch (e) {
      setReport(null);
      setError(e instanceof Error ? e.message : "Reconciliation failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      <header>
        <h1 className="text-2xl font-bold">Internal AI costs</h1>
        <p className="mt-2 text-muted">
          Owner-controlled operators only. Source currency; six decimal places.
          No currency conversion, student identities, prompts, responses or
          images.
        </p>
      </header>
      <section className="card flex flex-wrap items-end gap-4 p-4">
        <label>
          Ledger day (WAT)
          <input
            className="input-premium block"
            aria-label="Ledger day WAT"
            type="date"
            value={day}
            onChange={(e) => {
              setDay(e.target.value);
              setOffset(0);
            }}
          />
        </label>
        <button
          className="btn-secondary"
          onClick={() => setRevision((x) => x + 1)}
        >
          Refresh costs
        </button>
      </section>
      {loading && (
        <p role="status" className="card p-4">
          Loading authoritative cost counters…
        </p>
      )}
      {error && (
        <p role="alert" className="card border-danger p-4">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="card p-4">
          {message}
        </p>
      )}
      {report && (
        <>
          <section className="card space-y-2 p-4">
            <h2 className="text-xl font-semibold">Execution controls</h2>
            <p>
              AI finance: {report.controls.enabled ? "Enabled" : "Disabled"} ·
              School AI:{" "}
              {report.controls.school_enabled
                ? "Explicitly enabled"
                : "Disabled"}{" "}
              · External providers:{" "}
              {report.controls.external_enabled
                ? "Explicitly enabled"
                : "Disabled"}{" "}
              · Background AI:{" "}
              {report.controls.system_enabled
                ? "Explicitly enabled"
                : "Disabled"}
            </p>
            <p className="text-sm text-muted">
              {report.day}, Africa/Lagos. Uncertain and dispatched amounts
              remain held. A missing usage record is never a zero-cost request.
              Protected learners remain blocked.
            </p>
          </section>
          {report.prices.length > 0 &&
            report.prices.every((p) => p.provider === "stub") && (
              <p role="status" className="card p-4 font-semibold">
                Synthetic software fixtures only. These are not real provider
                prices or school quotes.
              </p>
            )}
          {report.school_budgets.map((s) => (
            <section key={s.institution_id} className="card space-y-2 p-4">
              <h2 className="text-xl font-semibold">
                {s.school}: shared school daily budget
              </h2>
              <p>
                All cohorts and terms share this WAT-day cap:{" "}
                {money(s.daily_limit, s.currency)}.
              </p>
              <p>
                Settled {money(s.settled, s.currency)} · reserved{" "}
                {money(s.reserved, s.currency)} ·{" "}
                {s.enabled ? "Budget enabled" : "Budget disabled"}
              </p>
              <p>
                Per-account across all school terms: {s.learner_daily_calls}{" "}
                reservations / {money(s.learner_daily_limit, s.currency)} daily.
              </p>
              <p>
                {s.warnings_enabled
                  ? `Warnings ${s.warning_percent}%; optional review pause ${s.pause_percent}%.`
                  : "Thresholds not enabled."}
              </p>
              {s.warnings_enabled &&
                (BigInt(s.reserved) + BigInt(s.settled)) * 100n >=
                  BigInt(s.daily_limit) * BigInt(s.warning_percent) && (
                  <p role="status">
                    Shared school budget warning threshold reached.
                  </p>
                )}
            </section>
          ))}
          <section className="card space-y-3 p-4">
            <h2 className="text-xl font-semibold">Versioned approved prices</h2>
            {report.prices.map((p) => (
              <div className="break-words rounded border p-3" key={p.id}>
                <p className="font-semibold">
                  {p.provider} / {p.model} · {p.modality} · {p.version} ·{" "}
                  {p.revoked
                    ? "Revoked — no new provider work"
                    : "Configured version"}
                </p>
                <p>
                  Per million{" "}
                  {p.modality === "audio" ? "billable bytes" : "tokens"}: input{" "}
                  {money(p.input_rate, p.currency)}, output{" "}
                  {money(p.output_rate, p.currency)}, cached{" "}
                  {money(p.cached_rate, p.currency)}.
                </p>
                <p>
                  Approved input ceiling {p.max_input_units}, output ceiling{" "}
                  {p.max_output_units}; input bytes at most {p.max_input_bytes};
                  images at most {p.max_images}.
                </p>
              </div>
            ))}
            {!report.prices.length && (
              <p>No approved model prices are configured.</p>
            )}
          </section>
          {!report.policies.length && (
            <p className="card p-4">
              No approved budgets are configured. Provider execution fails
              closed.
            </p>
          )}
          {report.policies.map((p) => (
            <section
              key={p.id}
              className="card space-y-3 p-4"
              data-policy={p.id}
            >
              <h2 className="text-xl font-semibold">{p.school}</h2>
              <p className="break-all text-sm text-muted">
                Policy {p.id} · {p.enabled ? "Enabled" : "Disabled"} ·{" "}
                {reportTime(p.starts_at)} to {reportTime(p.ends_at)}
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <h3 className="font-semibold">Daily spending</h3>
                  <p>Settled: {money(p.daily_settled, p.currency)}</p>
                  <p>Reserved: {money(p.daily_reserved, p.currency)}</p>
                  <p>Limit: {money(p.daily_limit, p.currency)}</p>
                </div>
                <div>
                  <h3 className="font-semibold">Term spending</h3>
                  <p>Settled: {money(p.term_settled, p.currency)}</p>
                  <p>Reserved: {money(p.term_reserved, p.currency)}</p>
                  <p>Limit: {money(p.term_limit, p.currency)}</p>
                </div>
              </div>
              <p>
                Uncertain reservation exposure:{" "}
                {money(p.uncertain_reserved, p.currency)}. In flight / held:{" "}
                {p.in_flight}.
              </p>
              <p>
                Per-account daily cap: {p.learner_daily_calls} reservations and{" "}
                {money(p.learner_daily_limit, p.currency)}.
              </p>
              <p>
                {p.warnings_enabled
                  ? `Warnings at ${p.warning_percent}%; optional review pauses at ${p.pause_percent}%.`
                  : "Warning and optional-review thresholds are not approved/enabled."}
              </p>
              {p.warning && (
                <p role="status" className="font-semibold">
                  Approved budget warning threshold reached.
                </p>
              )}
            </section>
          ))}
          <section className="card space-y-3 p-4">
            <h2 className="text-xl font-semibold">
              Provider / model / pricing breakdown
            </h2>
            {!report.breakdown.length && (
              <p>
                No metered events on this WAT day. Earlier unmetered activity is
                unknown.
              </p>
            )}
            {report.breakdown.map((r, i) => (
              <div className="break-words rounded border p-3" key={i}>
                <p className="font-semibold">
                  {r.provider} / {r.model} · {r.modality}
                </p>
                <p>
                  Rate version {r.version} · {r.requests} request(s) ·{" "}
                  {r.currency}
                </p>
                <p>
                  Settled {money(r.settled_micros, r.currency)} · held{" "}
                  {money(r.reserved_micros || "0", r.currency)} · {r.uncertain}{" "}
                  uncertain
                </p>
                <p>
                  Settled billable input / output / cached: {r.input_units} /{" "}
                  {r.output_units} / {r.cached_units}. Input includes cached;
                  output includes reasoning.
                </p>
              </div>
            ))}
          </section>
          <section className="space-y-3">
            <h2 className="text-xl font-semibold">Financial events</h2>
            {!report.events.length && (
              <p className="card p-4">No financial events for this page.</p>
            )}
            {report.events.map((e) => (
              <article className="card space-y-2 break-words p-4" key={e.id}>
                <p className="break-all font-mono text-sm">{e.id}</p>
                <p>
                  {e.feature} · {e.provider} / {e.model} · {e.version}
                </p>
                <p className="font-semibold">
                  {e.state} ·{" "}
                  {e.outcome || "Awaiting dispatch / billing evidence"}
                </p>
                <p>
                  Reserved {money(e.reserved_micros, e.currency)} · final{" "}
                  {money(e.final_micros, e.currency)}
                </p>
                <p>
                  Model evidence:{" "}
                  {e.integrity_failure
                    ? "Conflict — hold liability; original price cannot reconcile"
                    : e.model_verified
                      ? "Exact approved model verified"
                      : "Awaiting exact model evidence"}
                </p>
                {Object.entries(e.provider_refs || {}).map(
                  ([source, reference]) => (
                    <p key={source} className="break-all font-mono text-sm">
                      {source}: {reference}
                    </p>
                  ),
                )}
                {e.provider_ref &&
                  !Object.keys(e.provider_refs || {}).length && (
                    <p className="break-all font-mono text-sm">
                      Legacy opaque provider reference: {e.provider_ref}
                    </p>
                  )}
                <p>{reportTime(e.created_at)}</p>
                <button
                  className="btn-secondary"
                  onClick={() => selectEvent(e.id)}
                >
                  Select event
                </button>
              </article>
            ))}
            <div className="flex flex-wrap gap-3">
              <button
                className="btn-secondary"
                disabled={offset === 0}
                onClick={() => setOffset((x) => Math.max(0, x - 50))}
              >
                Previous events
              </button>
              <button
                className="btn-secondary"
                disabled={report.events.length < 50 || offset >= 5000}
                onClick={() => setOffset((x) => x + 50)}
              >
                Next events
              </button>
            </div>
          </section>
          <form
            className="card space-y-3 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              void command("reconcile");
            }}
          >
            <h2 className="text-xl font-semibold">
              Reconcile final provider evidence
            </h2>
            <p>
              Only uncertain events with verified exact-model evidence can
              receive a new settlement. Model conflicts cannot be priced using
              the original contract. Unknown usage stays reserved. Recovery may
              release an expired, never-dispatched reservation; it cannot
              release dispatched work. Keep evidence outside this ledger and
              reference it by an opaque UUID.
            </p>
            <label className="block">
              Event reference
              <input
                className="input-premium mt-1 w-full"
                required
                aria-label="Cost event reference"
                value={event}
                onChange={(e) => selectEvent(e.target.value)}
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                ["Input units", input, setInput],
                ["Output units", output, setOutput],
                ["Cached units", cached, setCached],
              ].map(([label, value, set]) => (
                <label key={label as string}>
                  {label as string}
                  <input
                    className="input-premium mt-1 w-full"
                    aria-label={label as string}
                    required
                    type="number"
                    min="0"
                    max="10000000"
                    step="1"
                    value={value as string}
                    onChange={(e) =>
                      (set as (s: string) => void)(e.target.value)
                    }
                  />
                </label>
              ))}
            </div>
            <label className="block">
              Opaque final billing evidence UUID
              <input
                className="input-premium mt-1 w-full"
                required
                aria-label="Billing evidence UUID"
                value={evidence}
                onChange={(e) => setEvidence(e.target.value)}
              />
            </label>
            <div className="flex flex-wrap gap-3">
              <button disabled={busy} className="btn-primary" type="submit">
                Record final billable usage
              </button>
              <button
                disabled={busy || !event}
                className="btn-secondary"
                type="button"
                onClick={() => void command("recover")}
              >
                Recover stale state
              </button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}

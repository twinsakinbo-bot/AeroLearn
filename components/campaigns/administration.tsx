"use client";
import { useCallback, useEffect, useState } from "react";
import { Gift, Pause, Play, Users } from "lucide-react";
import {
  CheckoutIdentityBoundary,
  checkoutFetch,
  type CheckoutIdentity,
} from "@/components/checkout/identity";
import {
  initialCampaign,
  type CampaignSummary,
  type CampaignTerms,
  type CampaignState,
} from "@/lib/campaigns/contracts";
import { expiryText, naira } from "@/lib/retail/contracts";
export function CampaignAdministration() {
  return (
    <CheckoutIdentityBoundary>
      {(identity) => <Administration identity={identity} />}
    </CheckoutIdentityBoundary>
  );
}
function Administration({ identity }: { identity: CheckoutIdentity }) {
  const [authorized, setAuthorized] = useState(false);
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]),
    [terms, setTerms] = useState<CampaignTerms>(() => initialCampaign()),
    [editing, setEditing] = useState<string | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [recipient, setRecipient] = useState(""),
    [invitation, setInvitation] = useState<{
      token: string;
      expiresAt: string;
    } | null>(null);
  const load = useCallback(async () => {
    const data = await checkoutFetch(identity, "/api/campaigns?admin=true");
    if (identity.current()) {
      setCampaigns(data);
      setAuthorized(true);
    }
  }, [identity]);
  useEffect(() => {
    void load().catch((e) => {
      if (identity.current()) setError(e.message);
    });
  }, [identity, load]);
  async function command(body: unknown, message: string) {
    setBusy(true);
    setError("");
    setNotice("");
    setInvitation(null);
    try {
      const data = await checkoutFetch(identity, "/api/campaigns", body);
      if (identity.current()) {
        await load();
        setNotice(message);
        return data;
      }
    } catch (e) {
      if (identity.current())
        setError(
          e instanceof Error ? e.message : "Campaign action unavailable.",
        );
    } finally {
      if (identity.current()) setBusy(false);
    }
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const { slug, ...rest } = terms;
    const data = await command(
      {
        action: editing ? "configure" : "create",
        campaignId: editing || crypto.randomUUID(),
        terms: editing ? rest : terms,
      },
      "Draft terms saved. Activation is a separate explicit action.",
    );
    if (data && identity.current()) {
      setEditing(null);
      setTerms(initialCampaign());
    }
  }
  function edit(c: CampaignSummary) {
    setEditing(c.id);
    setTerms({
      slug: c.slug,
      name: c.name,
      description: c.description,
      opens_at: c.opens_at,
      closes_at: c.closes_at,
      duration_days: c.duration_days,
      cap: c.cap,
      batches: c.batches,
      unit_estimate: c.unit_estimate,
      budget: c.budget,
    });
  }
  function transition(c: CampaignSummary, state: CampaignState) {
    void command(
      { action: "state", campaignId: c.id, state },
      `Campaign ${state}. Existing earned grants were retained.`,
    );
  }
  const field = (key: keyof CampaignTerms, label: string, type = "text") => (
    <div key={key}>
      <label className="field-label" htmlFor={`campaign-${key}`}>
        {label}
      </label>
      <input
        className="input-premium w-full"
        id={`campaign-${key}`}
        required
        type={type}
        value={String(terms[key])}
        maxLength={key === "name" ? 100 : undefined}
        min={type === "number" ? 0 : undefined}
        max={key === "budget" ? 12000 : undefined}
        onChange={(e) =>
          setTerms({
            ...terms,
            [key]: type === "number" ? Number(e.target.value) : e.target.value,
          })
        }
      />
    </div>
  );
  if (!authorized)
    return (
      <section className="card p-6">
        <h1 className="text-h2 font-semibold">Campaign administration</h1>
        <p className="mt-3" role={error ? "alert" : "status"}>
          {error || "Checking campaign administration permission…"}
        </p>
      </section>
    );
  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-overline uppercase text-accent">Campaign studio</p>
          <h1 className="mt-2 text-h1 font-semibold">
            Open a little more possibility.
          </h1>
          <p className="mt-3 text-body-sm text-muted">
            Reusable campaigns, deliberate admissions and preserved learner
            rights.
          </p>
        </div>
        <Gift className="text-accent" size={36} aria-hidden="true" />
      </header>
      <aside className="card border-accent/20 bg-accent/5 p-5 text-body-sm">
        Synthetic preview only. No messages are sent and no real students are
        enrolled. ₦12,000 is a proposed planning ceiling, not approval to spend.
        These estimates exclude billed AI, which is not granted.
      </aside>
      {error && (
        <p role="alert" className="card p-4 text-danger">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="card p-4">
          {notice}
        </p>
      )}
      <section className="space-y-4" aria-label="Campaign overview">
        {campaigns.length === 0 ? (
          <p className="card p-6">No campaigns yet. Create a draft to begin.</p>
        ) : (
          campaigns.map((c) => (
            <article className="card p-5 sm:p-7" key={c.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-caption uppercase text-accent">
                    {c.state} · batch {c.phase} of {c.batches.length}
                  </p>
                  <h2 className="mt-2 text-h3 font-semibold">{c.name}</h2>
                  <p className="mt-2 text-body-sm text-muted">
                    {c.description}
                  </p>
                </div>
                <span className="badge-accent">
                  {c.duration_days} days · free core Pro
                </span>
              </div>
              <dl className="mt-6 grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-6">
                {[
                  ["Invitations", c.invitations],
                  ["Successful claims", c.claims],
                  ["Remaining places", c.remaining],
                  ["Active grants", c.activeGrants],
                  ["Expirations", c.expirations],
                  ["Current admission limit", c.admissionLimit],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-caption text-muted">{label}</dt>
                    <dd className="mt-1 text-h3 font-semibold">{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-5 text-body-sm text-muted">
                Admission: {expiryText(c.opens_at)} – {expiryText(c.closes_at)}.
                Batches: {c.batches.join(" / ")}.
              </p>
              <p className="mt-2 text-body-sm">
                Planning estimate: {naira(c.committedEstimate)} committed /{" "}
                {naira(c.maximumEstimate)} maximum · budget {naira(c.budget)}.
                No actual charges.
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                {["draft", "scheduled"].includes(c.state) &&
                  c.invitations === 0 && (
                    <button
                      className="btn-secondary btn-sm"
                      disabled={busy}
                      onClick={() => edit(c)}
                    >
                      Edit terms
                    </button>
                  )}
                {c.state === "draft" && (
                  <button
                    className="btn-secondary btn-sm"
                    disabled={busy}
                    onClick={() => transition(c, "scheduled")}
                  >
                    Schedule admissions
                  </button>
                )}
                {["draft", "scheduled", "paused"].includes(c.state) && (
                  <button
                    className="btn-primary btn-sm"
                    disabled={busy}
                    onClick={() => transition(c, "active")}
                  >
                    <Play size={15} aria-hidden="true" />
                    Explicitly activate synthetic admissions
                  </button>
                )}
                {c.state === "active" && (
                  <button
                    className="btn-secondary btn-sm"
                    disabled={busy}
                    onClick={() => transition(c, "paused")}
                  >
                    <Pause size={15} aria-hidden="true" />
                    Pause new admissions
                  </button>
                )}
                {["active", "paused"].includes(c.state) &&
                  c.phase < c.batches.length && (
                    <button
                      className="btn-secondary btn-sm"
                      disabled={busy}
                      onClick={() =>
                        void command(
                          { action: "advance", campaignId: c.id },
                          "Next admission batch opened.",
                        )
                      }
                    >
                      Open next batch
                    </button>
                  )}
                {!["closed", "completed"].includes(c.state) && (
                  <button
                    className="btn-secondary btn-sm"
                    disabled={busy}
                    onClick={() => transition(c, "closed")}
                  >
                    Close admissions
                  </button>
                )}
                {c.state === "closed" && (
                  <button
                    className="btn-secondary btn-sm"
                    disabled={busy || c.activeGrants > 0}
                    onClick={() => transition(c, "completed")}
                  >
                    Mark completed
                  </button>
                )}
              </div>
              {c.state === "scheduled" && (
                <p className="mt-3 text-caption text-muted">
                  Scheduled campaigns require explicit activation, even after
                  the admission date arrives.
                </p>
              )}
              {c.state === "active" && (
                <form
                  className="mt-6 border-t border-hairline pt-5"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const data = await command(
                      { action: "invite", campaignId: c.id, userId: recipient },
                      "Private invitation created. Nothing was sent.",
                    );
                    if (data && identity.current()) setInvitation(data);
                  }}
                >
                  <label className="field-label" htmlFor={`recipient-${c.id}`}>
                    Eligible synthetic account ID
                  </label>
                  <div className="flex flex-wrap gap-3">
                    <input
                      className="input-premium min-w-0 flex-1"
                      id={`recipient-${c.id}`}
                      value={recipient}
                      onChange={(e) => {
                        setRecipient(e.target.value);
                        setInvitation(null);
                      }}
                      required
                      maxLength={36}
                    />
                    <button className="btn-secondary" disabled={busy}>
                      <Users size={16} aria-hidden="true" />
                      Create private invitation
                    </button>
                  </div>
                  <p className="mt-2 text-caption text-muted">
                    Only owner-provisioned eligibility and consent fixtures
                    qualify. No student directory or contact collection.
                  </p>
                </form>
              )}
            </article>
          ))
        )}
      </section>
      {invitation && (
        <section className="card p-6" role="status">
          <h2 className="font-semibold">Private invitation ready</h2>
          <p className="mt-2 text-body-sm">
            Expires: {expiryText(invitation.expiresAt)}. Select and copy the
            token manually for the synthetic claim page. It is shown only in
            this session. Nothing is sent.
          </p>
          <label className="field-label mt-4" htmlFor="issued-token">
            Private invitation token
          </label>
          <input
            id="issued-token"
            className="input-premium w-full font-mono"
            readOnly
            value={invitation.token}
            onFocus={(e) => e.target.select()}
          />
        </section>
      )}
      <section className="card p-6 sm:p-8" aria-label="Campaign configuration">
        <h2 className="text-h3 font-semibold">
          {editing ? "Edit draft terms" : "Create a campaign draft"}
        </h2>
        <p className="mt-2 text-body-sm text-muted">
          No automatic activation. Terms freeze once invitations are issued;
          pausing affects new admissions only.
        </p>
        <form className="mt-6 space-y-5" onSubmit={(e) => void save(e)}>
          <div className="grid gap-5 sm:grid-cols-2">
            {!editing && field("slug", "Campaign key")}
            {field("name", "Campaign name")}
          </div>
          <div>
            <label className="field-label" htmlFor="campaign-description">
              Description
            </label>
            <textarea
              className="input-premium min-h-24 w-full"
              id="campaign-description"
              value={terms.description}
              onChange={(e) =>
                setTerms({ ...terms, description: e.target.value })
              }
              required
              minLength={10}
              maxLength={1000}
            />
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            {field("opens_at", "Admission opens (ISO date with timezone)")}
            {field("closes_at", "Admission closes (ISO date with timezone)")}
            {field("duration_days", "Access duration in days", "number")}
            {field("cap", "Participant cap", "number")}
            <div>
              <label className="field-label" htmlFor="campaign-batches">
                Admission batches (comma-separated)
              </label>
              <input
                id="campaign-batches"
                className="input-premium w-full"
                defaultValue={terms.batches.join(",")}
                key={editing || "new"}
                onBlur={(e) =>
                  setTerms({
                    ...terms,
                    batches: e.target.value.split(",").map(Number),
                  })
                }
                required
              />
            </div>
            {field(
              "unit_estimate",
              "Estimated cost per grant (₦, planning only)",
              "number",
            )}
            {field("budget", "Admission budget (₦, at most 12,000)", "number")}
          </div>
          <p className="text-body-sm text-muted">
            Maximum planning estimate: {naira(terms.cap * terms.unit_estimate)}.
            The server checks batches, capacity and budget before saving or
            granting access.
          </p>
          <div className="flex flex-wrap gap-3">
            <button className="btn-primary" disabled={busy}>
              Save draft terms
            </button>
            {editing && (
              <button
                className="btn-secondary"
                type="button"
                onClick={() => {
                  setEditing(null);
                  setTerms(initialCampaign());
                }}
              >
                Cancel editing
              </button>
            )}
          </div>
        </form>
      </section>
    </div>
  );
}

"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { auth, onAuthStateChanged } from "@/lib/auth";
import { expiryText, type RetailContext } from "@/lib/retail/contracts";
import { identityReadScope } from "@/lib/retail/read-scope";
type SavedActivity = {
  id: string;
  exam: string;
  subjects: string[];
  mode: string;
  startedAt: string;
  submittedAt: string | null;
  score: number | null;
  totalQuestions: number;
};
export function RetailAccount({ history = false }: { history?: boolean }) {
  const [data, setData] = useState<{
      context: RetailContext;
      history: SavedActivity[];
    } | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    const scope = identityReadScope();
    const off = onAuthStateChanged(auth, async (user) => {
      const read = scope.begin(user?.uid ?? null);
      if (read.changed) {
        setData(null);
        setError("");
        setLoading(true);
      }
      if (!user) {
        if (live && read.current()) {
          setLoading(false);
          setError("Sign in to see your learning allowances.");
        }
        return;
      }
      try {
        const res = await fetch("/api/retail-learning", {
          cache: "no-store",
          headers: { Authorization: `Bearer ${await user.getIdToken()}` },
        });
        const body = await res.json();
        if (!res.ok || body.enabled === false)
          throw Error(
            body.error ||
              "This account is not enrolled in the synthetic retail preview. Existing learning access remains unchanged.",
          );
        if (live && read.current()) {
          setData(body);
          setError("");
        }
      } catch (e) {
        if (live && read.current())
          setError(
            e instanceof Error ? e.message : "Could not load allowances.",
          );
      } finally {
        if (live && read.current()) setLoading(false);
      }
    });
    return () => {
      live = false;
      scope.cancel();
      off();
    };
  }, [version]);
  if (loading)
    return (
      <p className="card p-5" role="status">
        Checking your plan and server allowances…
      </p>
    );
  if (error)
    return (
      <div className="card p-5">
        <p role="alert">{error}</p>
        <button
          className="btn-secondary mt-3"
          onClick={() => {
            setLoading(true);
            setVersion((v) => v + 1);
          }}
        >
          Retry allowances
        </button>
      </div>
    );
  if (!data) return null;
  const c = data.context,
    e = c.entitlement,
    remaining = e.expiresAt
      ? new Date(typeof e.expiresAt === "string" ? e.expiresAt : 0).getTime() -
        Date.now()
      : null;
  const insights = new Map<
    string,
    { score: number; total: number; activities: number }
  >();
  for (const row of data.history) {
    if (!row.submittedAt || row.score === null || row.subjects.length !== 1)
      continue;
    const key = `${row.exam} · ${row.subjects[0]}`,
      sum = insights.get(key) || { score: 0, total: 0, activities: 0 };
    sum.score += row.score;
    sum.total += row.totalQuestions;
    sum.activities += 1;
    insights.set(key, sum);
  }
  return (
    <section
      className="card p-5 sm:p-6"
      aria-label="Current plan and allowances"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-overline uppercase text-accent">
            Your learning access
          </p>
          <h2 className="mt-2 text-h3 font-semibold">{e.name}</h2>
          <p className="mt-2 text-body-sm text-muted">
            {e.tier === "basic"
              ? "Free forever. Keep learning with Basic."
              : `Active until: ${expiryText(e.expiresAt)}`}
            {remaining !== null && remaining > 0
              ? ` · ${Math.ceil(remaining / 86400000)} days remaining`
              : ""}
          </p>
        </div>
        {e.grandfathered && (
          <p className="badge-accent">Existing purchased rights preserved</p>
        )}
      </div>
      <dl className="mt-5 grid gap-4 sm:grid-cols-2">
        <div>
          <dt className="text-body-sm text-muted">New bank questions today</dt>
          <dd className="mt-1 font-semibold">
            {e.questionLimit === null
              ? "Existing unrestricted grant"
              : `${Math.max(0, e.questionLimit - c.questionsUsed)} of ${e.questionLimit} remaining`}
          </dd>
        </div>
        <div>
          <dt className="text-body-sm text-muted">
            Full mock starts this {e.mockPeriod}
          </dt>
          <dd className="mt-1 font-semibold">
            {e.mockLimit === null
              ? "Existing unrestricted grant"
              : `${Math.max(0, e.mockLimit - c.mocksUsed)} of ${e.mockLimit} remaining`}
          </dd>
        </div>
      </dl>
      <p className="mt-4 text-body-sm text-muted">
        Question reset: {expiryText(c.questionResetsAt)}. Mock reset:{" "}
        {expiryText(c.mockResetsAt)}. Saved review and eligible resumes do not
        spend another allowance.
      </p>
      {history && (
        <div className="mt-6 border-t border-hairline pt-5">
          <h3 className="font-semibold">Verified formative learning history</h3>
          <p className="mt-2 text-body-sm text-muted">
            The latest 50 server-recorded attempts appear here. Scores describe
            these practice activities, not certified examination performance.
          </p>
          {insights.size > 0 && (
            <dl
              className="mt-4 space-y-2"
              aria-label="Verified recent subject insights"
            >
              {[...insights].map(([key, sum]) => (
                <div key={key}>
                  <dt className="font-medium">{key}</dt>
                  <dd className="text-body-sm text-muted">
                    {sum.score} / {sum.total} correct across {sum.activities}{" "}
                    completed single-subject activities. Unfinished attempts and
                    mixed-subject totals are excluded.
                  </dd>
                </div>
              ))}
            </dl>
          )}
          <Link href="/app/progress" className="link-inline mt-3 inline-block">
            View your full saved progress
          </Link>
          {data.history.length === 0 ? (
            <p role="status" className="mt-4">
              No saved bank activities yet.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-hairline">
              {data.history.map((row) => (
                <li
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-4"
                >
                  <span>
                    {row.exam} · {row.subjects.join(", ")} ·{" "}
                    {row.submittedAt
                      ? `${row.score}/${row.totalQuestions}`
                      : "In progress"}
                    <span className="mt-1 block text-caption text-muted">
                      {expiryText(row.startedAt)}
                    </span>
                  </span>
                  <Link
                    className="link-inline"
                    href={`/app/mock-exams?resume=${encodeURIComponent(row.id)}`}
                  >
                    {row.submittedAt
                      ? "Review saved result"
                      : "Resume saved attempt"}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

export function AccessCodeDisclosure() {
  const [code, setCode] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [result, setResult] = useState<{
      planName: string;
      expiresAt: string | null;
    } | null>(null);
  async function redeem(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !code.trim()) return;
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw Error("Sign in again to redeem a code.");
      const res = await fetch("/api/licences/redeem", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ code: code.trim() }),
      });
      const body = await res.json();
      if (!res.ok)
        throw Error(
          body.error || "That code did not work. Check it and retry.",
        );
      setCode("");
      setResult(body);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Code redemption unavailable.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="card p-5">
      <summary className="cursor-pointer font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
        Have an existing access code?
      </summary>
      <p className="mt-3 text-body-sm text-muted">
        Redeem a valid existing code securely. School learner codes are managed
        through school access.
      </p>
      <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={redeem}>
        <div className="min-w-0 flex-1">
          <label className="field-label" htmlFor="retail-access-code">
            Access code
          </label>
          <input
            id="retail-access-code"
            className="input-premium w-full"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            maxLength={120}
            required
          />
        </div>
        <button
          type="submit"
          className="btn-secondary"
          disabled={busy || !code.trim()}
        >
          {busy ? "Checking code…" : "Redeem code"}
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-3 text-danger">
          {error}
        </p>
      )}
      {result && (
        <p role="status" className="mt-3 text-success">
          Code redeemed: {result.planName}. {expiryText(result.expiresAt)}.
          Refresh your plan to see updated access.
        </p>
      )}
    </details>
  );
}

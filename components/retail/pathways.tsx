"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { auth, onAuthStateChanged } from "@/lib/auth";
import { RetailAccount } from "./account";
import { identityReadScope } from "@/lib/retail/read-scope";
export function RetailPathways() {
  const [boards, setBoards] = useState<
      {
        exam: string;
        subjects: {
          subject: string;
          count: number;
          withExplanations: number;
        }[];
      }[]
    >([]),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    const scope = identityReadScope();
    const off = onAuthStateChanged(auth, async (user) => {
      const read = scope.begin(user?.uid ?? null);
      if (read.changed) {
        setBoards([]);
        setError("");
        setLoading(true);
      }
      if (!user) return;
      try {
        const headers = { Authorization: `Bearer ${await user.getIdToken()}` };
        const ctx = await fetch("/api/retail-learning", {
          cache: "no-store",
          headers,
        });
        const body = await ctx.json();
        if (!ctx.ok || !body.context?.enabled)
          throw Error(
            "Pathways are available only to enrolled synthetic preview accounts.",
          );
        const rows = await Promise.all(
          ["JAMB", "WAEC", "NECO"].map(async (exam) => {
            const res = await fetch(`/api/mock-exams?exam=${exam}`, {
              cache: "no-store",
              headers,
            });
            if (!res.ok)
              throw Error("Approved availability could not be checked.");
            return { exam, subjects: (await res.json()).subjects };
          }),
        );
        if (live && read.current()) setBoards(rows);
      } catch (e) {
        if (live && read.current())
          setError(e instanceof Error ? e.message : "Pathways unavailable.");
      } finally {
        if (live && read.current()) setLoading(false);
      }
    });
    return () => {
      live = false;
      scope.cancel();
      off();
    };
  }, []);
  return (
    <div className="space-y-8">
      <header>
        <p className="text-overline uppercase text-accent">
          Approved bank learning
        </p>
        <h1 className="mt-3 text-h1 font-bold">Choose your exam pathway</h1>
        <p className="mt-4 max-w-2xl text-muted">
          A simple revision sequence using existing approved resources: read
          available lessons, practise a short set, then review your worked
          solutions. Full mocks are a separate activity. These pathways are not
          official examination papers or predictions.
        </p>
      </header>
      <RetailAccount history />
      {loading && <p role="status">Checking approved resources…</p>}
      {error && <p role="alert">{error}</p>}
      <div className="grid gap-5 lg:grid-cols-3">
        {boards.map((b) => (
          <section key={b.exam} className="card p-6">
            <h2 className="text-h2 font-semibold">{b.exam}</h2>
            {b.subjects.length === 0 ? (
              <p className="mt-4 text-muted" role="status">
                No approved bank content is available yet. No allowance is used.
              </p>
            ) : (
              <>
                <p className="mt-4 text-body-sm text-muted">
                  Available bank subjects:{" "}
                  {b.subjects
                    .map((s) => `${s.subject} (${s.count})`)
                    .join(", ")}
                  . Worked explanations exist for{" "}
                  {b.subjects.reduce((n, s) => n + s.withExplanations, 0)}{" "}
                  items.
                </p>
                <ol className="my-5 list-inside list-decimal space-y-3 text-body-sm">
                  <li>
                    <Link href="/app/learn" className="link-inline">
                      Read available approved lessons
                    </Link>
                    <span className="block text-caption text-muted">
                      Basic shows approved samples; subjects with no approved
                      sample remain unavailable.
                    </span>
                  </li>
                  <li>
                    <Link
                      href={`/app/practice?exam=${b.exam}`}
                      className="link-inline"
                    >
                      Start short {b.exam} bank practice
                    </Link>
                  </li>
                  <li>
                    Submit, then review available worked explanations and your
                    saved progress.
                  </li>
                </ol>
                <Link
                  href={`/app/mock-exams?exam=${b.exam}`}
                  className="btn-secondary"
                >
                  Choose a full {b.exam} mock
                </Link>
              </>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}

"use client";
import { useEffect, useState } from "react";
import { auth, onAuthStateChanged } from "@/lib/auth";
import LegacyPractice from "./legacy-practice";
import MockLearning from "./mock-learning";
import { identityReadScope } from "@/lib/retail/read-scope";
/** Explicit non-enrollment retains the accepted retail practice experience.
 * A counter/authorization error never falls through into another delivery path.
 */
export function PracticePreviewSwitch() {
  const [enabled, setEnabled] = useState<boolean | null>(null),
    [error, setError] = useState(""),
    [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    const scope = identityReadScope();
    const off = onAuthStateChanged(auth, async (user) => {
      const read = scope.begin(user?.uid ?? null);
      if (read.changed) {
        setEnabled(null);
        setError("");
      }
      if (!user) return;
      try {
        const response = await fetch("/api/retail-learning?summary=true", {
          cache: "no-store",
          headers: { Authorization: `Bearer ${await user.getIdToken()}` },
        });
        const body = await response.json();
        if (!response.ok)
          throw Error(body.error || "Practice access unavailable.");
        if (body.enabled !== false && body.context?.enabled !== true)
          throw Error("Practice access could not be verified.");
        if (live && read.current())
          setEnabled(
            body.enabled === false ? false : body.context?.enabled === true,
          );
      } catch (e) {
        if (live && read.current())
          setError(
            e instanceof Error ? e.message : "Practice access unavailable.",
          );
      }
    });
    return () => {
      live = false;
      scope.cancel();
      off();
    };
  }, [version]);
  if (error)
    return (
      <section className="card p-5">
        <h1 className="text-h2">Practice unavailable</h1>
        <p role="alert" className="mt-3">
          {error}
        </p>
        <button
          className="btn-secondary mt-4"
          onClick={() => {
            setError("");
            setVersion((v) => v + 1);
          }}
        >
          Retry access
        </button>
      </section>
    );
  if (enabled === null) return <p role="status">Checking practice access…</p>;
  return enabled ? (
    <MockLearning retailPreview initialMode="revision" />
  ) : (
    <LegacyPractice />
  );
}

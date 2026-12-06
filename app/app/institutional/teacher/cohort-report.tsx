"use client";
import { useEffect, useState } from "react";
import type {
  CohortReport,
  TeachingContext,
} from "@/lib/institutional/teaching-contracts";
import { teachingRequest } from "@/lib/institutional/use-teaching";
import { reportTime } from "@/lib/institutional/report-time";
export default function CohortProgress({
  school,
  context,
}: {
  school: string;
  context: TeachingContext;
}) {
  const [cohort, setCohort] = useState(""),
    [program, setProgram] = useState(""),
    [day, setDay] = useState(""),
    [offset, setOffset] = useState(0),
    [report, setReport] = useState<CohortReport | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    setCohort((old) =>
      context.cohorts?.some((c) => c.id === old)
        ? old
        : context.cohorts?.[0]?.id || "",
    );
    setDay("");
    setOffset(0);
  }, [school, context.cohorts]);
  useEffect(() => {
    setProgram((old) =>
      context.programs?.some((p) => p.id === old && p.cohort_id === cohort)
        ? old
        : context.programs?.find((p) => p.cohort_id === cohort)?.id || "",
    );
    setOffset(0);
    setReport(null);
  }, [cohort, context.programs]);
  useEffect(() => {
    const focus = () => setRevision((r) => r + 1);
    window.addEventListener("focus", focus);
    return () => window.removeEventListener("focus", focus);
  }, []);
  useEffect(() => {
    setReport(null);
    setError("");
    if (!program || !cohort) return;
    const controller = new AbortController();
    setLoading(true);
    const query = new URLSearchParams({
      view: "report",
      cohort_id: cohort,
      program_id: program,
      offset: String(offset),
      ...(day ? { day } : {}),
    });
    void teachingRequest<CohortReport>(
      school,
      "?" + query,
      undefined,
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted) setReport(data);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [school, cohort, program, offset, day, revision]);
  const c = report?.counts;
  return (
    <section className="space-y-5" aria-label="Assigned cohort progress">
      <div className="card grid gap-4 p-4 sm:grid-cols-3">
        <label>
          Cohort
          <select
            aria-label="Report cohort"
            className="select-premium"
            value={cohort}
            onChange={(e) => setCohort(e.target.value)}
          >
            {context.cohorts?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Assigned program
          <select
            aria-label="Report program"
            className="select-premium"
            value={program}
            onChange={(e) => {
              setProgram(e.target.value);
              setOffset(0);
            }}
          >
            <option value="">Select a program</option>
            {context.programs
              ?.filter((p) => p.cohort_id === cohort)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {reportTime(p.opens_at)} — {reportTime(p.closes_at)}
                </option>
              ))}
          </select>
        </label>
        <label>
          Active learners on WAT day (optional)
          <input
            aria-label="WAT activity day"
            className="input-premium w-full"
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
          onClick={() => setRevision((r) => r + 1)}
        >
          Refresh report
        </button>
      </div>
      {!context.cohorts?.length && (
        <p className="card p-4">
          No cohorts are assigned to your current membership.
        </p>
      )}
      {cohort && !program && (
        <p className="card p-4">
          Two activities have not been assigned for this cohort. An authorized
          operator must configure a program.
        </p>
      )}
      {loading && (
        <p role="status" className="card p-4">
          Loading verified cohort records…
        </p>
      )}
      {error && (
        <p role="alert" className="card border-danger p-4 text-danger">
          {error}
        </p>
      )}
      {report && c && (
        <>
          <div className="card space-y-2 p-4">
            <h2 className="text-xl font-semibold">Formative participation</h2>
            <p>
              Completion and scores cover the full assigned program. Active
              learners are those with a validated submission{" "}
              {day ? `on ${day} in WAT` : "during the program window"}.
            </p>
            <p className="text-sm text-muted">
              {reportTime(report.program.opens_at)} to{" "}
              {reportTime(report.program.closes_at)}. All enrolled includes
              later withdrawals; current enrollment is shown separately.
            </p>
            <p className="text-sm text-muted">
              Last validated submission: {reportTime(report.last_submission_at)}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {[
              ["Invited (recorded)", c.invited],
              ["All enrolled", c.enrolled],
              ["Activated in term", c.activated],
              ["Active in period", c.active],
              ["Withdrawn / removed", c.withdrawn],
            ].map(([label, value]) => (
              <div className="card p-4" key={label}>
                <p className="text-sm text-muted">{label}</p>
                <p className="text-2xl font-bold" data-metric={label}>
                  {value}
                </p>
              </div>
            ))}
          </div>
          <p className="text-sm text-muted">
            Invitation delivery is not inferred from codes:{" "}
            {c.invitation_not_recorded} enrolled learner(s) have no recorded
            invitation. Activated means a server-recorded grant in this term;{" "}
            {c.currently_activated} have live access now.
          </p>
          <section className="card space-y-3 p-4">
            <h2 className="text-xl font-semibold">
              Assigned activity completion
            </h2>
            <div className="grid gap-3 sm:grid-cols-3">
              <p>
                Exactly one: <strong>{c.completed_exactly_one}</strong>
              </p>
              <p>
                Both activities: <strong>{c.completed_both}</strong>
              </p>
              <p>
                Neither completed: <strong>{c.completed_none}</strong>
              </p>
            </div>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                Both / all enrolled: {c.completed_both} / {c.enrolled}
              </li>
              <li>
                Both / currently enrolled: {c.completed_both_current} /{" "}
                {c.currently_enrolled}
              </li>
              <li>
                Both / active in period: {c.completed_both_active} / {c.active}
              </li>
            </ul>
            <p>
              Pending activities: {c.pending_all} across all enrolled;{" "}
              {c.pending_current} among current learners.
            </p>
            <p className="text-sm text-muted">
              A completion requires answers to every assigned question,
              validated and scored by the server. Unfinished attempts and repeat
              submissions do not increase these totals.
            </p>
          </section>
          <section className="card space-y-3 p-4">
            <h2 className="text-xl font-semibold">
              Subject results — formative only
            </h2>
            <p className="text-sm text-muted">
              Server-graded public revision material; worked answers may be
              available during practice. These results are not trusted
              assessment performance or evidence of learning gains.
            </p>
            {report.subjects.map((s) => (
              <div
                key={s.subject}
                className="rounded border border-hairline p-3"
              >
                <p className="font-semibold capitalize">{s.subject}</p>
                <p>
                  {s.items
                    ? `${s.correct} correct of ${s.items} submitted items (${s.percentage}%)`
                    : "No validated submitted answers — performance unavailable."}
                </p>
                <p className="text-sm text-muted">
                  {s.submissions} completed activity submissions from{" "}
                  {s.learners} learner(s), including any later withdrawals.
                </p>
              </div>
            ))}
            <p className="text-sm font-semibold">
              Trusted assessment performance: unavailable. Shared assessments
              remain disabled.
            </p>
          </section>
          <section className="space-y-3">
            <h2 className="text-xl font-semibold">Learner progress</h2>
            {!report.total && (
              <p className="card p-4">
                No learners have been enrolled in this program.
              </p>
            )}
            {report.learners.map((person) => (
              <article
                key={person.id}
                data-learner-alias={person.alias}
                className="card space-y-3 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">{person.alias}</h3>
                  <span className="text-sm">
                    {person.current_enrollment
                      ? "Currently enrolled"
                      : "Withdrawn / removed"}{" "}
                    · {person.completed_count}/2 completed
                  </span>
                </div>
                <p className="text-xs text-muted">
                  Enrollment reference {person.id.slice(0, 8)} · recorded{" "}
                  {reportTime(person.enrolled_at)}
                </p>
                <p className="text-sm">
                  Last submission: {reportTime(person.last_submission_at)}
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {person.activities.map((a) => (
                    <div
                      key={a.activity_id}
                      className="rounded border border-hairline p-3"
                    >
                      <p>
                        {report.activities.find((x) => x.id === a.activity_id)
                          ?.title || `Activity ${a.slot}`}
                      </p>
                      <p className="font-semibold">
                        {a.completed
                          ? `Completed · ${a.score}/${a.total} formative`
                          : "Pending"}
                      </p>
                      {a.completed && (
                        <p className="text-sm text-muted">
                          {reportTime(a.submitted_at)}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
                <p className="text-sm text-muted">
                  Invitation {person.invited ? "recorded" : "not recorded"} ·{" "}
                  {person.currently_activated
                    ? "live entitlement"
                    : person.activated
                      ? "previously activated; no live access"
                      : "not activated in term"}
                </p>
              </article>
            ))}
            <div className="flex flex-wrap items-center gap-3">
              <button
                className="btn-secondary"
                disabled={offset === 0 || loading}
                onClick={() => setOffset((x) => Math.max(0, x - 50))}
              >
                Previous learners
              </button>
              <span className="text-sm">
                {report.total ? offset + 1 : 0}–
                {Math.min(offset + report.limit, report.total)} of{" "}
                {report.total}
              </span>
              <button
                className="btn-secondary"
                disabled={offset + report.limit >= report.total || loading}
                onClick={() => setOffset((x) => x + 50)}
              >
                Next learners
              </button>
            </div>
          </section>
        </>
      )}
    </section>
  );
}

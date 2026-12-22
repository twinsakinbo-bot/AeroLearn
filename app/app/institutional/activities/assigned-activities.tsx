"use client";
import { useEffect, useRef, useState } from "react";
import {
  useTeachingSchools,
  teachingRequest,
} from "@/lib/institutional/use-teaching";
import { reportTime } from "@/lib/institutional/report-time";
import type {
  AssignedActivity,
  ActivityStart,
  ActivityReview,
} from "@/lib/institutional/teaching-contracts";
export default function AssignedActivities() {
  const {
    schools,
    school,
    setSchool,
    context,
    loading,
    error: contextError,
  } = useTeachingSchools();
  const [activities, setActivities] = useState<AssignedActivity[]>([]),
    [active, setActive] = useState<ActivityStart | null>(null),
    [review, setReview] = useState<ActivityReview | null>(null),
    [answers, setAnswers] = useState<Record<string, "A" | "B" | "C" | "D">>({}),
    [busy, setBusy] = useState(false),
    [activitiesLoading, setActivitiesLoading] = useState(false),
    [error, setError] = useState(""),
    [offset, setOffset] = useState(0),
    [revision, setRevision] = useState(0);
  const pending = useRef<Record<string, string>>({});
  useEffect(() => {
    setActive(null);
    setReview(null);
    setAnswers({});
    setActivities([]);
    setError("");
    setOffset(0);
  }, [school]);
  useEffect(() => {
    setActivities([]);
    if (context?.role !== "learner" || !school) return;
    const controller = new AbortController();
    setActivitiesLoading(true);
    void teachingRequest<{ activities: AssignedActivity[] }>(
      school,
      `?view=activities&offset=${offset}`,
      undefined,
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted) setActivities(data.activities);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setActivitiesLoading(false);
      });
    return () => controller.abort();
  }, [school, context, offset, revision]);
  async function open(item: AssignedActivity) {
    setError("");
    setBusy(true);
    setActive(null);
    setReview(null);
    setAnswers({});
    try {
      if (item.attempt_id) {
        const data = await teachingRequest<{ result: ActivityReview }>(
          school,
          "",
          {
            institution_id: school,
            action: "review",
            payload: { attempt_id: item.attempt_id },
          },
        );
        setReview(data.result);
      } else {
        pending.current[item.id] ??= crypto.randomUUID();
        const data = await teachingRequest<ActivityStart>(school, "", {
          institution_id: school,
          action: "start",
          payload: {
            activity_id: item.id,
            request_id: pending.current[item.id],
          },
        });
        if (data.completed && data.result) setReview(data.result);
        else setActive(data);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Activity unavailable.");
    } finally {
      setBusy(false);
    }
  }
  async function submit() {
    if (
      !active ||
      !window.confirm(
        "Submit every answer for this formative activity? Your first complete submission is final for this version.",
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      const data = await teachingRequest<ActivityStart>(school, "", {
        institution_id: school,
        action: "submit",
        payload: { attempt_id: active.id, answers },
      });
      if (data.result) {
        setReview(data.result);
        setActive(null);
        setRevision((r) => r + 1);
      }
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Submission failed. Your selections remain here; retry.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 p-4 sm:p-6">
      <h1 className="text-2xl font-bold">My assigned activities</h1>
      <p className="text-muted">
        Formative revision, not a trusted or shared assessment. Answer all items
        before the activity closes. Your submitted work and fixed explanations
        appear here.
      </p>
      <section className="card p-4">
        <label htmlFor="activity-school" className="field-label">
          School
        </label>
        <select
          id="activity-school"
          className="select-premium"
          disabled={busy || !!active}
          value={school}
          onChange={(e) => setSchool(e.target.value)}
        >
          {schools.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </section>
      {(loading || activitiesLoading) && (
        <p role="status">Loading school access…</p>
      )}
      {(error || contextError) && (
        <p role="alert" className="card border-danger p-4 text-danger">
          {error || contextError}
        </p>
      )}
      {context && context.role !== "learner" && (
        <p className="card p-4">
          Learner activities are restricted to your own enrolled learner
          account.
        </p>
      )}
      {context?.role === "learner" && !active && !review && (
        <>
          <div className="flex flex-wrap gap-3">
            <button
              className="btn-secondary"
              onClick={() => setRevision((r) => r + 1)}
            >
              Refresh activities
            </button>
          </div>
          {!activitiesLoading && !activities.length && (
            <p className="card p-4">
              No activities are assigned to your current cohort, or no program
              is available yet.
            </p>
          )}
          {activities.map((a) => (
            <article key={a.id} className="card space-y-2 p-4">
              <h2 className="font-semibold">
                {a.title} · version {a.version}
              </h2>
              <p className="text-sm capitalize">
                {a.exam} · {a.subject} · {a.question_count} questions
              </p>
              <p className="text-sm">
                {a.status === "completed"
                  ? `Completed · ${a.score}/${a.total}`
                  : a.status === "started"
                    ? "Started; not submitted"
                    : a.status === "closed"
                      ? "Window closed"
                      : "Assigned; pending"}
              </p>
              <p className="text-sm text-muted">
                Closes {reportTime(a.closes_at)}
              </p>
              <button
                className="btn-primary"
                disabled={busy || (!a.can_start && a.status !== "completed")}
                onClick={() => void open(a)}
              >
                {a.status === "completed"
                  ? "Open worked review"
                  : a.status === "started"
                    ? "Resume activity"
                    : "Start activity"}
              </button>
            </article>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            <button
              className="btn-secondary"
              disabled={offset === 0}
              onClick={() => setOffset((x) => Math.max(0, x - 50))}
            >
              Previous activities
            </button>
            <button
              className="btn-secondary"
              disabled={activities.length < 50}
              onClick={() => setOffset((x) => x + 50)}
            >
              Next activities
            </button>
          </div>
        </>
      )}
      {active && (
        <section className="space-y-4">
          <h2 className="text-xl font-semibold">{active.title}</h2>
          <p className="text-sm text-muted">
            Unsubmitted selections remain on this screen until you submit.
            Reloading clears these selections. Retry a failed submission from
            this screen.
          </p>
          {active.questions?.map((q, i) => (
            <fieldset key={q.id} className="card space-y-3 p-4" disabled={busy}>
              <legend className="px-2 font-semibold">Question {i + 1}</legend>
              <p>{q.question}</p>
              <p className="text-xs text-muted">{q.source}</p>
              {Object.entries(q.options).map(([key, value]) => (
                <label
                  key={key}
                  className="flex items-start gap-3 rounded border border-hairline p-3"
                >
                  <input
                    type="radio"
                    name={q.id}
                    value={key}
                    aria-label={`Question ${i + 1} answer ${key}`}
                    checked={answers[q.id] === key}
                    onChange={() =>
                      setAnswers((old) => ({
                        ...old,
                        [q.id]: key as "A" | "B" | "C" | "D",
                      }))
                    }
                  />
                  <span>
                    {key}. {value}
                  </span>
                </label>
              ))}
            </fieldset>
          ))}
          <div className="flex flex-wrap gap-3">
            <button
              className="btn-primary"
              disabled={
                busy || Object.keys(answers).length !== active.questions?.length
              }
              onClick={() => void submit()}
            >
              Submit complete activity
            </button>
            <button
              className="btn-secondary"
              disabled={busy}
              onClick={() => {
                if (
                  window.confirm(
                    "Leave this unfinished activity? It will not count as completed.",
                  )
                ) {
                  setActive(null);
                  setRevision((r) => r + 1);
                }
              }}
            >
              Leave unfinished
            </button>
          </div>
        </section>
      )}
      {review && (
        <section className="space-y-4">
          <div className="card space-y-2 p-4">
            <h2 className="text-xl font-semibold">
              {review.title}: {review.score}/{review.total}
            </h2>
            <p>
              Submitted {reportTime(review.submitted_at)} · formative practice
              only.
            </p>
            <button
              className="btn-secondary"
              onClick={() => {
                setReview(null);
                setRevision((r) => r + 1);
              }}
            >
              Back to assigned activities
            </button>
          </div>
          {review.questions.map((q, i) => (
            <article key={q.id} className="card space-y-2 p-4">
              <h3 className="font-semibold">Question {i + 1}</h3>
              <p>{q.question}</p>
              <p>
                Your answer: {review.answers[q.id]} · Correct answer:{" "}
                {q.correctAnswer}
              </p>
              <p>{q.explanation}</p>
              <p className="text-xs text-muted">{q.source}</p>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}

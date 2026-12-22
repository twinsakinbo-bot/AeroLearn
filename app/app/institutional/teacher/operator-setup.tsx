"use client";
import { useRef, useState, type FormEvent } from "react";
import { teachingRequest } from "@/lib/institutional/use-teaching";
import type {
  EligibleQuestion,
  TeachingCommand,
  TeachingContext,
} from "@/lib/institutional/teaching-contracts";
const localDate = (date: Date) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
export default function OperatorSetup({
  school,
  context,
  onCreated,
}: {
  school: string;
  context: TeachingContext;
  onCreated: () => void;
}) {
  const [subject, setSubject] = useState("Economics"),
    [questions, setQuestions] = useState<EligibleQuestion[]>([]),
    [selected, setSelected] = useState<[string[], string[]]>([[], []]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const pending = useRef<{ key: string; id: string } | null>(null);
  async function load(after = "") {
    setBusy(true);
    setError("");
    try {
      const data = await teachingRequest<{ questions: EligibleQuestion[] }>(
        school,
        "?" + new URLSearchParams({ view: "content", subject, after }),
      );
      setQuestions(data.questions);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Content unavailable.");
    } finally {
      setBusy(false);
    }
  }
  function choose(slot: number, id: string) {
    setSelected((old) => {
      const next: [string[], string[]] = [[...old[0]], [...old[1]]];
      if (next[slot].includes(id))
        next[slot] = next[slot].filter((x) => x !== id);
      else if (next[slot].length < 8 && !next[1 - slot].includes(id))
        next[slot].push(id);
      return next;
    });
  }
  async function assign(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError("");
    setMessage("");
    if (selected.some((s) => s.length < 5 || s.length > 8)) {
      setError("Choose 5–8 distinct questions for each activity.");
      return;
    }
    if (
      !window.confirm(
        "Assign two immutable formative activities? Current eligible learners enter the prospective denominator. This does not enable trusted assessments.",
      )
    )
      return;
    try {
      const payload = {
        term_id: String(f.get("term")),
        opens_at: new Date(String(f.get("opens"))).toISOString(),
        closes_at: new Date(String(f.get("closes"))).toISOString(),
        activities: selected.map((ids, i) => ({
          title: String(f.get("title" + i)),
          question_ids: ids,
        })),
      };
      const key = JSON.stringify(payload);
      if (pending.current?.key !== key)
        pending.current = { key, id: crypto.randomUUID() };
      setBusy(true);
      await teachingRequest(school, "", {
        institution_id: school,
        action: "create_program",
        payload: { ...payload, id: pending.current.id },
      });
      pending.current = null;
      setMessage(
        "Two formative activities assigned. No historical submissions were certified. Refresh programs to load the new assignment.",
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Assignment failed. Retry the same request.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function invite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await teachingRequest(school, "", {
        institution_id: school,
        action: "record_invitation",
        payload: {
          program_id: String(f.get("program")),
          alias: String(f.get("alias")),
        },
      });
      setMessage(
        "Invitation distribution recorded once. This is an operator record, not a verified delivery receipt.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Invitation record failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="card space-y-5 p-4"
      aria-label="Operator activity setup"
    >
      <h2 className="text-xl font-semibold">Operator activity setup</h2>
      <button
        type="button"
        className="btn-secondary"
        onClick={onCreated}
        disabled={busy}
      >
        Refresh programs
      </button>
      <p className="text-sm text-muted">
        Teachers have read-only reports. Operators can assign two fixed
        formative activities to an activated term. Published material must have
        source information and worked explanations; the unapproved Mathematics
        draft is unavailable.
      </p>
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      <div className="flex flex-wrap gap-3">
        <label className="grow">
          Subject
          <input
            aria-label="Revision subject"
            className="input-premium w-full"
            value={subject}
            onChange={(e) => {
              setSubject(e.target.value);
              setQuestions([]);
              setSelected([[], []]);
            }}
            maxLength={100}
          />
        </label>
        <button
          className="btn-secondary self-end"
          disabled={busy}
          onClick={() => void load()}
        >
          Load approved revision items
        </button>
      </div>
      {!!questions.length && (
        <>
          <p className="text-sm">
            Selected: activity one {selected[0].length}/8; activity two{" "}
            {selected[1].length}/8. Each needs at least five and cannot share an
            item.
          </p>
          <div className="max-h-96 space-y-3 overflow-y-auto rounded border border-hairline p-3">
            {questions.map((q) => (
              <div
                key={q.id}
                className="space-y-2 border-b border-hairline pb-3"
              >
                <p className="text-sm">{q.question}</p>
                <p className="text-xs text-muted">
                  {q.exam} · {q.subject} · {q.source}
                </p>
                <div className="flex flex-wrap gap-5">
                  {[0, 1].map((slot) => (
                    <label
                      key={slot}
                      className="flex items-center gap-2 text-sm"
                    >
                      <input
                        type="checkbox"
                        aria-label={`Activity ${slot + 1} item ${q.id}`}
                        checked={selected[slot].includes(q.id)}
                        disabled={
                          busy ||
                          (!selected[slot].includes(q.id) &&
                            (selected[slot].length >= 8 ||
                              selected[1 - slot].includes(q.id)))
                        }
                        onChange={() => choose(slot, q.id)}
                      />
                      Activity {slot + 1}
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <button
            className="btn-secondary"
            disabled={busy || questions.length < 50}
            onClick={() => void load(questions[questions.length - 1].id)}
          >
            Next revision items
          </button>
        </>
      )}
      <form onSubmit={assign} className="grid gap-4 sm:grid-cols-2">
        <label>
          Activated term
          <select
            name="term"
            aria-label="Activity term"
            className="select-premium"
            required
          >
            {context.terms?.map((t) => (
              <option key={t.id} value={t.id}>
                {context.cohorts?.find((c) => c.id === t.cohort_id)?.name} ·
                ends {new Date(t.ends_at).toLocaleDateString()}
              </option>
            ))}
          </select>
        </label>
        <div />
        <label>
          Activity one title
          <input
            className="input-premium w-full"
            name="title0"
            defaultValue="Revision activity one"
            required
            maxLength={100}
          />
        </label>
        <label>
          Activity two title
          <input
            className="input-premium w-full"
            name="title1"
            defaultValue="Revision activity two"
            required
            maxLength={100}
          />
        </label>
        <label>
          Opens (device time)
          <input
            className="input-premium w-full"
            name="opens"
            type="datetime-local"
            defaultValue={localDate(new Date())}
            required
          />
        </label>
        <label>
          Closes (device time)
          <input
            className="input-premium w-full"
            name="closes"
            type="datetime-local"
            defaultValue={localDate(new Date(Date.now() + 86400000 * 2))}
            required
          />
        </label>
        <button
          className="btn-primary"
          disabled={busy || !context.terms?.length}
        >
          Assign two formative activities
        </button>
      </form>
      <form
        onSubmit={invite}
        className="space-y-3 border-t border-hairline pt-4"
      >
        <h3 className="font-semibold">
          Record an invitation already distributed privately
        </h3>
        <p className="text-sm text-muted">
          Unbound codes do not identify invited learners. Record the current
          school alias only after distribution; no email, contact list or
          delivery service is used here.
        </p>
        <label>
          Program
          <select className="select-premium" name="program" required>
            {context.programs?.map((p) => (
              <option key={p.id} value={p.id}>
                {context.cohorts?.find((c) => c.id === p.cohort_id)?.name} ·{" "}
                {new Date(p.opens_at).toLocaleDateString()}
              </option>
            ))}
          </select>
        </label>
        <label>
          Current learner alias
          <input
            className="input-premium w-full"
            name="alias"
            pattern="[A-Za-z0-9_\-]{2,40}"
            required
            maxLength={40}
          />
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" required />I confirm this invitation was
          distributed through the approved private process.
        </label>
        <button
          className="btn-secondary"
          disabled={busy || !context.programs?.length}
        >
          Record invitation
        </button>
      </form>
    </section>
  );
}

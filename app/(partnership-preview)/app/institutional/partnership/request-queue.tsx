"use client";
import { useCallback, useEffect, useState } from "react";
import { auth, onAuthStateChanged } from "@/lib/auth";
import { STAFF_ROLES, type DemoQueue } from "@/lib/school-demo-contract";
const time = (value: string) =>
  new Intl.DateTimeFormat("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Lagos",
  }).format(new Date(value)) + " WAT";
export default function RequestQueue() {
  const [uid, setUid] = useState("");
  const [queue, setQueue] = useState<DemoQueue | null>(null);
  const [offset, setOffset] = useState(0),
    [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [busy, setBusy] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const request = useCallback(
    async (id?: string, signal?: AbortSignal) => {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw Error("Sign in as an authorized operator.");
      const response = await fetch(
        "/api/institutional/demo-requests" + (id ? "" : `?offset=${offset}`),
        {
          method: id ? "DELETE" : "GET",
          cache: "no-store",
          signal,
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          ...(id ? { body: JSON.stringify({ id }) } : {}),
        },
      );
      const data = await response.json();
      if (!response.ok)
        throw Error(data.error || "Private request review is unavailable.");
      return data;
    },
    [offset],
  );
  useEffect(
    () =>
      onAuthStateChanged(auth, (user) => {
        setQueue(null);
        setUid(user?.uid || "");
      }),
    [],
  );
  useEffect(() => {
    const refresh = () => setRevision((n) => n + 1);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  useEffect(() => {
    setQueue(null);
    setError("");
    setLoading(true);
    setConfirm("");
    if (!uid) return;
    const controller = new AbortController();
    void request(undefined, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setQueue(data);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [uid, request, revision]);
  async function remove(id: string) {
    setBusy(id);
    setError("");
    setMessage("");
    try {
      await request(id);
      setMessage("Test request deleted. No communication was sent.");
      setRevision((n) => n + 1);
    } catch (e) {
      setQueue(null);
      setError(e instanceof Error ? e.message : "Deletion failed.");
    } finally {
      setBusy("");
      setConfirm("");
    }
  }
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-8">
      <p className="eyebrow">Owner-controlled operator view</p>
      <h1 className="mt-3 text-h1">Staff demonstration requests</h1>
      <p className="mt-4 text-body text-muted">
        Dry-run only. These are test requests, not bookings or verified school
        identities. No inbox, auto-reply, delivery worker or outreach action is
        connected.
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button
          className="btn-secondary"
          onClick={() => setRevision((n) => n + 1)}
          disabled={!!busy}
        >
          Refresh private queue
        </button>
        <p className="text-caption text-muted">
          25 per page · WAT · 30-day review expiry
        </p>
      </div>
      <p className="mt-4 text-body-sm" role="status">
        {message}
      </p>
      {!uid ? (
        <p className="card mt-5 p-6" role="status">
          Sign in as an authorized operator to review requests.
        </p>
      ) : loading ? (
        <p className="card mt-5 p-6" role="status">
          Loading private requests…
        </p>
      ) : error ? (
        <p className="card mt-5 p-6 text-danger" role="alert">
          {error}
        </p>
      ) : queue?.requests.length === 0 ? (
        <p className="card mt-5 p-6" role="status">
          No test requests to review. No messages have been sent.
        </p>
      ) : (
        <ul className="mt-5 space-y-4">
          {queue?.requests.map((item) => (
            <li key={item.id} className="card min-w-0 p-6">
              <h2 className="break-words text-h3">{item.school}</h2>
              <p className="mt-2 text-body-sm text-muted">
                {STAFF_ROLES[item.role]} · Adult staff declaration
              </p>
              <p className="mt-3 break-all text-body">{item.email}</p>
              <dl className="mt-4 grid gap-4 text-caption text-muted sm:grid-cols-3">
                <div>
                  <dt className="font-semibold">Preferred time</dt>
                  <dd className="mt-1">
                    {item.preferred_time
                      ? time(item.preferred_time)
                      : "Not specified"}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold">Saved</dt>
                  <dd className="mt-1">{time(item.created_at)}</dd>
                </div>
                <div>
                  <dt className="font-semibold">Review expires</dt>
                  <dd className="mt-1">{time(item.expires_at)}</dd>
                </div>
              </dl>
              {confirm === item.id ? (
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <p className="w-full text-body-sm">
                    Delete these test contact details from the queue?
                  </p>
                  <button
                    className="btn-secondary"
                    disabled={!!busy}
                    onClick={() => void remove(item.id)}
                  >
                    {busy === item.id ? "Deleting…" : "Confirm deletion"}
                  </button>
                  <button
                    className="btn-ghost"
                    disabled={!!busy}
                    onClick={() => setConfirm("")}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  className="btn-secondary mt-5"
                  disabled={!!busy}
                  onClick={() => setConfirm(item.id)}
                >
                  Delete test request
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {queue && !loading && !error && (
        <div className="mt-6 flex gap-3">
          <button
            className="btn-secondary"
            disabled={offset === 0 || !!busy}
            onClick={() => setOffset((n) => n - 25)}
          >
            Previous
          </button>
          <button
            className="btn-secondary"
            disabled={!queue.has_more || !!busy}
            onClick={() => setOffset((n) => n + 25)}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}

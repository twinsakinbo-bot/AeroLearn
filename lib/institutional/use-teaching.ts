"use client";
import { useCallback, useEffect, useState } from "react";
import { auth, onAuthStateChanged } from "@/lib/auth";
import type { TeachingContext, TeachingCommand } from "./teaching-contracts";
export async function teachingRequest<T>(
  org: string,
  query = "",
  command?: TeachingCommand,
  signal?: AbortSignal,
): Promise<T> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw Error("Sign in to continue.");
  const response = await fetch("/api/institutional/teaching" + query, {
    method: command ? "POST" : "GET",
    signal,
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(org ? { "X-Institution-Id": org } : {}),
      "Content-Type": "application/json",
    },
    ...(command ? { body: JSON.stringify(command) } : {}),
  });
  const data = await response.json();
  if (!response.ok)
    throw Error(data.error || "The school view could not be loaded.");
  return data as T;
}
export function useTeachingSchools() {
  const [uid, setUid] = useState(""),
    [schools, setSchools] = useState<
      NonNullable<TeachingContext["institutions"]>
    >([]),
    [school, setSchool] = useState(""),
    [context, setContext] = useState<TeachingContext | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((x) => x + 1), []);
  useEffect(() => onAuthStateChanged(auth, (u) => setUid(u?.uid || "")), []);
  useEffect(() => {
    setContext(null);
    setSchools([]);
    setSchool("");
    if (!uid) return;
    const controller = new AbortController();
    setLoading(true);
    void teachingRequest<TeachingContext>(
      "",
      undefined,
      undefined,
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted) {
          setSchools(data.institutions || []);
          const requested = new URLSearchParams(window.location.search).get(
            "institution",
          );
          setSchool(
            data.institutions?.find((s) => s.id === requested)?.id ||
              data.institutions?.[0]?.id ||
              "",
          );
          setLoading(false);
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setError(e.message);
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [uid]);
  useEffect(() => {
    setContext(null);
    setError("");
    if (!school || !uid) return;
    const controller = new AbortController();
    setLoading(true);
    void teachingRequest<TeachingContext>(
      school,
      undefined,
      undefined,
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted) setContext(data);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [school, uid, revision]);
  return {
    schools,
    school,
    setSchool,
    context,
    loading,
    error,
    setError,
    refresh,
  };
}

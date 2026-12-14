"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { auth, onAuthStateChanged } from "@/lib/auth";
export function TeachingLink({
  collapsed = false,
  onNavigate,
}: {
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let generation = 0;
    const off = onAuthStateChanged(auth, (user) => {
      const epoch = ++generation;
      setVisible(false);
      if (user)
        void user
          .getIdToken()
          .then((token) =>
            fetch("/api/institutional/teaching", {
              cache: "no-store",
              signal: controller.signal,
              headers: { Authorization: `Bearer ${token}` },
            }),
          )
          .then(async (response) => {
            if (response.ok) {
              const data = await response.json();
              if (!controller.signal.aborted && epoch === generation)
                setVisible(data.institutions?.length > 0);
            }
          })
          .catch(() => {});
    });
    return () => {
      controller.abort();
      off();
    };
  }, []);
  return visible ? (
    <Link
      href="/app/institutional/teacher"
      onClick={onNavigate}
      aria-label="School activities and progress"
      className="mt-2 block rounded-lg px-3 py-3 text-sm font-semibold hover:bg-surface-hover"
    >
      {collapsed ? "Activities" : "School activities & progress"}
    </Link>
  ) : null;
}

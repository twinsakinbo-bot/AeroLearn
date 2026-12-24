"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { BookOpen, ChevronRight } from "lucide-react"
import { collection, db, getDocs, query, where } from "@/lib/db"
import { groupJambDashboardNotes, type JambNoteDocument, type JambNoteGroup, type JambNoteTopic } from "@/lib/jamb-dashboard-notes"

type Result = { key: string; groups: JambNoteGroup[]; failed: string[] }

function TopicLink({ topic }: { topic: JambNoteTopic }) {
  return (
    <li>
      <Link href={`/app/learn/${encodeURIComponent(topic.id)}`} className="flex min-h-[44px] items-center gap-2 rounded-md px-2 py-2 text-body-sm font-medium text-foreground hover:bg-surface-hover hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
        <span className="min-w-0 flex-1 break-words">{topic.title}</span>
        <ChevronRight size={15} className="shrink-0 text-subtle" aria-hidden="true" />
      </Link>
    </li>
  )
}

export function JambDashboardNotes({ subjects, learnerKey }: { subjects: readonly string[]; learnerKey: string }) {
  const key = JSON.stringify([learnerKey, subjects])
  const [result, setResult] = useState<Result | null>(null)
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let active = true
    const [, selected] = JSON.parse(key) as [string, string[]]
    async function load() {
      const lists = await Promise.allSettled(selected.map(async (subject) => {
        const snap = await getDocs(query(collection(db, "lessons"), where("classLevel", "==", "JAMB"), where("subject", "==", subject)))
        return snap.docs.map(entry => ({ ...entry.data(), id: entry.id }) as JambNoteDocument)
      }))
      if (!active) return
      const rows = lists.flatMap(list => list.status === "fulfilled" ? list.value : [])
      const failed = selected.filter((_, index) => lists[index].status === "rejected")
      setResult({ key, groups: groupJambDashboardNotes(selected, rows), failed })
    }
    if (selected.length > 0) void load()
    return () => { active = false }
  }, [key, retry])

  const current = result?.key === key ? result : null
  return (
    <div className="mt-7 border-t border-hairline pt-6" aria-labelledby="jamb-notes-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="jamb-notes-heading" className="flex items-center gap-2 text-h4 font-semibold text-foreground">
          <BookOpen size={20} className="shrink-0 text-accent" aria-hidden="true" />
          Available JAMB notes
        </h3>
        <Link href="/app/learn" className="text-body-sm font-semibold text-accent">Open Learn</Link>
      </div>
      <p className="mt-1 text-body-sm text-muted">Choose a published syllabus topic from your saved JAMB subjects.</p>
      {subjects.length === 0 ? (
        <p className="mt-4 text-body-sm text-muted">Choose your JAMB subjects in <Link href="/app/settings" className="font-semibold text-accent">Settings</Link> to see their notes.</p>
      ) : !current ? (
        <p role="status" className="mt-4 text-body-sm text-muted">Checking available notes…</p>
      ) : (
        <>
          {current.failed.length > 0 && (
            <div role="status" className="mt-4 flex flex-wrap items-center gap-3 text-body-sm text-muted">
              Some notes could not be checked.
              <button type="button" className="btn-secondary min-h-[44px]" onClick={() => { setResult(null); setRetry(value => value + 1) }}>Try again</button>
            </div>
          )}
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {current.groups.map(({ subject, topics }) => (
              <section key={subject} className="min-w-0 rounded-lg border border-hairline bg-surface-sunken p-4">
                <h4 className="break-words text-body-sm font-semibold text-foreground">{subject}</h4>
                <p className="mt-0.5 text-caption text-muted">{current.failed.includes(subject) ? "Could not check notes" : topics.length === 0 ? "No notes available yet" : `${topics.length} ${topics.length === 1 ? "topic" : "topics"} available`}</p>
                {topics.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {topics.slice(0, 3).map(topic => <TopicLink key={topic.id} topic={topic} />)}
                  </ul>
                )}
                {topics.length > 3 && (
                  <details className="group mt-1">
                    <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-2 rounded-md px-2 text-body-sm font-semibold text-accent">
                      <span className="group-open:hidden">Show all {topics.length} topics</span>
                      <span className="hidden group-open:inline">Show fewer topics</span>
                      <ChevronRight size={15} className="shrink-0 group-open:rotate-90" aria-hidden="true" />
                    </summary>
                    <ul className="space-y-1">
                      {topics.slice(3).map(topic => <TopicLink key={topic.id} topic={topic} />)}
                    </ul>
                  </details>
                )}
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

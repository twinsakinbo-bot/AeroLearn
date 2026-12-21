import assert from "node:assert/strict"
import { test } from "node:test"
import { lessonTextMessages, lessonTextReply, parseLessonTextRequest } from "../lib/ai-lesson-text"
import { UNCERTAIN_REPLY } from "../lib/ai-tutor-reference"

test("restricted lesson accepts a panel question but rejects other chat shapes", () => {
  const body = { lessonId: "number-bases-1", userMessage: " What is a base? " }
  assert.deepEqual(parseLessonTextRequest({ ...body, topicTitle: "In browser", content: "Not trusted" }), {
    lessonId: "number-bases-1", question: "What is a base?",
  })
  for (const data of [null, [], "plain", { message: "General chat" }, { ...body, mediaType: "image" },
    { ...body, mediaUrl: "https://example.test/image.png" }, { ...body, history: [] },
    { ...body, conversationId: "chat-1" }, { ...body, userMessage: " " }, { ...body, content: [] }]) {
    assert.equal(parseLessonTextRequest(data), null)
  }
})

test("restricted lesson uses stored notes and respects missing or unpublished lessons", () => {
  const input = parseLessonTextRequest({ lessonId: "number-bases", userMessage: "Explain binary.", content: "Browser only" })!
  const notes = lessonTextMessages({ topicTitle: "Number bases", subject: "Mathematics", content: "Stored lesson notes." }, input.question)!
  assert.match(notes[1].content, /Stored lesson notes\./)
  assert.match(notes[1].content, /Explain binary\./)
  assert.doesNotMatch(notes[1].content, /Browser only/)
  assert.equal(lessonTextMessages({ topicTitle: "Not ready", content: "Draft", isPublished: false }, "Explain"), null)
  assert.equal(lessonTextMessages({ topicTitle: "No notes" }, "Explain"), null)
})

test("restricted lesson suppresses lookup markers without a second inference", () => {
  assert.equal(lessonTextReply("A normal answer."), "A normal answer.")
  assert.equal(lessonTextReply("[[LOOKUP: binary arithmetic]]"), UNCERTAIN_REPLY)
})

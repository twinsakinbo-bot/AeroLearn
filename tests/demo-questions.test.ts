import assert from "node:assert/strict"
import { test } from "node:test"
import { GET } from "../app/api/demo-questions/route"

test("public demo returns only its existing sample questions with frontend-compatible answers", async () => {
  const response = GET()
  assert.equal(response.status, 200)
  assert.match(response.headers.get("content-type") ?? "", /application\/json/)
  const { questions } = await response.json()
  assert.deepEqual(questions.map((question: { id: string }) => question.id), ["demo-1", "demo-2"])
  for (const question of questions) {
    assert.deepEqual(Object.keys(question).sort(), ["correct", "explanation", "id", "options", "question", "subject"])
    assert.match(question.subject, /-style practice/)
    assert.equal(question.options.length, 4)
    assert.ok(Number.isInteger(question.correct))
    assert.ok(question.correct >= 0 && question.correct < question.options.length)
    assert.ok(question.explanation.length > 0)
  }
  assert.equal(questions[0].options[questions[0].correct], "p(a)")
  assert.equal(questions[1].options[questions[1].correct], "Argon")
})

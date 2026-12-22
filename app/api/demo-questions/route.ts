import { DEMO_QUESTIONS } from "@/lib/public-demo-questions"

export const dynamic = "force-static"

export function GET() {
  return Response.json({ questions: DEMO_QUESTIONS })
}

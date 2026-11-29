import { requireUser } from "@/lib/api-auth";
import { checkoutPreviewEnabled } from "@/lib/checkout/contracts";
import {
  boundedBody,
  checkoutCommand,
  checkoutFailure,
  checkoutReply,
} from "@/lib/checkout/server";
import { isUuid } from "@/lib/institutional/contracts";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  if (!checkoutPreviewEnabled())
    return checkoutReply({ error: "Checkout unavailable." }, 404);
  const gate = await requireUser(request);
  if (!gate.ok) return gate.response;
  const q = new URL(request.url).searchParams,
    id = q.get("order");
  if (q.has("order") && (!isUuid(id) || q.getAll("order").length !== 1))
    return checkoutReply({ error: "Choose a valid order." }, 400);
  try {
    return checkoutReply(
      await checkoutCommand(
        gate.uid,
        id ? "get" : q.get("admin") === "true" ? "queue" : "catalog",
        id,
      ),
    );
  } catch (e) {
    return checkoutFailure(e);
  }
}
export async function POST(request: Request) {
  if (!checkoutPreviewEnabled())
    return checkoutReply({ error: "Checkout unavailable." }, 404);
  const gate = await requireUser(request);
  if (!gate.ok) return gate.response;
  let b: any;
  try {
    b = JSON.parse((await boundedBody(request, 4096)).toString("utf8"));
  } catch {
    return checkoutReply({ error: "Choose a valid checkout action." }, 400);
  }
  const fields: Record<string, string[]> = {
    create: ["planId"],
    submit: ["receiptId"],
    review: [
      "receiptId",
      "decisionId",
      "decision",
      "reason",
      "transactionReference",
      "verifiedAmount",
    ],
    claim_welcome: [],
    configure: ["bankName", "accountName", "accountNumber"],
  };
  if (
    !b ||
    typeof b !== "object" ||
    Array.isArray(b) ||
    typeof b.action !== "string" ||
    !Object.prototype.hasOwnProperty.call(fields, b.action) ||
    Object.keys(b).some(
      (k) => !["action", "orderId", ...fields[b.action]].includes(k),
    ) ||
    (b.action !== "configure" && !isUuid(b.orderId))
  )
    return checkoutReply(
      { error: "Use the server-priced checkout form." },
      400,
    );
  const { action, orderId, ...payload } = b;
  if (
    action === "create" &&
    !["weekly", "monthly", "term", "annual"].includes(payload.planId)
  )
    return checkoutReply({ error: "Choose a paid catalog plan." }, 400);
  if (["submit", "review"].includes(action) && !isUuid(payload.receiptId))
    return checkoutReply({ error: "Choose a valid receipt revision." }, 400);
  if (
    action === "review" &&
    (!isUuid(payload.decisionId) ||
      !["approve", "reject"].includes(payload.decision) ||
      (payload.decision === "approve" &&
        (!Number.isInteger(payload.verifiedAmount) ||
          typeof payload.transactionReference !== "string" ||
          payload.transactionReference.length > 80)) ||
      (payload.decision === "reject" &&
        (typeof payload.reason !== "string" ||
          payload.reason.trim().length < 5 ||
          payload.reason.length > 500)))
  )
    return checkoutReply(
      { error: "Check the review amount, reference or rejection explanation." },
      400,
    );
  if (
    action === "configure" &&
    [payload.bankName, payload.accountName, payload.accountNumber].some(
      (x) => typeof x !== "string" || x.length > 120,
    )
  )
    return checkoutReply({ error: "Check the payment configuration." }, 400);
  try {
    return checkoutReply(
      await checkoutCommand(gate.uid, action, orderId || null, payload),
    );
  } catch (e) {
    return checkoutFailure(e);
  }
}

import {
  emailLayout,
  emailList,
  emailPanel,
  emailParagraph,
  emailSubheading,
  escapeHtml,
} from "@/lib/email-template"
import { studyEmailFootnote } from "@/lib/email-unsubscribe"
import { HOLIDAY_PROMO_END_LABEL, HOLIDAY_PROMO_NAME } from "@/lib/holiday-promo"

export const CHRISTMAS_EMAIL_CAMPAIGN_ID = "christmas-email-2026"
export const CHRISTMAS_EMAIL_SUBJECT =
  "Merry Christmas from AeroLearn! 🎄 Enjoy 20% Off Our Holiday Study Promo"

/**
 * Builds the festive Christmas greeting and Holiday Study Promo announcement.
 *
 * Security & policy guarantees:
 * - Student display names are always HTML-escaped.
 * - Includes a one-click unsubscribe footnote when sending to real accounts.
 * - NEVER reveals the internal 50-student limit for the 1-month free Pro trial.
 */
export function buildChristmasPromoEmail(input: {
  name?: string | null
  unsubscribeUrl?: string | null
}): { subject: string; html: string } {
  const safeName = escapeHtml((input.name || "there").trim() || "there")
  const promoList = emailList([
    "📅 <strong>Monthly Pro:</strong> <span style=\"text-decoration:line-through;color:#94A3B8;\">₦2,500</span> <strong>₦2,000</strong>",
    "⚡ <strong>Weekly Pro:</strong> <span style=\"text-decoration:line-through;color:#94A3B8;\">₦750</span> <strong>₦600</strong>",
    "📚 <strong>One Term:</strong> <span style=\"text-decoration:line-through;color:#94A3B8;\">₦4,000</span> <strong>₦3,200</strong> · <strong>Full Year:</strong> <span style=\"text-decoration:line-through;color:#94A3B8;\">₦15,000</span> <strong>₦12,000</strong>",
    "🎯 <strong>JAMB Sprint:</strong> <strong>₦4,000</strong> · <strong>WAEC Final:</strong> <strong>₦4,800</strong> · <strong>Both Exams:</strong> <strong>₦7,200</strong>",
    "🎁 <strong>Eligible new students:</strong> activate a <strong>1-month free Pro trial</strong> inside the app (limited availability, one per student)",
  ])

  const body =
    emailParagraph(`Merry Christmas, ${safeName}! 🎄✨`) +
    emailParagraph(
      "From everyone at AeroLearn, thank you for showing up, practising, and pushing towards your goals this year. " +
        "We hope your holiday is filled with rest, joy, and great memories with family and friends.",
    ) +
    emailPanel(
      emailSubheading(`🎄 ${HOLIDAY_PROMO_NAME} — 20% Off All Pro Plans`) +
        emailParagraph(
          `To celebrate the season and help you start the new term ahead, every AeroLearn Pro plan is <strong>20% off</strong> through <strong>${HOLIDAY_PROMO_END_LABEL}</strong>:`,
          { small: true },
        ) +
        promoList +
        emailParagraph(
          "No card required and nothing renews automatically — one transfer buys one period.",
          { small: true },
        ),
    ) +
    emailParagraph(
      "We also added a little Christmas magic on the site today — stop by to see the twinkling lights and falling snow " +
        "(click anywhere to throw a snowball!).",
      { small: true },
    )

  const footnote = input.unsubscribeUrl
    ? studyEmailFootnote(input.unsubscribeUrl)
    : "This is a preview of the AeroLearn Christmas &amp; Holiday Study Promo email."

  return {
    subject: CHRISTMAS_EMAIL_SUBJECT,
    html: emailLayout({
      preheader: `Merry Christmas! Save 20% on every AeroLearn Pro plan through ${HOLIDAY_PROMO_END_LABEL}.`,
      heading: "Merry Christmas from AeroLearn! 🎄",
      body,
      cta: { label: "Claim Holiday Promo", href: "/app/upgrade", tone: "accent" },
      footnote,
    }),
  }
}

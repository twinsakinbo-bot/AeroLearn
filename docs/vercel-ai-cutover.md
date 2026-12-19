# AeroLearn AI Gateway cutover

This change retires direct Coarena and Aether inference. The student tutor, chat, essays, flashcards and quizzes and staff drafts/reviews use `google/gemini-2.5-flash-lite` through Vercel (Vertex only). Voice stays off: no suitable zero-cost transcription model has been approved for student recordings. There is no legacy or cross-provider fallback. This is not a change to the ALOC question feed, mock engine, payments or Supabase schema.

## Before enabling

1. Use the AeroLearn Vercel project’s trusted OIDC credentials, or a server-only `AI_GATEWAY_API_KEY`. Never publish a key or paste one in chat.
2. Review the team's actual Gateway credit access, free-tier provider eligibility and billing/auto-reload configuration. Gemini Flash Lite is charged at listed rates and eligible for included credits; eligibility and available credits for this project must be verified. The Gateway's soft limits do not guarantee no overshoot. This release supports included monthly credits only: leave the feature off if the team is on a paid Gateway tier, has auto-top-up, or free-tier model access cannot be verified. The app environment is an operator attestation; it cannot see Vercel’s billing plan or enforce a billing cap by itself. Do not enable paid usage or buy credits.
3. Review the student data, purpose, access, and provider/platform retention and logging settings. The requests require no training; this is not a zero-data-retention guarantee. Do not route student or production data to Nemotron's trial-only free endpoint.
4. Only after the reviews set `AEROLEARN_GATEWAY_FUNDING_MODE=free-tier-only`, and set `AEROLEARN_GATEWAY_ENABLED`, `AEROLEARN_GATEWAY_CREDITS_VERIFIED`, and `AEROLEARN_GATEWAY_PRIVACY_APPROVED` to true. Before serving students, verify one explicitly authorized synthetic test on the real account with production student data excluded.
5. Keep ALOC AI review off until question rights explicitly permit sending source content through Gateway. The ALOC sync cron has a second independent switch. Leave scheduled lesson generation off until a separate budget and staff review process is approved. The new lesson path saves drafts, even when AI review passes; it does not publish lessons.

Official references: [pricing](https://vercel.com/docs/ai-gateway/pricing), [OIDC](https://vercel.com/docs/ai-gateway/authentication-and-byok/oidc), [prompt-training controls](https://vercel.com/docs/ai-gateway/security-and-compliance/disallow-prompt-training), [transcription](https://vercel.com/docs/ai-gateway/modalities/speech-to-text).

/** Full P0-C real local GoTrue/PostgREST/RLS/Next/browser verification. */
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
export async function verifyTeacherDashboard({
  pool,
  admin,
  actors,
  cfg,
  request,
  browser,
  base,
  ok,
}) {
  const evidence = "docs/evidence/teaching";
  mkdirSync(evidence, { recursive: true });
  const endpoint = "/api/institutional/teaching";
  assert.equal(
    (await request("operator", endpoint)).status,
    403,
    "Reporting database switch defaults off",
  );
  await pool.query("update institutional_reporting.controls set enabled=true");
  for (const name of [
    "reportAdminA",
    "reportAdminB",
    "reportTeacherA",
    "reportTeacherB",
    "reportLearner1",
    "reportLearner2",
    "reportLearner3",
    "reportLearnerB",
  ]) {
    const email = `${name.toLowerCase()}@example.invalid`,
      password = crypto.randomUUID() + "!aA9";
    const user = ok(
      await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      }),
    ).user;
    await pool.query(
      "update public.users set data=data||$2::jsonb where id=$1",
      [
        user.id,
        JSON.stringify({
          role: "student",
          displayName: "Synthetic " + name,
          onboardingCompleted: true,
          learningMode: "exam",
          examType: "WAEC",
          subjects: ["Economics"],
          studyEmailsEnabled: false,
        }),
      ],
    );
    const client = createClient(cfg.API_URL, cfg.ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const session = ok(
      await client.auth.signInWithPassword({ email, password }),
    ).session;
    actors[name] = { id: user.id, client, session };
  }
  const foundation = async (name, action, org, payload) =>
    ok(
      await actors[name].client.rpc("institutional_command", {
        p_action: action,
        p_institution_id: org,
        p_payload: payload,
      }),
    );
  const a = (
      await foundation("operator", "create_institution", null, {
        name: "Synthetic Reporting A",
      })
    ).institution_id,
    b = (
      await foundation("operator", "create_institution", null, {
        name: "Synthetic Reporting B",
      })
    ).institution_id;
  for (const [name, org, role] of [
    ["reportAdminA", a, "school_admin"],
    ["reportTeacherA", a, "teacher"],
    ["reportAdminB", b, "school_admin"],
    ["reportTeacherB", b, "teacher"],
  ]) {
    const invite = await foundation("operator", "invite_staff", org, {
      email: actors[name].session.user.email,
      role,
    });
    actors[name].membership = (
      await foundation(name, "accept_invite", org, { token: invite.token })
    ).id;
  }
  const cohort = (
      await foundation("reportAdminA", "create_cohort", a, {
        name: "SS3 Reporting A",
      })
    ).id,
    empty = (
      await foundation("reportAdminA", "create_cohort", a, {
        name: "Empty assigned cohort",
      })
    ).id,
    unassigned = (
      await foundation("reportAdminA", "create_cohort", a, {
        name: "Restricted other cohort",
      })
    ).id,
    cohortB = (
      await foundation("reportAdminB", "create_cohort", b, {
        name: "SS3 Reporting B",
      })
    ).id;
  for (const co of [cohort, empty])
    await foundation("reportAdminA", "assign_cohort", a, {
      cohort_id: co,
      membership_id: actors.reportTeacherA.membership,
    });
  await foundation("reportAdminB", "assign_cohort", b, {
    cohort_id: cohortB,
    membership_id: actors.reportTeacherB.membership,
  });
  for (const [name, org, co, alias] of [
    ["reportLearner1", a, cohort, "CP-001"],
    ["reportLearner2", a, cohort, "CP-002"],
    ["reportLearner3", a, cohort, "CP-003"],
    ["reportLearnerB", b, cohortB, "CP-B01"],
  ]) {
    actors[name].membership = (
      await foundation("operator", "enroll_learner", org, {
        user_id: actors[name].id,
        alias,
      })
    ).id;
    await foundation(
      org === a ? "reportAdminA" : "reportAdminB",
      "assign_cohort",
      org,
      { cohort_id: co, membership_id: actors[name].membership },
    );
  }
  const lic = async (action, payload, org = a) => {
    const r = await request(
      "operator",
      "/api/institutional/licensing",
      { action, institution_id: org, payload },
      org,
    );
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body;
  };
  const clock = (await pool.query("select clock_timestamp() as now")).rows[0]
    .now;
  const start = new Date(clock.getTime() - 86400000).toISOString(),
    end = new Date(clock.getTime() + 10 * 86400000).toISOString();
  const term = crypto.randomUUID(),
    emptyTerm = crypto.randomUUID();
  for (const [id, co, ref] of [
    [term, cohort, "REPORTING-TERM-A"],
    [emptyTerm, empty, "REPORTING-EMPTY-A"],
  ]) {
    await lic("draft_term", {
      id,
      cohort_id: co,
      starts_at: start,
      ends_at: end,
      seat_cap: 3,
      quoted_minor: 0,
      renewal_of: null,
    });
    await lic("approve_term", { id, approval_ref: ref });
    await lic("activate_term", { id });
  }
  for (let n = 1; n <= 10; n++)
    await pool.query(
      "insert into public.practice_questions(id,data) values($1,$2)",
      [
        `c-report-${String(n).padStart(2, "0")}`,
        {
          publicationStatus: "approved",
          exam: "WAEC",
          subject: "Economics",
          question: `P0-C software fixture ${n}: select Correct`,
          options: { A: "Correct", B: "Other B", C: "Other C", D: "Other D" },
          correctAnswer: "A",
          explanation:
            "Synthetic worked explanation: A is explicitly labelled Correct. Not curriculum content.",
          source:
            "Synthetic software fixture only; not school teaching material",
        },
      ],
    );
  const command = (name, action, payload, org = a) =>
    request(name, endpoint, { institution_id: org, action, payload }, org);
  const context = (await request("reportTeacherA", endpoint, null, a)).body;
  assert.equal(context.role, "teacher");
  assert.equal(context.cohorts.length, 2);
  assert.ok(!context.cohorts.some((c) => c.id === unassigned));
  const pageFor = async (name, width, path = "/app/institutional/teacher") => {
    const ctx = await browser.newContext({
      viewport: { width, height: 900 },
      timezoneId: name === "reportTeacherA" ? "America/Los_Angeles" : "UTC",
    });
    await ctx.addCookies([
      {
        name: "sb-127-auth-token",
        value:
          "base64-" +
          Buffer.from(JSON.stringify(actors[name].session)).toString(
            "base64url",
          ),
        domain: "127.0.0.1",
        path: "/",
      },
    ]);
    const page = await ctx.newPage();
    page.setDefaultTimeout(60000);
    page.on("dialog", (d) => d.accept());
    await page.goto(base + path + "?institution=" + a);
    return { ctx, page };
  };
  const capture = async (page, file) => {
    const dismiss = page.getByRole("button", {
      name: "Dismiss streak message",
      exact: true,
    });
    if (await dismiss.count()) await dismiss.click();
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(150);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.screenshot({ path: evidence + "/" + file, fullPage: true });
  };
  // Exercise real operator content lookup and atomic two-activity assignment UI.
  const operator = await pageFor("operator", 1280);
  await operator.page
    .getByLabel("Activity term", { exact: true })
    .selectOption(term);
  await operator.page
    .getByRole("button", { name: "Load approved revision items", exact: true })
    .click();
  for (let n = 1; n <= 10; n++)
    await operator.page
      .getByLabel(
        `Activity ${n <= 5 ? 1 : 2} item c-report-${String(n).padStart(2, "0")}`,
        { exact: true },
      )
      .check();
  await operator.page
    .getByLabel("Activity one title", { exact: true })
    .fill("P0-C revision one");
  await operator.page
    .getByLabel("Activity two title", { exact: true })
    .fill("P0-C revision two");
  await operator.page
    .getByLabel("Opens (device time)", { exact: true })
    .fill(new Date(clock).toISOString().slice(0, 16));
  await operator.page
    .getByLabel("Closes (device time)", { exact: true })
    .fill(new Date(clock.getTime() + 2 * 86400000).toISOString().slice(0, 16));
  await operator.page
    .getByRole("button", {
      name: "Assign two formative activities",
      exact: true,
    })
    .click();
  await operator.page
    .getByRole("status")
    .filter({ hasText: "Two formative activities assigned" })
    .waitFor();
  await capture(operator.page, "operator-setup-1280.png");
  await operator.ctx.close();
  const program = (
    await pool.query(
      "select id from institutional_reporting.programs where institution_id=$1 and term_id=$2",
      [a, term],
    )
  ).rows[0].id;
  const ids1 = [1, 2, 3, 4, 5].map(
      (n) => "c-report-" + String(n).padStart(2, "0"),
    ),
    ids2 = [6, 7, 8, 9, 10].map(
      (n) => "c-report-" + String(n).padStart(2, "0"),
    );
  const emptyProgram = crypto.randomUUID();
  const emptyPayload = {
    id: emptyProgram,
    term_id: emptyTerm,
    opens_at: new Date(clock).toISOString(),
    closes_at: new Date(clock.getTime() + 2 * 86400000).toISOString(),
    activities: [
      { title: "Empty activity one", question_ids: ids1 },
      { title: "Empty activity two", question_ids: ids2 },
    ],
  };
  assert.equal(
    (await command("reportTeacherA", "create_program", emptyPayload)).status,
    403,
  );
  assert.equal(
    (await command("operator", "create_program", emptyPayload)).status,
    200,
  );
  assert.equal(
    (
      await command("operator", "record_invitation", {
        program_id: program,
        alias: "CP-001",
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await command("operator", "record_invitation", {
        program_id: program,
        alias: "CP-001",
      })
    ).status,
    200,
  );
  const delivery = await lic("issue_batch", {
    id: crypto.randomUUID(),
    term_id: term,
    quantity: 2,
    expires_at: new Date(clock.getTime() + 86400000).toISOString(),
  });
  for (const [name, index] of [
    ["reportLearner1", 0],
    ["reportLearner2", 1],
  ])
    assert.equal(
      (
        await request(
          name,
          "/api/institutional/licensing",
          {
            action: "redeem",
            institution_id: a,
            payload: { code: delivery.codes[index].code },
          },
          a,
        )
      ).status,
      200,
    );
  const activities = (
    await request("reportLearner1", endpoint + "?view=activities", null, a)
  ).body.activities.filter((x) => x.program_id === program);
  assert.equal(activities.length, 2);
  assert.equal(
    (
      await request(
        "reportLearner1",
        endpoint + `?view=report&cohort_id=${cohort}&program_id=${program}`,
        null,
        a,
      )
    ).status,
    403,
  );
  // Real learner UI, including a lost response AFTER the server committed.
  const learnerPage = await pageFor(
    "reportLearner1",
    360,
    "/app/institutional/activities",
  );
  for (const title of ["P0-C revision one", "P0-C revision two"]) {
    const card = learnerPage.page.getByRole("article").filter({
      has: learnerPage.page.getByRole("heading", {
        name: title + " · version 1",
        exact: true,
      }),
    });
    await card
      .getByRole("button", { name: "Start activity", exact: true })
      .click();
    for (let n = 1; n <= 5; n++)
      await learnerPage.page
        .getByLabel(
          `Question ${n} answer ${title.endsWith("two") && n === 1 ? "B" : "A"}`,
          { exact: true },
        )
        .check();
    if (title.endsWith("one")) {
      let lost = false;
      await learnerPage.page.route(
        "**/api/institutional/teaching",
        async (route) => {
          const data = route.request().postDataJSON();
          if (data?.action === "submit" && !lost) {
            lost = true;
            await route.fetch();
            await route.fulfill({
              status: 503,
              contentType: "application/json",
              body: JSON.stringify({
                error: "Synthetic lost response; retry your saved submission.",
              }),
            });
          } else await route.continue();
        },
      );
      await learnerPage.page
        .getByRole("button", { name: "Submit complete activity", exact: true })
        .click();
      await learnerPage.page
        .getByRole("alert")
        .filter({ hasText: "Synthetic lost response" })
        .waitFor();
      await learnerPage.page.unroute("**/api/institutional/teaching");
    }
    await learnerPage.page
      .getByRole("button", { name: "Submit complete activity", exact: true })
      .click();
    await learnerPage.page
      .getByRole("heading", {
        name: title + ": " + (title.endsWith("one") ? "5/5" : "4/5"),
        exact: true,
      })
      .waitFor();
    await learnerPage.page
      .getByText("Synthetic worked explanation:", { exact: false })
      .first()
      .waitFor();
    if (title.endsWith("two"))
      await capture(learnerPage.page, "learner-review-360.png");
    await learnerPage.page
      .getByRole("button", { name: "Back to assigned activities", exact: true })
      .click();
  }
  await learnerPage.page.reload();
  await learnerPage.page
    .getByRole("button", { name: "Open worked review", exact: true })
    .first()
    .click();
  await learnerPage.page
    .getByRole("heading", { name: "P0-C revision one: 5/5", exact: true })
    .waitFor();
  await learnerPage.ctx.close();
  // Learner two completes one; duplicate retries and unfinished second activity excluded.
  const first = await command("reportLearner2", "start", {
    activity_id: activities[0].id,
    request_id: crypto.randomUUID(),
  });
  assert.equal(first.status, 200);
  assert.ok(
    first.body.questions.every(
      (q) => !("correctAnswer" in q) && !("explanation" in q),
    ),
  );
  const answers = Object.fromEntries(
    first.body.questions.map((q, i) => [q.id, i < 3 ? "A" : "B"]),
  );
  const completed = await Promise.all([
    command("reportLearner2", "submit", { attempt_id: first.body.id, answers }),
    command("reportLearner2", "submit", { attempt_id: first.body.id, answers }),
  ]);
  assert.ok(
    completed.every((r) => r.status === 200 && r.body.result.score === 3),
  );
  await command("reportLearner2", "start", {
    activity_id: activities[1].id,
    request_id: crypto.randomUUID(),
  });
  assert.equal(
    (await command("reportLearner3", "review", { attempt_id: first.body.id }))
      .status,
    403,
  );
  assert.equal(
    (await command("reportLearnerB", "review", { attempt_id: first.body.id }))
      .status,
    403,
  );
  await pool.query("insert into public.quiz_results(id,data) values($1,$2)", [
    "report-forged-legacy",
    {
      source: "mock_verified",
      userId: actors.reportLearner3.id,
      score: 999,
      totalQuestions: 999,
    },
  ]);
  await pool.query("update public.users set data=data||$2::jsonb where id=$1", [
    actors.reportLearner3.id,
    { xp: 999999, totalQuestionsCorrect: 999999 },
  ]);
  const query = `?view=report&cohort_id=${cohort}&program_id=${program}`;
  let report = await request("reportTeacherA", endpoint + query, null, a);
  assert.equal(report.status, 200);
  const counts = report.body.counts;
  assert.equal(counts.enrolled, 3);
  assert.equal(counts.invited, 1);
  assert.equal(counts.activated, 2);
  assert.equal(counts.active, 2);
  assert.equal(counts.completed_both, 1);
  assert.equal(counts.completed_exactly_one, 1);
  assert.equal(counts.completed_none, 1);
  assert.equal(counts.pending_all, 3);
  assert.equal(report.body.subjects[0].correct, 12);
  assert.equal(report.body.subjects[0].items, 15);
  assert.equal(report.body.subjects[0].percentage, 80);
  assert.equal(report.body.trusted_performance, null);
  assert.ok(report.body.last_submission_at);
  for (const forbidden of [
    "correctAnswer",
    "explanation",
    "user_id",
    "email",
    "displayName",
    "photoURL",
    ...["reportLearner1", "reportLearner2", "reportLearner3"].map(
      (n) => actors[n].id,
    ),
  ])
    assert.ok(!JSON.stringify(report.body).includes(forbidden));
  assert.equal(
    (await request("reportTeacherB", endpoint + query, null, a)).status,
    403,
  );
  assert.equal(
    (
      await request(
        "reportTeacherA",
        endpoint + `?view=report&cohort_id=${unassigned}&program_id=${program}`,
        null,
        a,
      )
    ).status,
    403,
  );
  assert.ok(
    (
      await actors.reportTeacherA.client
        .schema("institutional_reporting")
        .from("submissions")
        .select("*")
    ).error,
  );
  await foundation("reportLearner2", "withdraw", a, {});
  report = await request("reportTeacherA", endpoint + query, null, a);
  assert.equal(report.body.counts.enrolled, 3);
  assert.equal(report.body.counts.currently_enrolled, 2);
  assert.equal(report.body.counts.withdrawn, 1);
  assert.equal(report.body.counts.pending_current, 2);
  assert.equal(report.body.subjects[0].items, 15);
  assert.equal(
    (await command("reportLearner2", "review", { attempt_id: first.body.id }))
      .status,
    403,
  );
  for (const width of [360, 1280]) {
    const teacher = await pageFor("reportTeacherA", width);
    await teacher.page
      .getByLabel("Report cohort", { exact: true })
      .selectOption(cohort);
    await teacher.page
      .locator('[data-metric="All enrolled"]')
      .filter({ hasText: "3" })
      .waitFor();
    await teacher.page.locator('[data-learner-alias="CP-001"]').waitFor();
    await teacher.page
      .getByText("12 correct of 15 submitted items (80%)", { exact: false })
      .waitFor();
    const text = await teacher.page.locator("body").innerText();
    for (const name of ["reportLearner1", "reportLearner2", "reportLearner3"])
      assert.ok(!text.includes(actors[name].session.user.email));
    assert.ok(text.includes("WAT"));
    await capture(teacher.page, `teacher-${width}.png`);
    if (width === 360) {
      await teacher.page
        .getByLabel("Report cohort", { exact: true })
        .selectOption(empty);
      await teacher.page
        .getByText("No learners have been enrolled in this program.", {
          exact: true,
        })
        .waitFor();
      await capture(teacher.page, "teacher-empty-360.png");
      await teacher.page
        .getByLabel("Report cohort", { exact: true })
        .selectOption(cohort);
      await teacher.page.locator('[data-learner-alias="CP-001"]').waitFor();
      let releaseLoading;
      const loadingGate = new Promise((resolve) => {
        releaseLoading = resolve;
      });
      await teacher.page.route(
        "**/api/institutional/teaching?view=report*",
        async (route) => {
          await loadingGate;
          await route.continue();
        },
      );
      await teacher.page
        .getByRole("button", { name: "Refresh report", exact: true })
        .click();
      await teacher.page
        .getByText("Loading verified cohort records…", { exact: true })
        .waitFor();
      releaseLoading();
      await teacher.page.locator('[data-learner-alias="CP-001"]').waitFor();
      await teacher.page.unroute("**/api/institutional/teaching?view=report*");
      await teacher.page.route(
        "**/api/institutional/teaching?view=report*",
        (route) =>
          route.fulfill({
            status: 503,
            contentType: "application/json",
            body: JSON.stringify({ error: "Synthetic report outage. Retry." }),
          }),
      );
      await teacher.page
        .getByRole("button", { name: "Refresh report", exact: true })
        .click();
      await teacher.page
        .getByRole("alert")
        .filter({ hasText: "Synthetic report outage" })
        .waitFor();
      await capture(teacher.page, "teacher-error-360.png");
      await teacher.page.unroute("**/api/institutional/teaching?view=report*");
      await teacher.page
        .getByRole("button", { name: "Refresh report", exact: true })
        .click();
      await teacher.page.locator('[data-learner-alias="CP-001"]').waitFor();
      await foundation("reportAdminA", "remove_from_cohort", a, {
        cohort_id: cohort,
        membership_id: actors.reportTeacherA.membership,
      });
      await teacher.page
        .getByRole("button", { name: "Refresh report", exact: true })
        .click();
      await teacher.page
        .getByRole("alert")
        .filter({ hasText: "Access is restricted" })
        .waitFor();
      assert.equal(
        await teacher.page.locator("[data-learner-alias]").count(),
        0,
      );
      await capture(teacher.page, "teacher-restricted-360.png");
      assert.equal(
        (await request("reportTeacherA", endpoint + query, null, a)).status,
        403,
      );
      await foundation("reportAdminA", "assign_cohort", a, {
        cohort_id: cohort,
        membership_id: actors.reportTeacherA.membership,
      });
    }
    await teacher.ctx.close();
  }
  await foundation("reportAdminA", "revoke_member", a, {
    id: actors.reportTeacherA.membership,
  });
  assert.equal(
    (await request("reportTeacherA", endpoint + query, null, a)).status,
    403,
  );
  const summary =
    "PASS: real GoTrue/PostgREST/RLS; prospective operator UI setup with approved synthetic content; 3 enrolled, 1 recorded invitation, 2 activated/active, 1 both, 1 exactly-one, 1 none, 12/15 formative accuracy; immutable version/grading, duplicate and post-commit lost-response retry, unfinished/forged legacy exclusion; withdrawal keeps original denominator; cross-school/unassigned denial and same-JWT teacher revocation; own worked review reload; no student contacts or protected answers in reports; WAT display on a non-WAT device; responsive 360px/1280px, empty/error/restricted states. Trusted/shared assessments disabled, Mathematics draft unchanged. Synthetic data only.\n";
  writeFileSync(evidence + "/summary.txt", summary);
  writeFileSync(
    evidence + "/reconciled-counts.json",
    JSON.stringify(
      {
        expected: {
          enrolled: 3,
          invited: 1,
          activated: 2,
          active: 2,
          both: 1,
          exactly_one: 1,
          none: 1,
          correct: 12,
          items: 15,
        },
        actual: report.body.counts,
        subjects: report.body.subjects,
      },
      null,
      2,
    ),
  );
  console.log(summary);
}

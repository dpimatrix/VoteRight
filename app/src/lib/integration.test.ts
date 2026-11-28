import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";

/* Integration tests against a REAL PostgreSQL, added with the 2026-11-28
   audit. They prove that the guardrails hold where they actually live -- in
   the SQL and the database constraints -- which unit tests of pure functions
   cannot do.

   Skipped unless INTEGRATION_DATABASE_URL is set. They WRITE to that
   database, so point them only at a throwaway one built from
   docs/SCHEMA.sql + db/seed.sql:

     docker run -d --name vr-scratch -e POSTGRES_PASSWORD=scratch -p 127.0.0.1:55439:5432 postgres:17-alpine
     docker exec vr-scratch psql -U postgres -c "CREATE DATABASE vrtest"
     docker exec -i vr-scratch psql -U postgres -d vrtest -v ON_ERROR_STOP=1 -q < docs/SCHEMA.sql
     docker exec -i vr-scratch psql -U postgres -d vrtest -v ON_ERROR_STOP=1 -q < db/seed.sql
     INTEGRATION_DATABASE_URL=postgres://postgres:scratch@127.0.0.1:55439/vrtest npx vitest run src/lib/integration.test.ts
*/

const URL = process.env.INTEGRATION_DATABASE_URL;
const U = (n: string) => `00000000-0000-4000-8000-000000000${n}`;
// seed fixtures (db/seed.sql)
const VOTER1 = U("a01"), VOTER2 = U("a02"), VOTER4 = U("a04");
const TRENT = U("201");
const PATHWAY_OFFICE = U("f03"), PATHWAY_PETITION = U("f07");
const PROPOSAL_DEBATING = U("b01"), PROPOSAL_SECONDING = U("b02");
const THREAD_OPEN = U("c01"), THREAD_CLOSED = U("c02");
const REF_OPEN = U("e01");
const FLAG_OPEN = U("901");

describe.skipIf(!URL)("guardrails against a real database", () => {
  let db: typeof import("./db").db;

  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    process.env.ADMIN_SESSION_SECRET = "integration-test-secret";
    ({ db } = await import("./db"));
    // Residents of the pilot county, verified well before any referendum.
    await db().query(`UPDATE users SET verification_tier = 'payment_verified' WHERE id = ANY($1::uuid[])`, [[VOTER1, VOTER2]]);
  });

  describe("campaigns (C1)", () => {
    it("refuses a campaign that names a politician without a source", async () => {
      const { createCampaign } = await import("./accountability");
      const base = { userId: VOTER1, pathwayId: PATHWAY_OFFICE, targetType: "politician" as const, politicianId: TRENT };
      const noSource = await createCampaign({ ...base, description: "Missed every district office hour in 2025." });
      expect(noSource).toEqual({ ok: false, reason: "citation_required" });
      const badSource = await createCampaign({ ...base, description: "Missed every district office hour in 2025.", citationUrl: "washingtonpost.com/x" });
      expect(badSource).toEqual({ ok: false, reason: "citation" });
      const tooShort = await createCampaign({ ...base, description: "bad", citationUrl: "https://example.org/a" });
      expect(tooShort).toEqual({ ok: false, reason: "description" });
    });

    it("refuses a pathway or politician outside the resident's own offices", async () => {
      const { createCampaign } = await import("./accountability");
      const res = await createCampaign({
        userId: VOTER1, pathwayId: randomUUID(), targetType: "politician", politicianId: TRENT,
        description: "Missed every district office hour in 2025.", citationUrl: "https://example.org/a",
      });
      expect(res).toEqual({ ok: false, reason: "pathway" });
    });

    it("keeps a new campaign private to its author until approved, and off the profile", async () => {
      const { createCampaign, listCampaigns, campaignDetail, campaignsForPolitician, adminModerateCampaign, supportCampaign } =
        await import("./accountability");
      const made = await createCampaign({
        userId: VOTER1, pathwayId: PATHWAY_PETITION, targetType: "charter_or_law_change",
        reformTitle: "Add an integration-test provision to the charter",
        description: "A reform campaign created by the integration test suite.",
      });
      expect(made.ok).toBe(true);
      const id = (made as { ok: true; id: string }).id;
      expect((await listCampaigns(VOTER1)).some((c) => c.id === id)).toBe(true);
      expect((await listCampaigns(VOTER2)).some((c) => c.id === id)).toBe(false);
      expect((await listCampaigns(null)).some((c) => c.id === id)).toBe(false);
      expect(await campaignDetail(id, VOTER2)).toBeNull();
      expect(await supportCampaign(id, VOTER2, "address_verified")).toBe("not_eligible"); // not public yet
      expect(await adminModerateCampaign(id, "approved", "tester")).toBe("ok");
      expect((await listCampaigns(null)).some((c) => c.id === id)).toBe(true);
      expect(await supportCampaign(id, VOTER2, "address_verified")).toBe("ok");
      expect(await adminModerateCampaign(id, "removed", "tester")).toBe("ok");
      expect(await campaignDetail(id, VOTER1)).toBeNull(); // removed: hidden even from the author
      // the politician's profile only ever lists approved campaigns
      for (const c of await campaignsForPolitician(TRENT)) expect(c.status).not.toBe("closed");
    });

    it("cannot approve a politician campaign that has no source", async () => {
      const { adminModerateCampaign } = await import("./accountability");
      const { rows } = await db().query(
        `INSERT INTO accountability_campaigns (pathway_id, target_type, politician_id, initiated_by_user_id, description, disclosure_text)
         VALUES ($1, 'politician', $2, $3, 'An uncited claim inserted directly.', 'x') RETURNING id`,
        [PATHWAY_OFFICE, TRENT, VOTER1],
      );
      expect(await adminModerateCampaign(rows[0].id, "approved", "tester")).toBe("needs_citation");
    });
  });

  describe("integrity flags (H1 / db H5)", () => {
    const solo = { id: "dev", username: "solo-admin" };

    it("the database refuses to publish a flag with no evidence, or one that is not upheld", async () => {
      await expect(db().query(`UPDATE integrity_flags SET status = 'upheld', published = TRUE WHERE id = $1`, [FLAG_OPEN])).rejects.toThrow(/without a linked citation/);
      await expect(db().query(`UPDATE integrity_flags SET status = 'disputed', published = TRUE WHERE id = $1`, [U("902")])).rejects.toThrow(/publish_gate/);
    });

    it("walks the workflow: evidence, recorded reply request, reply, then uphold", async () => {
      const { adminAttachEvidence, adminFlagEvent, adminResolveFlag, publishedFlagsFor } = await import("./queries");
      expect(await adminResolveFlag(FLAG_OPEN, "upheld", "note", solo)).toEqual({ ok: false, reason: "no_evidence" });
      expect(await adminAttachEvidence(FLAG_OPEN, "not a url", "t", "p", "solo-admin")).toEqual({ ok: false, reason: "bad_url" });
      expect(await adminAttachEvidence(FLAG_OPEN, "https://legistar.example/fy27-levy", "FY27 levy roll call", "Legistar", "solo-admin", "2026-06-20")).toEqual({ ok: true });
      expect(await adminResolveFlag(FLAG_OPEN, "upheld", "note", solo)).toEqual({ ok: false, reason: "reply_window_open" });
      expect(await adminFlagEvent(FLAG_OPEN, "reply_received", "REPLY: x", "solo-admin")).toEqual({ ok: false, reason: "no_reply_request" });
      expect(await adminFlagEvent(FLAG_OPEN, "reply_requested", "Sent by email 2026-11-28", "solo-admin")).toEqual({ ok: true });
      expect(await adminFlagEvent(FLAG_OPEN, "reply_requested", "again", "solo-admin")).toEqual({ ok: false, reason: "already_requested" });
      expect(await adminResolveFlag(FLAG_OPEN, "upheld", "note", solo)).toEqual({ ok: false, reason: "reply_window_open" });
      expect(await adminFlagEvent(FLAG_OPEN, "reply_received", "REPLY: the vote was procedural.", "solo-admin")).toEqual({ ok: true });

      // two-person rule: with another disputes admin on file, the requester cannot uphold
      const other = await db().query(`INSERT INTO admin_accounts (username, totp_secret) VALUES ('second-admin', 'x') RETURNING id`);
      await db().query(`INSERT INTO admin_screen_access (admin_id, screen_key) VALUES ($1, 'disputes')`, [other.rows[0].id]);
      expect(await adminResolveFlag(FLAG_OPEN, "upheld", "note", solo)).toEqual({ ok: false, reason: "second_admin_required" });
      expect(await adminResolveFlag(FLAG_OPEN, "upheld", "Resolved: UPHELD", { id: other.rows[0].id, username: "second-admin" })).toEqual({ ok: true });

      const pub = await publishedFlagsFor(U("202"));
      expect(pub.some((f) => f.id === FLAG_OPEN)).toBe(true);
      expect(await adminResolveFlag(FLAG_OPEN, "dismissed", "x", solo)).toEqual({ ok: false, reason: "not_open" });
    });

    it("event history is append-only", async () => {
      await expect(db().query(`UPDATE integrity_flag_status_events SET note = 'rewritten' WHERE integrity_flag_id = $1`, [FLAG_OPEN])).rejects.toThrow(/append-only/);
      await expect(db().query(`DELETE FROM promise_status_events`)).rejects.toThrow(/append-only/);
    });
  });

  describe("debates (M3, M4, M12, H5)", () => {
    it("hides an unreviewed proposal from everyone but its author", async () => {
      const { createProposal, listProposals, debateDetail, secondProposal, moderateProposal } = await import("./debates");
      const topic = (await db().query(`SELECT id FROM topics LIMIT 1`)).rows[0].id as string;
      expect(await createProposal({ userId: VOTER1, topicId: topic, title: "x", body: "y" })).toEqual({ signatureInvalid: false, invalid: true });
      const made = await createProposal({ userId: VOTER1, topicId: topic, title: "Integration test proposal", body: "A proposal body long enough to be accepted." });
      const id = (made as { id: string }).id;
      expect((await listProposals(null)).some((p) => p.id === id)).toBe(false);
      expect((await listProposals(VOTER1)).some((p) => p.id === id)).toBe(true);
      expect(await debateDetail(id, VOTER2)).toBeNull();
      expect(await secondProposal(id, VOTER2, "payment_verified")).toEqual({ notOpen: true });
      await moderateProposal(id, "approved", "tester");
      expect((await listProposals(null)).some((p) => p.id === id)).toBe(true);
      expect(await secondProposal(id, VOTER1, "payment_verified")).toEqual({ selfSecond: true });
      expect(await secondProposal(id, VOTER2, "payment_verified")).toEqual({ signatureInvalid: false, selfSecond: false });
      await moderateProposal(id, "removed", "tester");
      expect(await debateDetail(id, VOTER1)).toBeNull();
    });

    it("refuses arguments on a closed thread, bad links, and non-residents", async () => {
      const { postArgument } = await import("./debates");
      const base = { userId: VOTER1, side: "for" as const, body: "A plain opinion with no figures in it at all." };
      expect(await postArgument({ ...base, threadId: THREAD_CLOSED })).toMatchObject({ error: "closed" });
      expect(await postArgument({ ...base, threadId: randomUUID() })).toMatchObject({ error: "closed" });
      expect(await postArgument({ ...base, threadId: THREAD_OPEN, citationUrl: "washingtonpost.com/x" })).toMatchObject({ error: "citation" });
      const outsider = (await db().query(`INSERT INTO users (auth_id, verification_tier) VALUES ($1, 'payment_verified') RETURNING id`, [`user:${randomUUID()}`])).rows[0].id;
      expect(await postArgument({ ...base, userId: outsider, threadId: THREAD_OPEN })).toMatchObject({ error: "not_eligible" });
      const ok = await postArgument({ ...base, threadId: THREAD_OPEN, citationUrl: "https://example.org/report", citationTitle: "Investigation: X misused funds" });
      expect(ok).toHaveProperty("id");
      const cit = await db().query(
        `SELECT c.title, c.publisher, c.archive_url, c.published_at FROM argument_citations ac JOIN citations c ON c.id = ac.citation_id WHERE ac.argument_id = $1`,
        [(ok as { id: string }).id],
      );
      // the user-typed "title" is never stored as the source's title; no archive copy or date is invented
      expect(cit.rows[0]).toEqual({ title: "https://example.org/report", publisher: "example.org", archive_url: null, published_at: null });
    });

    it("deletes private agreement and call-the-question votes when a thread closes", async () => {
      const { agreeVote, forceCloseThread } = await import("./debates");
      const arg = (await db().query(`SELECT id FROM arguments WHERE thread_id = $1 AND moderation_status = 'approved' LIMIT 1`, [THREAD_OPEN])).rows[0].id;
      expect(await agreeVote(arg, VOTER2, "agree")).toEqual({ ok: true });
      const before = await db().query(`SELECT count(*)::int AS n FROM argument_agreement_votes v JOIN arguments a ON a.id = v.argument_id WHERE a.thread_id = $1`, [THREAD_OPEN]);
      expect(before.rows[0].n).toBeGreaterThan(0);
      expect(await forceCloseThread(THREAD_OPEN, "tester", "integration test")).toEqual({ ok: true });
      const after = await db().query(
        `SELECT (SELECT count(*)::int FROM argument_agreement_votes v JOIN arguments a ON a.id = v.argument_id WHERE a.thread_id = $1) AS votes,
                (SELECT count(*)::int FROM call_the_question_votes WHERE thread_id = $1) AS ctq,
                (SELECT agree_count FROM arguments WHERE id = $2) AS kept_total`,
        [THREAD_OPEN, arg],
      );
      expect(after.rows[0].votes).toBe(0);
      expect(after.rows[0].ctq).toBe(0);
      expect(after.rows[0].kept_total).toBeGreaterThan(0); // the aggregate stays
    });
  });

  describe("scoring evidence and archive copies (M2, M5)", () => {
    it("only cited positions reach the engine, and an uncited coding cannot be confirmed", async () => {
      const { evidenceForPoliticians, adminCodingAction } = await import("./queries");
      const topic = (await db().query(`SELECT t.id AS topic_id, a.id AS axis_id FROM topic_axes a JOIN topics t ON t.id = a.topic_id LIMIT 1`)).rows[0];
      const pos = (await db().query(
        `INSERT INTO politician_positions (politician_id, topic_id, statement, source_type, citation_id)
         VALUES ($1, $2, 'An uncited statement.', 'interview', NULL) RETURNING id`, [TRENT, topic.topic_id])).rows[0].id;
      await expect(db().query(`INSERT INTO position_codings (position_id, axis_id, value, coding_method) VALUES ($1, $2, 1, 'staff')`, [pos, topic.axis_id])).rejects.toThrow(/no citation/);
      const coding = (await db().query(
        `INSERT INTO position_codings (position_id, axis_id, value, coding_method, confirmed_by_human) VALUES ($1, $2, 1, 'model_suggested', FALSE) RETURNING id`,
        [pos, topic.axis_id])).rows[0].id;
      await adminCodingAction(coding, "confirm", "tester");
      expect((await db().query(`SELECT usable_for_scoring FROM position_codings WHERE id = $1`, [coding])).rows[0].usable_for_scoring).toBe(false);
      const ev = await evidenceForPoliticians([TRENT]);
      for (const items of Object.values(ev[TRENT] ?? {})) for (const e of items) expect(e.statement).not.toBe("An uncited statement.");
    });

    it("the database only accepts a real timestamped snapshot as an archive copy", async () => {
      await expect(db().query(`INSERT INTO citations (url, archive_url) VALUES ('https://example.org/', 'https://web.archive.org/web/0/https://example.org/')`)).rejects.toThrow(/archive_is_snapshot/);
      await db().query(`INSERT INTO citations (url, archive_url) VALUES ('https://example.org/', 'https://web.archive.org/web/20261128101500/https://example.org/')`);
    });
  });

  describe("referenda (L4, M6, H3)", () => {
    it("refuses a ballot after the closing time even if the status has not flipped yet", async () => {
      const { castBallot } = await import("./referenda");
      await db().query(`UPDATE referenda SET closes_at = now() - interval '1 minute' WHERE id = $1`, [REF_OPEN]);
      expect(await castBallot(REF_OPEN, VOTER1, "yes")).toBe("closed");
    });

    it("cannot certify below the floor or while abuse flags are unreviewed", async () => {
      const { certifyReferendum, MIN_PUBLISH_BALLOTS } = await import("./referenda");
      await db().query(`UPDATE referenda SET status = 'closed' WHERE id = $1`, [REF_OPEN]);
      await db().query(`INSERT INTO anomaly_flags (user_id, action_type, reason, related_id) VALUES ($1, 'referendum_ballot', 'ip_velocity', $2)`, [VOTER1, REF_OPEN]);
      expect(await certifyReferendum(REF_OPEN, "", "Summary", 0)).toMatchObject({ ok: false, reason: "anomalies_unreviewed" });
      await db().query(`UPDATE anomaly_flags SET reviewed_at = now(), reviewed_action = 'confirmed_ok' WHERE related_id = $1`, [REF_OPEN]);
      const res = await certifyReferendum(REF_OPEN, "", "Summary", 0); // "0" from the form can no longer zero the gate
      if (res.ok) {
        const m = (await db().query(`SELECT publish_threshold_pct::float AS t, meets_publish_threshold, turnout_count FROM voter_mandates WHERE id = $1`, [res.mandateId])).rows[0];
        expect(m.t).toBeGreaterThanOrEqual(1);
        if (m.turnout_count < MIN_PUBLISH_BALLOTS) expect(m.meets_publish_threshold).toBe(false);
      } else {
        expect(res.reason).toBe("no_ballots");
      }
      await expect(db().query(`UPDATE voter_mandates SET publish_threshold_pct = 0`)).rejects.toThrow(/threshold_positive/);
    });
  });

  describe("sessions (M10)", () => {
    it("stores only a hash, accepts only server-style ids, and honours revocation", async () => {
      const { resolveSession, sessionHash } = await import("./anon");
      expect(await resolveSession("not-a-uuid", true)).toBeNull();
      const sid = randomUUID();
      expect(await resolveSession(sid, false)).toBeNull();
      const user = await resolveSession(sid, true);
      expect(user).toBeTruthy();
      expect(await resolveSession(sid, true)).toBe(user);
      const stored = await db().query(`SELECT session_hash FROM user_sessions WHERE user_id = $1`, [user]);
      expect(stored.rows[0].session_hash).toBe(sessionHash(sid));
      expect(stored.rows[0].session_hash).not.toContain(sid);
      expect((await db().query(`SELECT auth_id FROM users WHERE id = $1`, [user])).rows[0].auth_id).not.toContain(sid);
      await db().query(`UPDATE user_sessions SET revoked_at = now() WHERE session_hash = $1`, [sessionHash(sid)]);
      expect(await resolveSession(sid, true)).toBeNull();
    });

    it("adopts a pre-migration session and removes the clear value", async () => {
      const { resolveSession } = await import("./anon");
      const sid = randomUUID();
      const legacy = (await db().query(`INSERT INTO users (auth_id) VALUES ($1) RETURNING id`, [`anon:${sid}`])).rows[0].id;
      expect(await resolveSession(sid, false)).toBe(legacy);
      expect((await db().query(`SELECT auth_id FROM users WHERE id = $1`, [legacy])).rows[0].auth_id).toBe(`user:${legacy}`);
    });
  });

  describe("admin sign-in (H2)", () => {
    it("requires the password once set, refuses a replayed code, and backs off", async () => {
      const { createAdminAccount, loginWithCredentials, setOwnPassword, totpCode } = await import("./adminAuth");
      const name = `it-${randomUUID().slice(0, 8)}`;
      const { id, enrollmentUri } = await createAdminAccount(name);
      const secret = new globalThis.URL(enrollmentUri).searchParams.get("secret")!;
      // the seed is encrypted at rest
      expect((await db().query(`SELECT totp_secret FROM admin_accounts WHERE id = $1`, [id])).rows[0].totp_secret).toMatch(/^enc:v1:/);

      const now = Date.now();
      const code = totpCode(secret, now);
      expect(await loginWithCredentials(name, code)).toBeTruthy(); // no password yet: code alone, to set one
      expect(await loginWithCredentials(name, code)).toBeNull(); // same code again: refused
      expect(await setOwnPassword(id, "short", "")).toBe("too_short");
      expect(await setOwnPassword(id, "a-long-enough-password", "")).toBe("ok");

      const next = totpCode(secret, now + 30_000); // next step is inside the accepted skew
      expect(await loginWithCredentials(name, next)).toBeNull(); // right code, no password
      expect(await loginWithCredentials(name, next, "wrong-password-xx")).toBeNull();
      // wrong passwords alone never count against the account: the counter still
      // holds only the one replayed code from above
      expect((await db().query(`SELECT failed_logins FROM admin_accounts WHERE id = $1`, [id])).rows[0].failed_logins).toBe(1);
      expect(await loginWithCredentials(name, next, "a-long-enough-password")).toBeTruthy();

      // right password + wrong codes: counts, then locks
      for (let i = 0; i < 5; i++) expect(await loginWithCredentials(name, "000000", "a-long-enough-password")).toBeNull();
      const st = (await db().query(`SELECT failed_logins, locked_until > now() AS locked FROM admin_accounts WHERE id = $1`, [id])).rows[0];
      expect(st.failed_logins).toBe(5);
      expect(st.locked).toBe(true);
    });
  });

  describe("payments (M1)", () => {
    it("holds a third identity on one payment method; lists it for review", async () => {
      const { adminHeldPayments, releaseHeldPayment } = await import("./paymentVerification");
      const users = [VOTER1, VOTER2, VOTER4];
      for (const [i, u] of users.entries()) {
        await db().query(
          `INSERT INTO payment_verifications (user_id, method, gateway, amount_cents, status, method_fingerprint_hash, hold_reason)
           VALUES ($1, 'card', 'stripe', 500, 'succeeded', 'fp-shared', $2)`,
          [u, i === 2 ? "shared_payment_method" : null],
        );
      }
      const held = await adminHeldPayments();
      expect(held).toHaveLength(1);
      expect(held[0].shared_with).toBe(2);
      await releaseHeldPayment(held[0].id, "tester");
      expect(await adminHeldPayments()).toHaveLength(0);
      expect((await db().query(`SELECT verification_tier FROM users WHERE id = $1`, [VOTER4])).rows[0].verification_tier).toBe("payment_verified");
    });
  });

  describe("deletion (M7, M8)", () => {
    it("erases the user named by the request row, and only for an open deletion request", async () => {
      const { createRequest, executeDeletion } = await import("./privacy");
      const { resolveSession } = await import("./anon");
      const sid = randomUUID();
      const victim = (await resolveSession(sid, true))!;
      await db().query(
        `UPDATE users SET residence_jurisdiction_id = 'ocd-division/country:us/state:md/county:montgomery',
                congressional_district = '8', verification_tier = 'address_verified', display_name = 'Someone' WHERE id = $1`,
        [victim],
      );
      await db().query(`INSERT INTO api_keys (user_id, key_hash) VALUES ($1, $2)`, [victim, randomUUID()]);

      const access = await createRequest({ userId: victim, type: "access", details: "what do you hold?" });
      expect(await executeDeletion((access as { id: string }).id, "tester")).toEqual({ ok: false, reason: "not_a_deletion_request" });
      expect(await createRequest({ userId: victim, type: "appeal", appealOf: randomUUID() })).toEqual({ ok: false });

      const del = await createRequest({ userId: victim, type: "deletion", responseContact: "me@example.org" });
      expect(await executeDeletion((del as { id: string }).id, "tester")).toEqual({ ok: true });
      const u = (await db().query(
        `SELECT residence_jurisdiction_id, congressional_district, verification_tier, display_name, deleted_at IS NOT NULL AS deleted,
                (SELECT count(*)::int FROM api_keys WHERE user_id = $1) AS keys,
                (SELECT count(*)::int FROM user_sessions WHERE user_id = $1) AS sessions,
                (SELECT count(*)::int FROM privacy_requests WHERE user_id = $1 AND (details IS NOT NULL OR response_contact IS NOT NULL)) AS free_text
           FROM users WHERE id = $1`, [victim])).rows[0];
      expect(u).toEqual({
        residence_jurisdiction_id: null, congressional_district: null, verification_tier: "unverified",
        display_name: null, deleted: true, keys: 0, sessions: 0, free_text: 0,
      });
      expect(await resolveSession(sid, false)).toBeNull(); // the old session is gone
      expect(await executeDeletion((del as { id: string }).id, "tester")).toEqual({ ok: false, reason: "not_open" });
    });
  });
});

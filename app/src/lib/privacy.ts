import { db } from "./db";

/* MODPA rights machinery (Md. Code, Com. Law §14-4601 et seq.; notice lives at
   /privacy). In-app form → privacy_requests queue → admin console works the
   statutory clock. Deletion executes the ARCHITECTURE.md §10 pseudonymization. */

export const RESPONSE_DAYS = 45; // + one 45-day extension available (noted to admin)
export const APPEAL_DAYS = 60;

export function dueAt(receivedMs: number, type: string): Date {
  const days = type === "appeal" ? APPEAL_DAYS : RESPONSE_DAYS;
  return new Date(receivedMs + days * 24 * 3600 * 1000);
}

export type RequestType = "access" | "correction" | "deletion" | "portability" | "appeal";

export async function createRequest(opts: {
  userId: string;
  type: RequestType;
  details?: string;
  responseContact?: string;
  appealOf?: string;
}): Promise<{ ok: true; id: string } | { ok: false }> {
  if (opts.type === "appeal" && !opts.appealOf) return { ok: false };
  if (opts.type === "appeal") {
    // Audit L11: an appeal must point at the requester's OWN earlier request.
    if (!/^[0-9a-f-]{36}$/i.test(opts.appealOf!)) return { ok: false };
    const own = await db().query(`SELECT 1 FROM privacy_requests WHERE id = $1 AND user_id = $2`, [opts.appealOf, opts.userId]);
    if (own.rowCount === 0) return { ok: false };
  }
  // Free text is capped (audit M11: these fields had no length limit).
  opts = { ...opts, details: opts.details?.slice(0, 4000), responseContact: opts.responseContact?.slice(0, 300) };
  // At most a handful of open requests per identity.
  const open = await db().query(
    `SELECT count(*)::int AS n FROM privacy_requests WHERE user_id = $1 AND status IN ('received','in_progress')`,
    [opts.userId],
  );
  if (open.rows[0].n >= 10) return { ok: false };
  const { rows } = await db().query(
    `INSERT INTO privacy_requests (user_id, request_type, details, response_contact, appeal_of, due_at)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [
      opts.userId,
      opts.type,
      opts.details || null,
      opts.responseContact || null,
      opts.type === "appeal" ? opts.appealOf : null,
      dueAt(Date.now(), opts.type),
    ],
  );
  return { ok: true, id: rows[0].id as string };
}

/** The requester's own requests (cookie identity) — lets them see status and
    appeal a denial without any email round-trip. */
export async function myRequests(userId: string) {
  const { rows } = await db().query(
    `SELECT id, request_type, status, received_at::date::text AS received, due_at::date::text AS due,
            resolved_at::date::text AS resolved, resolution_note, appeal_of
       FROM privacy_requests WHERE user_id = $1 ORDER BY received_at DESC`,
    [userId],
  );
  return rows as {
    id: string; request_type: string; status: string; received: string; due: string;
    resolved: string | null; resolution_note: string | null; appeal_of: string | null;
  }[];
}

/* ── admin ── */
export async function adminPrivacyQueue() {
  const { rows } = await db().query(
    `SELECT pr.id, pr.request_type, pr.details, pr.response_contact, pr.status, pr.appeal_of,
            pr.received_at::date::text AS received, pr.due_at::date::text AS due,
            (pr.due_at < now() AND pr.status IN ('received','in_progress')) AS overdue,
            pr.resolution_note, u.id AS subject_user_id, u.deleted_at IS NOT NULL AS already_deleted,
            COALESCE(u.display_name, 'Resident') AS display_name
       FROM privacy_requests pr JOIN users u ON u.id = pr.user_id
      ORDER BY (pr.status IN ('received','in_progress')) DESC, pr.due_at`,
  );
  return rows as {
    id: string; request_type: string; details: string | null; response_contact: string | null;
    status: string; appeal_of: string | null; received: string; due: string; overdue: boolean;
    resolution_note: string | null; subject_user_id: string; already_deleted: boolean; display_name: string;
  }[];
}

/** Found live 2026-08-29: the admin UI has two independent forms on the
    same request card -- this generic in_progress/completed/denied form,
    and a separate "Execute deletion" button that calls executeDeletion()
    below. Nothing previously stopped an admin from clicking plain
    "Complete" on a deletion request without ever clicking "Execute
    deletion" -- marking the statutory clock satisfied while the actual
    §10 pseudonymization never ran. Denying doesn't have this problem (a
    denial legitimately doesn't require deletion to have happened), only
    completing one without having executed it does. */
export async function adminResolveRequest(
  id: string,
  status: "in_progress" | "completed" | "denied",
  note?: string,
): Promise<{ ok: true } | { ok: false; reason: "deletion_not_executed" }> {
  if (status === "completed") {
    const { rows } = await db().query(
      `SELECT pr.request_type, u.deleted_at
         FROM privacy_requests pr JOIN users u ON u.id = pr.user_id
        WHERE pr.id = $1`,
      [id],
    );
    if (rows[0]?.request_type === "deletion" && !rows[0].deleted_at) {
      return { ok: false, reason: "deletion_not_executed" };
    }
  }
  await db().query(
    `UPDATE privacy_requests
        SET status = $2,
            resolution_note = COALESCE($3, resolution_note),
            resolved_at = CASE WHEN $2 IN ('completed','denied') THEN now() ELSE resolved_at END
      WHERE id = $1`,
    [id, status, note || null],
  );
  return { ok: true };
}

/* What a deletion does with every table that holds a user id (audit M7: the
   old routine left residence districts, payment links, a working API key and
   the voter's own free text behind). privacy.test.ts reads docs/SCHEMA.sql
   and fails if a table with a user-id column is missing from this map, so a
   new table cannot be added without deciding what deletion does to it.

     delete  = the user's rows are removed
     scrub   = rows stay, the identifying fields are cleared
     public  = public, attributed civic acts (10.2); they persist as 'Resident'
     sever   = the user link is set to NULL */
export const USER_DATA_TABLES: Record<string, "delete" | "scrub" | "public" | "sever"> = {
  users: "scrub",
  user_sessions: "delete",
  voter_priorities: "delete",
  argument_agreement_votes: "delete",
  call_the_question_votes: "delete",
  thread_reports: "delete",
  push_tokens: "delete",
  notifications: "delete",
  jurisdiction_demand_signals: "delete",
  verification_records: "delete",
  api_keys: "delete",
  priority_wishes: "delete",
  pending_seat_views: "delete",
  action_context_log: "delete",
  alignment_scores: "delete",
  argument_ratings: "delete",
  anomaly_flags: "scrub",
  privacy_requests: "scrub",
  payment_verifications: "scrub",
  user_key_events: "scrub",
  signed_actions: "scrub",
  referendum_ballot_tokens: "sever",
  integrity_flags: "sever",
  arguments: "public",
  seconds: "public",
  amendment_seconds: "public",
  issue_proposals: "public",
  proposal_amendments: "public",
  accountability_campaigns: "public",
  accountability_campaign_supports: "public",
  campaign_communications: "public",
  ai_debate_runs: "public",
};

/** ARCHITECTURE.md §10 deletion: pseudonymize the person, remove private
    signals, sever ballot-token identity. Public civic acts (§10.2 — arguments,
    seconds, proposals, campaign supports) persist, now attributed to
    'Resident'. Never a physical purge of the public record.

    Audit M8: the user to erase is read from the request row itself. It used
    to come from a hidden form field, so an admin (or a stolen admin session)
    could erase ANY user by posting that user's id with any request id. */
export async function executeDeletion(
  requestId: string,
  actor: string,
): Promise<{ ok: true } | { ok: false; reason: "not_found" | "not_a_deletion_request" | "not_open" }> {
  if (!/^[0-9a-f-]{36}$/i.test(requestId)) return { ok: false, reason: "not_found" };
  const client = await db().connect();
  let stripeCustomerId: string | null = null;
  try {
    await client.query("BEGIN");
    const req = await client.query(
      `SELECT user_id, request_type, status FROM privacy_requests WHERE id = $1 FOR UPDATE`,
      [requestId],
    );
    if (req.rowCount === 0) {
      await client.query("ROLLBACK");
      return { ok: false, reason: "not_found" };
    }
    if (req.rows[0].request_type !== "deletion") {
      await client.query("ROLLBACK");
      return { ok: false, reason: "not_a_deletion_request" };
    }
    if (!["received", "in_progress"].includes(req.rows[0].status)) {
      await client.query("ROLLBACK");
      return { ok: false, reason: "not_open" };
    }
    const userId = req.rows[0].user_id as string;
    const cust = await client.query(`SELECT stripe_customer_id FROM users WHERE id = $1`, [userId]);
    stripeCustomerId = (cust.rows[0]?.stripe_customer_id as string | null) ?? null;
    await client.query(
      `UPDATE users
          SET auth_id = 'deleted:' || id,
              display_name = NULL,
              email_hash = NULL,
              notification_email = NULL,
              notification_email_verified_at = NULL,
              -- Audit M7: where the person lives, and their billing link.
              residence_jurisdiction_id = NULL,
              congressional_district = NULL, state_senate_district = NULL, state_house_district = NULL,
              county_council_district = NULL, board_of_education_district = NULL, appellate_circuit = NULL,
              verification_tier = 'unverified',
              stripe_customer_id = NULL, subscription_tier = NULL, subscription_status = NULL,
              subscription_current_period_end = NULL,
              deleted_at = now()
        WHERE id = $1 AND deleted_at IS NULL`,
      [userId],
    );
    // ── added by the 2026-11-28 audit (M7) ──
    await client.query(`DELETE FROM user_sessions WHERE user_id = $1`, [userId]);       // every device is signed out
    await client.query(`DELETE FROM api_keys WHERE user_id = $1`, [userId]);            // the key kept working
    await client.query(`DELETE FROM priority_wishes WHERE submitter_id = $1 AND linked_axis_id IS NULL`, [userId]); // the voter's own words
    await client.query(`UPDATE priority_wishes SET statement = '[removed at the author''s request]' WHERE submitter_id = $1`, [userId]);
    await client.query(`DELETE FROM pending_seat_views WHERE user_id = $1`, [userId]);
    await client.query(`DELETE FROM action_context_log WHERE user_id = $1`, [userId]);  // hashed network per action
    await client.query(`DELETE FROM alignment_scores WHERE user_id = $1`, [userId]);
    await client.query(`DELETE FROM argument_ratings WHERE user_id = $1`, [userId]);
    await client.query(`UPDATE anomaly_flags SET context_hash = NULL, detail = NULL WHERE user_id = $1`, [userId]);
    await client.query(`UPDATE user_key_events SET context_hash = NULL WHERE user_id = $1`, [userId]);
    // The payment row stays as a financial record, without the link to the
    // card (fingerprint hash) or to the Stripe charge that names the payer.
    await client.query(
      `UPDATE payment_verifications
          SET gateway_transaction_id = NULL, method_fingerprint_hash = NULL, check_reference_code = NULL
        WHERE user_id = $1`,
      [userId],
    );
    // Signed public acts stay in the chain (they are the public record and
    // the chain cannot lose rows), but the network digest stored beside each
    // is personal data and is not part of what the chain hashes. The
    // append-only trigger allows this one scoped edit.
    await client.query(`SET LOCAL voteright.allow_history_edit = 'on'`);
    await client.query(`UPDATE signed_actions SET context_hash = NULL WHERE user_id = $1 AND context_hash IS NOT NULL`, [userId]);
    await client.query(`SET LOCAL voteright.allow_history_edit = 'off'`);
    await client.query(`UPDATE integrity_flags SET raised_by_user_id = NULL WHERE raised_by_user_id = $1`, [userId]);
    // Earlier requests keep their dates and outcome (the statutory record)
    // but not the free text or contact details the person typed.
    await client.query(`UPDATE privacy_requests SET details = NULL, response_contact = NULL WHERE user_id = $1`, [userId]);
    await client.query(`DELETE FROM voter_priorities WHERE user_id = $1`, [userId]);
    // Private signals (§10.2): remove the per-user rows; the denormalized
    // per-argument tallies persist without identity.
    await client.query(`DELETE FROM argument_agreement_votes WHERE user_id = $1`, [userId]);
    // thread_reports (2026-08-24, migration 093, replacing call_the_question_votes
    // here) -- same private-signal treatment: the report itself is a private
    // act between the reporter and a moderator, not a public civic act.
    await client.query(`DELETE FROM thread_reports WHERE user_id = $1`, [userId]);
    // call_the_question_votes (2026-08-24, migration 094, re-added alongside
    // 093's report path rather than instead of it) -- same private-signal
    // treatment as thread_reports above; missed here when 094 recreated the
    // table after 093 removed the identical DELETE for it.
    await client.query(`DELETE FROM call_the_question_votes WHERE user_id = $1`, [userId]);
    // Notifications (2026-08-24, migration 094): push_tokens and the
    // notifications inbox are both per-user private signals the same as
    // everything above -- a device token that still receives pushes, or a
    // notification history still tied to this identity, would survive a
    // deletion request otherwise. notification_email is cleared on the
    // users row itself, above.
    await client.query(`DELETE FROM push_tokens WHERE user_id = $1`, [userId]);
    await client.query(`DELETE FROM notifications WHERE user_id = $1`, [userId]);
    // jurisdiction_demand_signals (2026-09-08, migration 103) -- same
    // private-signal treatment: a FIPS pair tied to this user_id is a
    // geographic-participation record even though it's never a raw
    // address (jurisdictionDemand.ts's own header explains why the FIPS
    // pair itself isn't personal data on its own terms), and it survives
    // being provisioned/cleared by an admin for however long a county
    // stays below the demand threshold. Found on regression review --
    // every other private-signal table added since this function was
    // written got a matching DELETE here; this one didn't.
    await client.query(`DELETE FROM jurisdiction_demand_signals WHERE user_id = $1`, [userId]);
    // Real gap found live 2026-08-31: ARCHITECTURE.md §10 (this function's
    // own documented design, not an inference) explicitly promises "the
    // row is pseudonymized (auth_id tombstoned, display_name and
    // email_hash cleared, VERIFICATION RECORDS PURGED) rather than
    // physically removed" -- but nothing here ever actually purged
    // verification_records. This is address_attestation's own real
    // residential address history (plus any other verification method's
    // records) tied to this identity -- exactly the kind of sensitive
    // personal data MODPA's deletion right exists to cover, and a direct,
    // documented gap between this codebase's own stated design and what
    // the code actually did.
    await client.query(`DELETE FROM verification_records WHERE user_id = $1`, [userId]);
    await client.query(`UPDATE referendum_ballot_tokens SET user_id = NULL WHERE user_id = $1`, [userId]);
    await client.query(
      `UPDATE privacy_requests SET status = 'completed', resolved_at = now(),
              resolution_note = 'Deletion executed by ' || $2 || ': account pseudonymized (§10), residence, verification, payment links, API keys and private signals removed, ballot-token identity severed. Public civic acts persist as ''Resident''.'
        WHERE id = $1`,
      [requestId, actor],
    );
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
  // After COMMIT, best-effort: stop billing a person we no longer know.
  if (stripeCustomerId) {
    try {
      const { cancelSubscriptionsForCustomer } = await import("./subscriptions");
      await cancelSubscriptionsForCustomer(stripeCustomerId);
    } catch (e) {
      console.error(`deletion ${requestId}: could not cancel Stripe subscriptions for the deleted user: ${(e as Error).message}`);
    }
  }
  return { ok: true };
}

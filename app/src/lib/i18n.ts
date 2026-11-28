// Bilingual from day one (ARCHITECTURE.md §11). Pages read ?lang=; en is default.
export type Lang = "en" | "es";

export function langFrom(v: string | string[] | undefined): Lang {
  return v === "es" ? "es" : "en";
}

const DICT = {
  en: {
    county: "Nationwide",
    tagline: "Matched to what you actually want",
    ballot_h: "Every seat your address elects",
    ballot_note:
      "Unscored seats stay on the list — an incomplete ballot must never look complete.",
    tracked: "Match available",
    later: "Pending",
    judicial: "Different treatment",
    jud_note:
      "Judges can’t campaign on issues, so this seat gets background and bar evaluations — never a match score.",
    // {year} comes from currentCycleYear() -- never a year typed in here (audit M13).
    on_ballot: "On your ballot in {year}",
    on_ballot_past: "Election held in {year}",
    off_cycle: "Not this cycle",
    next_election_note: "Next election: %s",
    set_prios: "Set my priorities",
    prio_h: "What matters to you?",
    prio_p:
      "Pick at least 3 issues. Choose your side of each question and set how much it matters.",
    // Real bug found live testing (2026-08-23): "your account" implies a
    // registered/named account, which this project deliberately never has
    // (anonymous cookie identity only, per §10) -- deletion actually
    // happens via the in-app privacy request form (MODPA), not an
    // "account" being deleted.
    prio_priv:
      "Private to you — used only to compute your matches. Deleted if you request deletion.",
    weight: ["", "Barely matters", "Matters a little", "Matters", "Matters a lot", "Non-negotiable"],
    see_matches: "See my matches",
    need_more: "Pick at least 3 issues to continue",
    // Priorities-view level grouping (2026-09-30, owner request): a flat
    // list mixing a county question next to a federal one with no visual
    // distinction gets disorienting once more than a handful of axes
    // exist. Same level set/ordering raceOrder.ts's own LEVEL_RANK
    // already established for the Ballot page -- reusing a mental model
    // residents already encounter there, not inventing a new one.
    prio_level_federal: "Federal",
    prio_level_state: "State",
    prio_level_county: "County",
    prio_level_municipal: "Municipal",
    prio_level_school_board: "School board",
    prio_level_judicial: "Judicial",
    priority_wish_h: "Don't see your priority?",
    priority_wish_sub:
      "Suggest a new priority issue for VoteRight staff to review — approved suggestions become real, balanced priority questions for everyone.",
    priority_wish_ph: "e.g. Flood mitigation funding for the Rock Creek corridor",
    priority_wish_submit: "Send suggestion",
    priority_wish_sent: "Sent — you'll be notified once it's reviewed.",
    priority_wish_error: "Could not send your suggestion. Try again.",
    matches_h: "Your matches",
    matches_p: "How each candidate on your ballot aligns with the priorities you set — shown as bands, not raw scores.",
    based_on: "Based on",
    of_your: "of your priorities",
    sample:
      "Prototype sample — fictional candidates, illustrative sources. Real data lands with the data-operations phase.",
    incumbent: "Incumbent",
    nonpartisan: "Nonpartisan",
    // Renamed from seats4 (2026-08-23, real bug found live testing): a
    // nationwide race can elect any number of seats, not just the original
    // county pilot's 4-seat At-Large council contest -- was hardcoded
    // regardless of the actual race's seats_elected value.
    seats_multi: "This contest elects {n} seats — you can vote for up to {n}.",
    // Real bug found live testing (2026-08-23): hardcoded to describe one
    // specific county pilot race (County Executive, term-limited) but shown
    // for EVERY single-seat race nationwide regardless of why it's
    // single-seat or who (if anyone) currently holds it -- replaced with
    // wording that doesn't assert a specific, unverified reason.
    open_seat: "Single-seat contest.",
    ov: {
      strong: "Strong match",
      good: "Good match",
      mixed: "Mixed",
      weak: "Differs from your priorities",
      insufficient: "Not enough information",
    },
    band: {
      "2": "Aligns strongly",
      "1": "Leans aligned",
      "0": "Mixed",
      "-1": "Leans opposed",
      "-2": "Opposed",
      none: "No public position",
    },
    deal: "Conflicts with one of your top priorities",
    insuff_note:
      "We could confirm this candidate's position on fewer than half the priorities you picked — too few to score fairly. Shown last, not hidden — silence is information too.",
    silence_row:
      "No public position found. Not counted for or against — shown so silence stays visible.",
    you_said: "You said:",
    archived: "archived",
    conflict:
      "Their recorded votes and statements differ on this — the vote governs the score; both are shown.",
    money_h: "Outside money in this race",
    money_none: "No independent expenditures on file for this candidacy.",
    endorse_h: "Endorsements",
    endorse_none: "No endorsements on file.",
    supporting: "supporting",
    opposing: "opposing",
    method:
      "How scoring works: published methodology, human-confirmed evidence, bands not numbers.",
    compare_add: "Compare",
    compare_selected: "✓ Comparing",
    compare_pick_one_more: "Comparing {name} — pick one more to compare.",
    compare_clear: "Clear",
    compare_cta: "Compare {a} vs {b} →",
    compare_h: "Comparing",
    compare_back: "← Back to matches",
    compare_not_found: "Couldn't find one of these candidates in this race.",
    lang_other: "Español",
    nav_ballot: "Ballot",
    nav_prios: "Priorities",
    nav_matches: "Matches",
    promises_h: "Promise record",
    promises_none: "No prior term on record — promise tracking starts if elected.",
    pstatus: {
      pending: "Pledged",
      in_progress: "In progress",
      kept: "Kept",
      broken: "Broken",
      compromised: "Compromised",
      stalled: "Stalled",
    },
    hist_note:
      "Status history is append-only — every change shows its date and its source; corrections add a new entry rather than erasing the old one.",
    flags_h: "Published integrity findings",
    flags_none: "No published integrity findings.",
    flag_note:
      "A finding is published only after evidence review and a right-of-reply window — a database rule makes publishing an open dispute impossible.",
    upheld: "Upheld",
    nav_debates: "Debates",
    deb_h: "Issue debates",
    deb_p: "Raise an issue, gather seconds, debate it in the open — advisory, never an official ballot.",
    deb_new: "Raise an issue",
    deb_seconding: "Gathering seconds",
    deb_debating: "In debate",
    deb_closed_grp: "Closed / advanced",
    deb_seconds: "seconds",
    deb_args: "arguments",
    deb_closes: "closes",
    deb_second_btn: "Second this proposal",
    deb_seconded: "✓ You seconded this",
    deb_own_proposal: "You proposed this — authors can't second their own proposal.",
    deb_second_pub: "Public — your name appears as a co-sponsor, like signing a petition.",
    deb_await_ref: "Debate closed — this proposal advances to an advisory referendum (Phase 4).",
    deb_thread_closed: "Debate closed.",
    side_for: "For",
    side_against: "Against",
    side_neutral: "Info",
    pending_mod: "Pending moderation — visible only to you until reviewed.",
    transcript_soon: "Transcript coming soon.",
    agree: "Agree",
    disagree: "Disagree",
    pass_b: "Pass",
    agr_priv: "Agreement votes are private and deleted after the debate closes.",
    ctq_h: "Close debate early?",
    ctq_note:
      "Any active participant — one approved argument, or 3+ agreement votes here — can vote to end debate and move on. Needs 66.7% (Robert's Rules).",
    ctq_btn: "Call the question",
    ctq_voted: "✓ Recorded — private, deleted when the thread closes.",
    ctq_inelig: "Participate first (post an argument or cast 3 agreement votes) to call the question.",
    ctq_floors_note: "Calling the question opens once {minActive}+ participants have joined and {minHours}+ hours have passed — currently {active} participant(s), {hours}h in.",
    of_active: "of active participants",
    report_h: "Report this thread",
    report_note: "Flags this debate for a moderator to review — e.g. it's become spam or abusive. Doesn't remove anything on its own; every debate otherwise runs its full window.",
    report_ph: "What's wrong with this thread?",
    report_btn: "Report",
    report_done: "✓ Reported — a moderator will review it.",
    // Found live 2026-08-29: second/ctq/agree/report's form-POST paths all
    // discarded their action's own rejection reason (thread closed in the
    // gap between page load and submit, an argument's moderation status
    // changing underneath the reader, etc.), redirecting back with zero
    // indication anything had gone wrong. self was already signaled by
    // /second's redirect but never rendered anywhere until now.
    deb_action_error_self: "You can't second your own proposal.",
    deb_action_error_thread_closed: "This debate closed before your action went through.",
    deb_action_error_not_approved: "That argument is no longer available (pending or removed by moderation).",
    deb_action_error_not_found: "That argument no longer exists.",
    deb_action_error_invalid: "Please enter a reason before submitting your report.",
    deb_action_error_generic: "That action couldn't be completed — the situation may have changed. Please refresh and try again.",
    deb_user_link: "Link from the author",
    deb_pending_review: "Waiting for review. Only you can see this proposal until it is approved.",
    deb_error_jurisdiction: "Only residents of this proposal's own jurisdiction can take part in it.",
    deb_error_rate: "You've reached today's limit for this action. Please try again tomorrow.",
    deb_error_invalid: "Please give the proposal a title of at least 8 characters and a description of at least 20.",
    notif_bell_label: "Notifications",
    notif_h: "Notifications",
    notif_empty: "No notifications yet.",
    notif_mark_all: "Mark all as read",
    notif_mark_read: "Mark as read",
    notif_thread_closed: "Debate closed: {title}",
    notif_ctq_eligible: "Calling the question is now available: {title}",
    notif_priority_wish_approved: "Your priority suggestion was approved",
    notif_priority_wish_rejected: "Your priority suggestion wasn't approved",
    notif_jurisdiction_provisioned: "Your area is now covered",
    notif_email_h: "Email notifications",
    notif_email_note: "Optional — get an email when a debate you're part of closes or can be called to a close. Never used for anything else.",
    notif_email_ph: "you@example.com",
    notif_email_save: "Save",
    notif_email_pending: "Check {email} for a confirmation link.",
    notif_email_verified: "✓ Verified — sending to {email}",
    notif_email_remove: "Remove",
    notif_email_just_verified: "✓ Confirmed! You'll get notifications at this address from now on.",
    notif_email_verify_failed: "That confirmation link is invalid or has expired. Enter your email again below to get a new one.",
    comp_h: "Add your argument",
    comp_side: "Side",
    comp_body_ph: "Make your case — opinions welcome; facts get asked for a source.",
    comp_cite_ph: "Source URL (optional)",
    comp_post: "Post argument",
    comp_pub: "Public — your name appears on this argument. It goes live after a moderation check.",
    comp_format: "Format",
    comp_format_text: "Text",
    comp_format_audio: "Audio",
    comp_format_video: "Video",
    comp_media_hint: "Up to 3 minutes. Converted for playback everywhere before it posts.",
    comp_media_choose: "Record or choose a file",
    comp_uploading: "Uploading & converting…",
    err_too_long: "That recording is longer than 3 minutes — trim it and try again.",
    err_too_large: "That file is too large to upload.",
    err_media_invalid: "That file couldn't be read — try a different one.",
    err_processing_failed: "Something went wrong converting that file — try again.",
    err_rate_limited: "You've hit today's limit for audio/video posts — try again tomorrow.",
    claim_q: "This reads like a factual claim — want to attach a source?",
    claim_add: "Add source",
    claim_op: "It’s my opinion",
    claim_dismiss: "Post as-is",
    new_title_ph: "Proposal title (a clear question or ask)",
    new_body_ph: "What exactly should local government do, and why?",
    new_topic: "Topic",
    new_submit: "Submit proposal",
    new_pub: "Public — your name appears as the proposer.",
    verify_h: "Verify your address",
    verify_p:
      "Seconding, debating, and voting are one-per-verified-person. Your address is self-attested and format-checked only — never matched against any voter file, never shown to anyone.",
    verify_ph: "123 Main St, Rockville, MD",
    verify_btn: "Verify address",
    verify_bad: "That doesn't look like a street address — include a street number, street, city, and state.",
    // Split from verify_bad (2026-09-08, found live testing a real address
    // the Census geocoder couldn't confirm) -- bad_format and no_match used
    // to share verify_bad's wording, which is actively wrong for no_match:
    // it tells someone whose address is genuinely well-formed that it
    // "doesn't look like a street address." Now nationwide (nudged past the
    // original DMV pilot's mostly-well-mapped areas), a real address the
    // Census geocoder just can't confirm is a normal outcome, not a typo.
    verify_no_match: "We couldn't verify that specific address against Census records — double-check it for typos, or try a slightly different form (e.g. spelling out the street type).",
    verify_outside:
      "We couldn't match that address to a U.S. state or territory. Double-check the street number, city, and state, then try again.",
    verify_unavailable: "Address verification is temporarily unavailable — please try again in a few minutes.",
    verify_address_limit: "This address has already been used to verify the maximum number of people this year. If that is a mistake, contact us through the privacy page.",
    verify_rate_limited: "Too many attempts from this network. Please wait an hour and try again.",
    verify_network_error: "Something went wrong — try again.",
    continue_btn: "Continue",
    ballot_no_residence: "Verify your address to see your ballot.",
    realdata_note:
      "Early real-data phase: positions are being ingested from sourced records. A candidate is scored only once enough sourced positions exist — silence is shown as silence, never guessed.",
    votes_h: "Voting record",
    votes_none: "No recorded votes for this person in the tracked jurisdiction.",
    votes_yea: "Yea",
    votes_nay: "Nay",
    votes_src: "Official record",
    votes_through: "Votes current through",
    votes_note:
      "Recorded roll-call votes from the county's official legislation dataset. Facts only — a vote becomes part of alignment scoring only after human review of what it means.",
    sponsorships_h: "Council record",
    sponsorships_none: "No recorded agenda-item sponsorships for this person.",
    sponsorships_lead: "Lead sponsor",
    sponsorships_co: "Co-sponsor",
    sponsorships_mover: "Moved by",
    sponsorships_seconder: "Seconded by",
    sponsorships_video: "Video",
    sponsorships_staff_report: "Staff report",
    sponsorships_captions: "Session captions",
    sponsorships_captions_note: "Caption links are auto-generated and may contain errors.",
    sponsorships_through: "Council record current through",
    sponsorships_note:
      "Who introduced or co-sponsored each item, from the county's official Granicus agenda index — with a link to the exact video moment and the staff report. Not a scored position: sponsoring a bill isn't the same as taking a stance on it.",
    ballot_districts_note:
      "U.S. House, state legislature, local council/board, and (in Maryland) Supreme Court circuit seats are narrowed to your own district automatically wherever a public boundary source exists. Which one is yours depends on your exact address, so any seat this project can't yet narrow shows every district until that lookup arrives.",
    ballot_state_only_note:
      "We have your federal and state-level offices — county and city-level detail isn't covered for your address yet, so this ballot is real but not the complete local picture.",
    verify_need: "Verify your address to participate in debates.",
    // Real bug found live 2026-08-23: debate-participation screens reused
    // verify_need's "Verify your address..." wording for BOTH the fully
    // unverified case AND the address-verified-but-not-payment-verified
    // case (the href already correctly split between /verify and
    // /verify/payment, migration 085, but the label text never did) --
    // telling an already address-verified resident to "verify your
    // address" reads as if their verification failed or didn't save.
    pay_need: "Address verified — pay to complete verification and participate in debates.",
    verify_done: "✓ Address verified — you can now vote on referenda and mandates.",
    // {n} interpolated from the real DEMAND_THRESHOLD constant at the call
    // site (found hardcoded as "12" on regression review, 2026-09-08) --
    // would otherwise silently go stale the moment that pilot-scale number
    // is ever retuned.
    verify_county_not_seeded:
      "✓ Address verified — you can vote on statewide referenda and mandates now. Your county doesn't yet have its own local ballot detail, though: once {n} residents from your area have verified, VoteRight starts adding it, and you'll be notified if that happens for yours.",
    verify_pay_next: "Debate participation (proposing, seconding, arguing, calling the question) needs one more step — a payment, which is the identity verification for that part of the platform.",
    verify_pay_link: "Verify with a payment →",
    verify_current: "Currently verified as",
    verify_since: "verified",
    verify_change_btn: "Change address",
    verify_change_warn:
      "Verifying a new address moves your ballot and participation eligibility to the new location immediately.",
    verify_confirm_btn: "Confirm new address",
    pay_h: "Verify with a payment",
    pay_p:
      "Debate participation (proposing, seconding, arguing, calling the question) requires this step. A successful card, bank transfer, or check payment is the verification — no ID document, no third-party identity check.",
    pay_fee_label: "Fee",
    pay_start_btn: "Pay to verify",
    pay_processing: "Processing…",
    pay_error: "Something went wrong — try again.",
    pay_not_configured: "Payment verification isn't set up yet — check back soon.",
    pay_check_h: "Prefer to pay by check?",
    pay_check_btn: "Get mailing instructions",
    pay_check_code_h: "Your reference code",
    // Real bug found live testing (2026-08-23): "your account" -- same fix
    // as prio_priv above, no account exists to match this to.
    pay_check_code_note: "Write this code on your check so it can be matched to you once received.",
    pay_success: "✓ Payment received — you're verified and can now participate in debates.",
    // Real bug found live testing 2026-09-03: Stripe's confirmPayment()
    // redirects the browser back to this page (?submitted=1) the instant
    // the CHARGE succeeds -- our own payment_verified promotion happens off
    // a separate, asynchronous Stripe webhook that can take a few seconds
    // longer to arrive. Landing back here before it does used to just
    // re-render the untouched "Pay to verify" form, as if nothing had
    // happened, with zero indication a charge had already gone through.
    // pay_confirming covers that gap while PaymentConfirming polls; if the
    // webhook is unusually slow, pay_confirming_slow replaces it rather
    // than polling forever silently.
    pay_confirming: "Confirming your payment — this takes a few seconds…",
    pay_confirming_slow: "Still confirming — your card was already charged, so this will resolve on its own. Refresh in a moment, or check back shortly.",
    // Donation tiles (migration 098, admin-configured Stripe Payment Links
    // -- see that migration's own comment for why this isn't a second
    // in-app checkout). Shown only once payment_verified, so this never
    // competes with or gets confused for the required $5 verification fee
    // above.
    donate_h: "Support VoteRight further",
    donate_p: "Verification is $5 either way — this is optional, and separate from it. Handled entirely by Stripe; VoteRight never sees your card details.",
    donate_more_btn: "Donate",
    donate_more_placeholder: "Custom amount",
    donate_thanks: "✓ Thank you for your donation!",
    donate_error: "Couldn't start checkout — try again.",
    backup_nudge_h: "Back up your key now",
    backup_nudge_p: "This payment, and everything tied to your identity here — priorities, debate history — only exists on this device unless you back up your signing key. Takes a minute.",
    backup_nudge_btn: "Back up now",
    backup_nudge_dismiss: "Not now",
    sub_h: "Support VoteRight",
    sub_p:
      "Optional. VoteRight's ballot, candidate records, priorities, matches, and debates are free for everyone regardless of this — a subscription funds the platform, it never changes what you can see, vote on, or argue.",
    sub_current: "You're subscribed at",
    sub_manage_btn: "Manage subscription",
    sub_subscribe_btn: "Subscribe",
    sub_not_configured: "Subscriptions aren't set up yet — check back soon.",
    sub_export_h: "Your data",
    sub_export_btn: "Download my priorities (CSV)",
    sub_matchreport_btn: "Download my full match report (CSV)",
    sub_matchreport_note: "Every race on your ballot, every candidate's match band — the same results already free and unlimited on Matches, just as one download.",
    sub_apikey_h: "API access",
    sub_apikey_p: "Bulk, machine-readable access to the same sourced candidate and ballot data already public on the site.",
    sub_apikey_btn: "Generate API key",
    sub_apikey_regenerate_note: "Generating a new key immediately revokes any existing one.",
    sub_apikey_shown_h: "Your API key",
    sub_apikey_shown_note: "Shown once — copy it now. It cannot be displayed again after this page reloads.",
    nav_mandates: "Mandates",
    man_h: "Referenda & mandates",
    man_advisory:
      "Advisory and unofficial. These polls have no legal effect and are never an official ballot.",
    ref_open_h: "Open now — cast your ballot",
    ref_sched_h: "Scheduled",
    ref_await_h: "Closed — awaiting certification",
    man_pub_h: "Published mandates",
    man_rec_h: "Recorded, below turnout threshold",
    man_below_note:
      "Recorded but not published — turnout stayed under the publish threshold, so this result never appears on any scorecard.",
    ref_turnout: "ballots cast",
    ref_results_after: "Results appear only after voting closes.",
    ref_opens: "Opens",
    ref_closes: "Closes",
    ref_get_ballot: "Get my ballot",
    ref_cast: "Cast ballot",
    ref_secret:
      "Your ballot is secret: your choice is stored against a one-time token, never your name. After the result is certified, the token's link to you is permanently deleted.",
    ref_voted: "✓ Ballot cast. Your choice was recorded without your name attached.",
    ref_one: "One ballot per verified resident.",
    ref_not_eligible: "Your verified address is outside this referendum's jurisdiction.",
    ref_too_recent: "Your address was verified after this referendum opened — eligibility follows where you lived when voting started, not a same-day address change.",
    ref_view: "See the referendum",
    ref_results_h: "Result",
    choice_yes: "Yes",
    choice_no: "No",
    man_turnout: "turnout",
    man_margin: "margin",
    man_of_reg: "of registered voters",
    man_commit_h: "Where the candidates stand",
    stance_commit: "Committed",
    stance_decline: "Declined",
    stance_none: "No response",
    stance_none_note:
      "“No response” means the campaign has not answered. We asked — and we record silence as silence, never as a stance.",
    man_loop_note:
      "If a candidate who committed wins, the commitment becomes a tracked promise on their record.",
    cand_man_h: "Mandate answers",
    cand_man_none: "No published mandates apply to this candidate's races yet.",
    became_promise: "Now a tracked promise",
    deb_ref_live: "The debate closed and this proposal went to an advisory referendum.",
    priv_h: "Privacy notice",
    priv_link: "Privacy & your data",
    priv_request_btn: "Make a privacy request",
    priv_request_h: "Privacy request",
    priv_request_p:
      "Access, correct, delete, or export your data. No email or account needed — the request is tied to the same anonymous cookie identity your data is.",
    priv_request_ok: "Request received. Track it below — response due within 45 days (appeals: 60).",
    // Real gap found live 2026-08-31: createRequest()'s own {ok:false}
    // result (currently only reachable if an appeal submission is missing
    // which request it's appealing) used to be discarded outright here --
    // every submission redirected to the SAME "Request received" success
    // banner regardless of outcome. A statutory-rights request silently
    // not being recorded, while telling the person it was, is a real gap
    // even though the normal UI's own appeal button always supplies
    // appeal_of correctly (this is a defense-in-depth fix, not a
    // commonly-reachable-through-normal-use one -- see the route's own
    // comment for the full reasoning).
    priv_request_error: "That request couldn't be submitted — please try again.",
    priv_t_access: "Access — what do you hold about me?",
    priv_t_correction: "Correction — fix inaccurate data",
    priv_t_deletion: "Deletion — delete my data",
    priv_t_portability: "Portability — export a copy",
    priv_t_appeal: "Appeal of a denied request",
    priv_details_ph: "Anything we should know about this request (optional)",
    priv_contact_ph: "Optional contact for the reply (email) — otherwise check this page",
    priv_submit: "Submit request",
    priv_form_note:
      "The contact field is optional, used only to send this reply, and never for anything else. Without it, the outcome appears on this page.",
    priv_mine_h: "Your requests",
    priv_due: "response due",
    priv_appeal_btn: "Appeal this denial (decided within 60 days)",
    key_h: "Your signing key",
    key_p:
      "Arguments, proposals, and other public posts you make are cryptographically signed by a key held only on this device — proof it was really you, even you can't later deny it. Losing this device loses that proof unless you back it up.",
    key_fingerprint_label: "Key ID",
    key_export_btn: "Back up your key",
    key_export_p: "Choose a passphrase. The backup file is useless without it — anyone who has both can act as you, so keep the passphrase separately from the file.",
    key_passphrase_ph: "Passphrase",
    key_export_go: "Download encrypted backup",
    key_export_ok: "Backup downloaded.",
    key_import_btn: "Restore from a backup",
    key_import_file_label: "Backup file",
    key_import_go: "Restore",
    key_import_ok: "Key restored.",
    key_import_recovered_ok: "✓ Welcome back — this session is now yours again, with your priorities, history, and subscription restored.",
    key_import_wrong: "Wrong passphrase, or the file is corrupted.",
    key_revoke_btn: "Revoke this key",
    key_revoke_confirm: "This can't be undone — anything signed with the old key stays valid, but only a new key can sign from now on. Continue?",
    key_revoke_ok: "Key revoked. A new one has been created.",
    key_anomaly_banner: "Your signing key was just used from a device or browser we haven't seen before — was this you?",
    key_anomaly_yes: "Yes, that was me",
    key_anomaly_no: "Not me — revoke this key",
    visit_h: "Browse another jurisdiction",
    visit_sub:
      "Read-only visitor view. Your own ballot, votes, and eligibility always follow your verified address — browsing never changes them.",
    visit_note:
      "Visitor view: %s. This is not your ballot — you can look, but voting, seconding, and referenda stay tied to your verified address.",
    visit_return: "Return to my ballot",
    visit_go: "Browse",
    ballot_stack: "Your address elects seats in",
    ballot_addr_note:
      "City addresses (e.g., Rockville) add that city's seats. Verify your address to see your full stack.",
    no_race_this_cycle: "No election for this seat in {year}",
    acct_h: "Accountability pathways",
    acct_sub:
      "What voters can actually do, seat by seat — real mechanisms with real citations, never a button that pretends to a power that doesn't exist.",
    acct_none_note:
      "No removal mechanism exists for this office before the next election. That is the honest answer — the levers below are what's real.",
    // Real gap found live 2026-08-31: acct_none_note used to render whenever
    // this office simply had ZERO curated accountability_pathways rows at
    // all -- which, checked directly against production, was true for
    // 9,574 of 9,793 currently-serving politicians (97.8%) nationwide,
    // versus a single real, affirmatively-researched "no mechanism exists"
    // row in the entire database. "No removal mechanism exists... that is
    // the honest answer" is a strong, confident factual claim; "we haven't
    // researched this office's mechanisms yet" is a completely different,
    // much weaker one, and conflating them meant the app was making the
    // former claim, at nationwide scale, almost every time the real
    // situation was the latter -- exactly the failure mode this file's own
    // header comment says this feature exists to avoid ("the word 'recall'
    // never appears unless a specific office really has one" cuts both
    // ways: absence of curated data must never be read as an affirmative
    // absence of the mechanism itself).
    acct_no_data_yet: "We haven't researched this specific office's accountability mechanisms yet — this isn't a claim that none exist, only that we don't have it documented here yet.",
    acct_not_office: "This person holds no current office; jurisdiction-wide mechanisms are shown.",
    acct_binding: "Binding",
    acct_organizing: "Organizing",
    acct_sig_req: "Signature requirement",
    acct_campaigns_h: "Citizen campaigns",
    acct_campaigns_none: "No active campaigns yet.",
    acct_support: "Support this campaign",
    acct_supported: "✓ You support this campaign",
    acct_not_eligible: "Your verified address is outside this campaign's jurisdiction.",
    acct_support_pub: "Public — your support is attributed, like signing a public petition.",
    acct_not_signature: "In-app support is not a petition signature and has no legal effect.",
    acct_supporters: "supporters",
    acct_start_h: "Start a campaign",
    // Real gap found live testing 2026-09-03: outside the DC/Maryland/
    // Virginia jurisdictions accountability_pathways has been curated for
    // so far, officePathways and petitionPathway are BOTH empty, but the
    // campaign-creation forms below rendered anyway -- a <select> with zero
    // <option>s (web) / zero pathway chips to pick (mobile), a dead end the
    // resident could fill out but never submit. Same "absence of curated
    // data must never be read as an affirmative absence of the mechanism
    // itself" principle as acct_no_data_yet above, just at the scope of
    // "your whole area" instead of "this one office".
    acct_no_coverage:
      "We haven't researched accountability mechanisms for your area yet — this isn't a claim that none exist for your representatives, only that we don't have any documented here yet. Coverage right now is strongest in the DC, Maryland, and Virginia region.",
    acct_target_pol: "Hold an officeholder accountable",
    acct_target_reform: "Change the law or charter",
    acct_desc_ph: "What should happen, and why? Cite the record.",
    acct_cite_ph: "Source URL (optional)",
    acct_cite_required_ph: "Source URL (required, https://)",
    acct_pending_review: "Waiting for review. Only you can see this campaign until it is approved.",
    acct_review_note: "New campaigns are reviewed before they become public. A campaign that names an official needs a source link.",
    acct_create_error: "The campaign was not created. Check that the description is 20 to 1,500 characters and that the source is a working https:// link (required when you name an official).",
    acct_user_link: "Link supplied by the organizer",
    acct_reform_ph: "Reform title (e.g., Add a recall provision to the County Charter)",
    // Split from one shared acct_submit (2026-08-23, matching the same real
    // bug found live testing mobile's copy of this screen): both forms used
    // the identical button label with nothing tying either back to its own
    // card.
    acct_submit_politician: "Start politician campaign — public, attributed",
    acct_submit_reform: "Start reform campaign — public, attributed",
    // Duplicate-campaign suggestions (2026-08-23) -- suggest, never block,
    // same spirit as the debates composer's claim heuristic.
    acct_similar_h: "Already exists",
    acct_similar_support_cta: "Support this instead →",
    acct_ext_status: "Real petition status",
    acct_mech: "Mechanism",
    mech: {
      next_election_defeat: "Defeat at the next election",
      primary_challenge_support: "Support a primary challenger",
      supermajority_council_removal: "Council removal vote (disability finding only)",
      impeachment: "Impeachment",
      criminal_referral: "Criminal referral (removal upon conviction)",
      municipal_recall: "Municipal recall",
      charter_amendment_petition: "Voter-initiated charter amendment petition",
      no_removal_mechanism_exists: "No removal mechanism exists",
    },
    ext: {
      not_applicable: "not applicable",
      not_started: "not started",
      gathering_signatures: "gathering signatures",
      submitted_to_board_of_elections: "submitted to the Board of Elections",
      certified: "certified",
      on_ballot: "on the ballot",
      failed_certification: "failed certification",
    },
  },
  es: {
    county: "Nacional",
    tagline: "Compatibilidad con lo que tú realmente quieres",
    ballot_h: "Cada cargo que elige tu dirección",
    ballot_note:
      "Los cargos sin evaluar permanecen en la lista — una boleta incompleta nunca debe parecer completa.",
    tracked: "Coincidencia disponible",
    later: "Pendiente",
    judicial: "Tratamiento distinto",
    jud_note:
      "Los jueces no pueden hacer campaña sobre temas; este cargo recibe trayectoria y evaluaciones — nunca una puntuación.",
    on_ballot: "En tu boleta en {year}",
    on_ballot_past: "Elección celebrada en {year}",
    off_cycle: "No en este ciclo",
    next_election_note: "Próxima elección: %s",
    set_prios: "Definir mis prioridades",
    prio_h: "¿Qué te importa?",
    prio_p:
      "Elige al menos 3 temas. Escoge tu lado de cada pregunta y decide cuánto importa.",
    prio_priv:
      "Privado — solo se usa para calcular tus coincidencias. Se elimina si solicitas su eliminación.",
    weight: ["", "Casi no importa", "Importa poco", "Importa", "Importa mucho", "Innegociable"],
    see_matches: "Ver mis coincidencias",
    need_more: "Elige al menos 3 temas para continuar",
    prio_level_federal: "Federal",
    prio_level_state: "Estatal",
    prio_level_county: "Del condado",
    prio_level_municipal: "Municipal",
    prio_level_school_board: "Junta escolar",
    prio_level_judicial: "Judicial",
    priority_wish_h: "¿No ves tu prioridad?",
    priority_wish_sub:
      "Sugiere un nuevo tema de prioridad para que el equipo de VoteRight lo revise — las sugerencias aprobadas se convierten en preguntas de prioridad reales y equilibradas para todos.",
    priority_wish_ph: "p. ej. Fondos para mitigación de inundaciones en el corredor de Rock Creek",
    priority_wish_submit: "Enviar sugerencia",
    priority_wish_sent: "Enviada — te avisaremos cuando sea revisada.",
    priority_wish_error: "No se pudo enviar tu sugerencia. Inténtalo de nuevo.",
    matches_h: "Tus coincidencias",
    matches_p: "Cómo se alinea cada candidato de tu boleta con las prioridades que elegiste — mostrado en bandas, no en puntajes exactos.",
    based_on: "Basado en",
    of_your: "de tus prioridades",
    sample:
      "Prototipo de muestra — candidatos ficticios, fuentes ilustrativas. Los datos reales llegan con la fase de operaciones de datos.",
    incumbent: "En el cargo",
    nonpartisan: "No partidista",
    seats_multi: "Esta contienda elige {n} escaños — puedes votar hasta por {n}.",
    open_seat: "Contienda de un solo escaño.",
    ov: {
      strong: "Coincidencia fuerte",
      good: "Buena coincidencia",
      mixed: "Mixto",
      weak: "Difiere de tus prioridades",
      insufficient: "Información insuficiente",
    },
    band: {
      "2": "Coincide plenamente",
      "1": "Tiende a coincidir",
      "0": "Posición mixta",
      "-1": "Tiende a diferir",
      "-2": "Difiere claramente",
      none: "Sin posición pública",
    },
    deal: "Choca con una de tus prioridades principales",
    insuff_note:
      "Pudimos confirmar la posición de este candidato en menos de la mitad de las prioridades que elegiste — muy pocas para calificar con justicia. Se muestra al final, no se oculta — el silencio también es información.",
    silence_row:
      "No se encontró posición pública. No cuenta ni a favor ni en contra — se muestra para que el silencio sea visible.",
    you_said: "Dijiste:",
    archived: "archivado",
    conflict:
      "Sus votos registrados y sus declaraciones difieren aquí — el voto gobierna la puntuación; se muestran ambos.",
    money_h: "Dinero externo en esta contienda",
    money_none: "No hay gastos independientes registrados para esta candidatura.",
    endorse_h: "Respaldos",
    endorse_none: "No hay respaldos registrados.",
    supporting: "a favor",
    opposing: "en contra",
    method:
      "Cómo funciona la puntuación: metodología publicada, evidencia confirmada por humanos, bandas en lugar de números.",
    compare_add: "Comparar",
    compare_selected: "✓ Comparando",
    compare_pick_one_more: "Comparando a {name} — elige uno más para comparar.",
    compare_clear: "Borrar",
    compare_cta: "Comparar {a} vs {b} →",
    compare_h: "Comparación",
    compare_back: "← Volver a coincidencias",
    compare_not_found: "No se pudo encontrar uno de estos candidatos en esta contienda.",
    lang_other: "English",
    nav_ballot: "Boleta",
    nav_prios: "Prioridades",
    nav_matches: "Coincidencias",
    promises_h: "Historial de promesas",
    promises_none: "Sin mandato previo — el seguimiento de promesas comienza si resulta electo.",
    pstatus: {
      pending: "Prometida",
      in_progress: "En curso",
      kept: "Cumplida",
      broken: "Incumplida",
      compromised: "Con concesiones",
      stalled: "Estancada",
    },
    hist_note:
      "El historial es de solo escritura — cada cambio muestra su fecha y su fuente; las correcciones agregan una entrada nueva en lugar de borrar la anterior.",
    flags_h: "Hallazgos de integridad publicados",
    flags_none: "No hay hallazgos de integridad publicados.",
    flag_note:
      "Un hallazgo se publica solo tras revisión de evidencia y una ventana de derecho de réplica — una regla de la base de datos hace imposible publicar una disputa abierta.",
    upheld: "Confirmado",
    nav_debates: "Debates",
    deb_h: "Debates ciudadanos",
    deb_p: "Plantea un tema, reúne apoyos, debátelo en abierto — consultivo, nunca una boleta oficial.",
    deb_new: "Plantear un tema",
    deb_seconding: "Reuniendo apoyos",
    deb_debating: "En debate",
    deb_closed_grp: "Cerrados / avanzados",
    deb_seconds: "apoyos",
    deb_args: "argumentos",
    deb_closes: "cierra",
    deb_second_btn: "Apoyar esta propuesta",
    deb_seconded: "✓ Ya la apoyaste",
    deb_own_proposal: "Tú propusiste esto — quien la propone no puede apoyar su propia propuesta.",
    deb_second_pub: "Público — tu nombre aparece como copatrocinador, como al firmar una petición.",
    deb_await_ref: "Debate cerrado — esta propuesta avanza a un referendo consultivo (Fase 4).",
    deb_thread_closed: "Debate cerrado.",
    side_for: "A favor",
    side_against: "En contra",
    side_neutral: "Info",
    pending_mod: "Pendiente de moderación — solo tú puedes verlo hasta la revisión.",
    transcript_soon: "Transcripción próximamente.",
    agree: "De acuerdo",
    disagree: "En desacuerdo",
    pass_b: "Paso",
    agr_priv: "Los votos de acuerdo son privados y se eliminan al cerrar el debate.",
    ctq_h: "¿Cerrar el debate antes?",
    ctq_note:
      "Cualquier participante activo — un argumento aprobado, o 3+ votos de acuerdo aquí — puede votar por terminar el debate. Requiere 66.7% (Reglas de Robert).",
    ctq_btn: "Pedir la votación",
    ctq_voted: "✓ Registrado — privado, se elimina cuando cierra el hilo.",
    ctq_inelig: "Participa primero (publica un argumento o emite 3 votos de acuerdo) para pedir la votación.",
    ctq_floors_note: "Pedir la votación se habilita con {minActive}+ participantes y {minHours}+ horas transcurridas — actualmente {active} participante(s), {hours}h transcurridas.",
    of_active: "de participantes activos",
    report_h: "Reportar este hilo",
    report_note: "Marca este debate para que un moderador lo revise — por ejemplo, si se volvió spam o abusivo. No elimina nada por sí solo; cada debate corre su ventana completa de todos modos.",
    report_ph: "¿Qué tiene de malo este hilo?",
    report_btn: "Reportar",
    report_done: "✓ Reportado — un moderador lo revisará.",
    deb_action_error_self: "No puedes secundar tu propia propuesta.",
    deb_action_error_thread_closed: "Este debate cerró antes de que tu acción se completara.",
    deb_action_error_not_approved: "Ese argumento ya no está disponible (pendiente o eliminado por moderación).",
    deb_action_error_not_found: "Ese argumento ya no existe.",
    deb_action_error_invalid: "Escribe un motivo antes de enviar tu reporte.",
    deb_action_error_generic: "Esa acción no se pudo completar — la situación pudo haber cambiado. Actualiza la página e intenta de nuevo.",
    deb_user_link: "Enlace del autor",
    deb_pending_review: "En espera de revisión. Solo tú puedes ver esta propuesta hasta que sea aprobada.",
    deb_error_jurisdiction: "Solo los residentes de la jurisdicción de esta propuesta pueden participar en ella.",
    deb_error_rate: "Alcanzaste el límite de hoy para esta acción. Intenta de nuevo mañana.",
    deb_error_invalid: "Dale a la propuesta un título de al menos 8 caracteres y una descripción de al menos 20.",
    notif_bell_label: "Notificaciones",
    notif_h: "Notificaciones",
    notif_empty: "Aún no hay notificaciones.",
    notif_mark_all: "Marcar todas como leídas",
    notif_mark_read: "Marcar como leída",
    notif_thread_closed: "Debate cerrado: {title}",
    notif_ctq_eligible: "Ya se puede pedir la votación: {title}",
    notif_priority_wish_approved: "Tu sugerencia de prioridad fue aprobada",
    notif_priority_wish_rejected: "Tu sugerencia de prioridad no fue aprobada",
    notif_jurisdiction_provisioned: "Tu área ya está cubierta",
    notif_email_h: "Notificaciones por correo",
    notif_email_note: "Opcional — recibe un correo cuando un debate en el que participas cierre o se pueda pedir la votación. Nunca se usa para otra cosa.",
    notif_email_ph: "tu@ejemplo.com",
    notif_email_save: "Guardar",
    notif_email_pending: "Revisa {email} para el enlace de confirmación.",
    notif_email_verified: "✓ Verificado — enviando a {email}",
    notif_email_remove: "Quitar",
    notif_email_just_verified: "✓ ¡Confirmado! A partir de ahora recibirás notificaciones en esta dirección.",
    notif_email_verify_failed: "Ese enlace de confirmación no es válido o ha caducado. Escribe tu correo de nuevo abajo para recibir uno nuevo.",
    comp_h: "Agrega tu argumento",
    comp_side: "Lado",
    comp_body_ph: "Expón tu caso — las opiniones son bienvenidas; a los hechos se les pide fuente.",
    comp_cite_ph: "URL de la fuente (opcional)",
    comp_post: "Publicar argumento",
    comp_pub: "Público — tu nombre aparecerá en este argumento. Se publica tras una revisión de moderación.",
    comp_format: "Formato",
    comp_format_text: "Texto",
    comp_format_audio: "Audio",
    comp_format_video: "Video",
    comp_media_hint: "Hasta 3 minutos. Se convierte para reproducirse en cualquier lugar antes de publicarse.",
    comp_media_choose: "Graba o elige un archivo",
    comp_uploading: "Subiendo y convirtiendo…",
    err_too_long: "Esa grabación dura más de 3 minutos — recórtala e intenta de nuevo.",
    err_too_large: "Ese archivo es demasiado grande para subirlo.",
    err_media_invalid: "No se pudo leer ese archivo — intenta con otro.",
    err_processing_failed: "Algo falló al convertir ese archivo — intenta de nuevo.",
    err_rate_limited: "Alcanzaste el límite de hoy para publicaciones de audio/video — intenta mañana.",
    claim_q: "Esto parece una afirmación de hecho — ¿quieres adjuntar una fuente?",
    claim_add: "Agregar fuente",
    claim_op: "Es mi opinión",
    claim_dismiss: "Publicar tal cual",
    new_title_ph: "Título de la propuesta (una pregunta o petición clara)",
    new_body_ph: "¿Qué debería hacer exactamente el gobierno local, y por qué?",
    new_topic: "Tema",
    new_submit: "Enviar propuesta",
    new_pub: "Público — tu nombre aparece como proponente.",
    verify_h: "Verifica tu dirección",
    verify_p:
      "Apoyar, debatir y votar es uno-por-persona-verificada. Tu dirección es autodeclarada y solo se valida su formato — nunca se compara con ningún padrón, nunca se muestra a nadie.",
    verify_ph: "123 Main St, Rockville, MD",
    verify_btn: "Verificar dirección",
    verify_bad: "No parece una dirección postal — incluye número, calle, ciudad y estado.",
    verify_no_match: "No pudimos verificar esa dirección específica contra los registros del Censo — revisa si tiene errores de escritura, o intenta una forma ligeramente distinta (por ejemplo, escribiendo el tipo de calle completo).",
    verify_outside:
      "No pudimos encontrar esa dirección en ningún estado o territorio de EE. UU. Verifica el número, la calle y el estado, y vuelve a intentarlo.",
    verify_unavailable: "La verificación de direcciones no está disponible en este momento — inténtalo de nuevo en unos minutos.",
    verify_address_limit: "Esta dirección ya se usó para verificar al número máximo de personas este año. Si es un error, contáctanos desde la página de privacidad.",
    verify_rate_limited: "Demasiados intentos desde esta red. Espera una hora e inténtalo de nuevo.",
    verify_network_error: "Algo salió mal — inténtalo de nuevo.",
    continue_btn: "Continuar",
    ballot_no_residence: "Verifica tu dirección para ver tu boleta.",
    realdata_note:
      "Fase temprana de datos reales: las posturas se ingieren de registros con fuente. Un candidato solo se puntúa cuando existen suficientes posturas con fuente — el silencio se muestra como silencio, nunca se adivina.",
    votes_h: "Historial de votos",
    votes_none: "Sin votos registrados para esta persona en la jurisdicción rastreada.",
    votes_yea: "Sí",
    votes_nay: "No",
    votes_src: "Registro oficial",
    votes_through: "Votos actualizados hasta",
    votes_note:
      "Votos nominales del conjunto de datos oficial de legislación del condado. Solo hechos — un voto entra en la puntuación de afinidad solo tras revisión humana de su significado.",
    sponsorships_h: "Registro en el concejo",
    sponsorships_none: "Sin patrocinios de puntos de agenda registrados para esta persona.",
    sponsorships_lead: "Patrocinador principal",
    sponsorships_co: "Copatrocinador",
    sponsorships_mover: "Propuesto por",
    sponsorships_seconder: "Secundado por",
    sponsorships_video: "Video",
    sponsorships_staff_report: "Informe técnico",
    sponsorships_captions: "Subtítulos de la sesión",
    sponsorships_captions_note: "Los enlaces de subtítulos se generan automáticamente y pueden contener errores.",
    sponsorships_through: "Registro del concejo actualizado hasta",
    sponsorships_note:
      "Quién presentó o copatrocinó cada punto, según el índice oficial de agendas de Granicus del condado — con un enlace al momento exacto del video y al informe técnico. No es una postura puntuada: patrocinar un proyecto de ley no equivale a tomar una posición sobre él.",
    ballot_districts_note:
      "Los escaños de la Cámara de EE. UU., la legislatura estatal, el concejo o junta local, y (en Maryland) los circuitos de la Corte Suprema se ajustan automáticamente a tu distrito dondequiera que exista una fuente pública de límites. Cuál es el tuyo depende de tu dirección exacta, así que cualquier escaño que este proyecto aún no pueda ajustar muestra cada distrito hasta que esa búsqueda esté disponible.",
    ballot_state_only_note:
      "Tenemos tus cargos federales y estatales — todavía no cubrimos el detalle a nivel de condado o ciudad para tu dirección, así que esta boleta es real pero no es el panorama local completo.",
    verify_need: "Verifica tu dirección para participar en los debates.",
    pay_need: "Dirección verificada — paga para completar la verificación y participar en los debates.",
    verify_done: "✓ Dirección verificada — ya puedes votar en referendos y mandatos.",
    verify_county_not_seeded:
      "✓ Dirección verificada — ya puedes votar en referendos y mandatos estatales. Tu condado aún no tiene su propio detalle de boleta local: en cuanto {n} residentes de tu zona se hayan verificado, VoteRight empieza a agregarlo, y te avisaremos si eso ocurre en la tuya.",
    verify_current: "Actualmente verificado como",
    verify_since: "verificado",
    verify_change_btn: "Cambiar dirección",
    verify_change_warn:
      "Verificar una nueva dirección mueve tu boleta y tu elegibilidad de participación a la nueva ubicación de inmediato.",
    verify_confirm_btn: "Confirmar nueva dirección",
    verify_pay_next: "Participar en los debates (proponer, apoyar, argumentar, pedir el cierre del debate) requiere un paso más — un pago, que es la verificación de identidad para esa parte de la plataforma.",
    verify_pay_link: "Verificar con un pago →",
    pay_h: "Verifica con un pago",
    pay_p:
      "Participar en los debates (proponer, apoyar, argumentar, pedir el cierre del debate) requiere este paso. Un pago exitoso con tarjeta, transferencia bancaria o cheque es la verificación — sin documento de identidad, sin verificación de identidad de terceros.",
    pay_fee_label: "Costo",
    pay_start_btn: "Pagar para verificar",
    pay_processing: "Procesando…",
    pay_error: "Algo salió mal — inténtalo de nuevo.",
    pay_not_configured: "La verificación por pago aún no está configurada — vuelve pronto.",
    pay_check_h: "¿Prefieres pagar con cheque?",
    pay_check_btn: "Obtener instrucciones de envío",
    pay_check_code_h: "Tu código de referencia",
    pay_check_code_note: "Escribe este código en tu cheque para poder relacionarlo contigo al recibirlo.",
    pay_success: "✓ Pago recibido — estás verificado y ya puedes participar en los debates.",
    pay_confirming: "Confirmando tu pago — esto tarda unos segundos…",
    pay_confirming_slow: "Todavía confirmando — tu tarjeta ya fue cobrada, así que esto se resolverá solo. Actualiza en un momento, o vuelve a revisar en breve.",
    donate_h: "Apoya más a VoteRight",
    donate_p: "La verificación cuesta $5 de cualquier forma — esto es opcional y aparte. Lo maneja Stripe por completo; VoteRight nunca ve los datos de tu tarjeta.",
    donate_more_btn: "Donar",
    donate_more_placeholder: "Monto personalizado",
    donate_thanks: "✓ ¡Gracias por tu donación!",
    donate_error: "No se pudo iniciar el pago — inténtalo de nuevo.",
    backup_nudge_h: "Respalda tu clave ahora",
    backup_nudge_p: "Este pago, y todo lo vinculado a tu identidad aquí — prioridades, historial de debate — solo existe en este dispositivo a menos que respaldes tu clave de firma. Toma un minuto.",
    backup_nudge_btn: "Respaldar ahora",
    backup_nudge_dismiss: "Ahora no",
    sub_h: "Apoya a VoteRight",
    sub_p:
      "Opcional. La boleta, los registros de candidatos, prioridades, coincidencias y debates de VoteRight son gratis para todos sin importar esto — una suscripción financia la plataforma, nunca cambia lo que puedes ver, votar o argumentar.",
    sub_current: "Estás suscrito en",
    sub_manage_btn: "Administrar suscripción",
    sub_subscribe_btn: "Suscribirse",
    sub_not_configured: "Las suscripciones aún no están configuradas — vuelve pronto.",
    sub_export_h: "Tus datos",
    sub_export_btn: "Descargar mis prioridades (CSV)",
    sub_matchreport_btn: "Descargar mi informe completo de coincidencias (CSV)",
    sub_matchreport_note: "Cada contienda en tu boleta, la coincidencia de cada candidato — los mismos resultados ya gratuitos e ilimitados en Coincidencias, en una sola descarga.",
    sub_apikey_h: "Acceso a la API",
    sub_apikey_p: "Acceso masivo y en formato de máquina a los mismos datos de candidatos y boletas ya públicos en el sitio.",
    sub_apikey_btn: "Generar clave de API",
    sub_apikey_regenerate_note: "Generar una nueva clave revoca inmediatamente cualquier clave existente.",
    sub_apikey_shown_h: "Tu clave de API",
    sub_apikey_shown_note: "Se muestra una sola vez — cópiala ahora. No se puede mostrar de nuevo después de recargar esta página.",
    nav_mandates: "Mandatos",
    man_h: "Referendos y mandatos",
    man_advisory:
      "Consultivos y no oficiales. Estas consultas no tienen efecto legal y nunca son una papeleta oficial.",
    ref_open_h: "Abiertos — vota ahora",
    ref_sched_h: "Programados",
    ref_await_h: "Cerrados — en espera de certificación",
    man_pub_h: "Mandatos publicados",
    man_rec_h: "Registrados, bajo el umbral de participación",
    man_below_note:
      "Registrado pero no publicado — la participación quedó bajo el umbral de publicación, así que este resultado nunca aparece en ninguna ficha.",
    ref_turnout: "papeletas emitidas",
    ref_results_after: "Los resultados aparecen solo cuando cierra la votación.",
    ref_opens: "Abre",
    ref_closes: "Cierra",
    ref_get_ballot: "Obtener mi papeleta",
    ref_cast: "Emitir papeleta",
    ref_secret:
      "Tu papeleta es secreta: tu elección se guarda contra una ficha de un solo uso, nunca contra tu nombre. Tras certificar el resultado, el vínculo de la ficha contigo se elimina de forma permanente.",
    ref_voted: "✓ Papeleta emitida. Tu elección se registró sin tu nombre.",
    ref_one: "Una papeleta por residente verificado.",
    ref_not_eligible: "Tu dirección verificada está fuera de la jurisdicción de este referendo.",
    ref_too_recent: "Tu dirección se verificó después de que este referendo abriera — la elegibilidad sigue dónde vivías cuando comenzó la votación, no un cambio de dirección del mismo día.",
    ref_view: "Ver el referendo",
    ref_results_h: "Resultado",
    choice_yes: "Sí",
    choice_no: "No",
    man_turnout: "participación",
    man_margin: "margen",
    man_of_reg: "de votantes registrados",
    man_commit_h: "Dónde están los candidatos",
    stance_commit: "Se compromete",
    stance_decline: "Lo rechaza",
    stance_none: "Sin respuesta",
    stance_none_note:
      "«Sin respuesta» significa que la campaña no ha contestado. Preguntamos — y registramos el silencio como silencio, nunca como una postura.",
    man_loop_note:
      "Si gana un candidato que se comprometió, el compromiso se convierte en una promesa con seguimiento en su historial.",
    cand_man_h: "Respuestas a mandatos",
    cand_man_none: "Aún no hay mandatos publicados que apliquen a las contiendas de esta persona.",
    became_promise: "Ahora es una promesa con seguimiento",
    deb_ref_live: "El debate cerró y esta propuesta pasó a un referendo consultivo.",
    priv_h: "Aviso de privacidad",
    priv_link: "Privacidad y tus datos",
    priv_request_btn: "Hacer una solicitud de privacidad",
    priv_request_h: "Solicitud de privacidad",
    priv_request_p:
      "Accede, corrige, elimina o exporta tus datos. Sin correo ni cuenta — la solicitud queda ligada a la misma identidad anónima de cookie que tus datos.",
    priv_request_ok: "Solicitud recibida. Síguela abajo — respuesta en un máximo de 45 días (apelaciones: 60).",
    priv_request_error: "Esa solicitud no se pudo enviar — inténtalo de nuevo.",
    priv_t_access: "Acceso — ¿qué datos tienen sobre mí?",
    priv_t_correction: "Corrección — corregir datos inexactos",
    priv_t_deletion: "Eliminación — eliminar mis datos",
    priv_t_portability: "Portabilidad — exportar una copia",
    priv_t_appeal: "Apelación de una solicitud denegada",
    priv_details_ph: "Algo que debamos saber sobre esta solicitud (opcional)",
    priv_contact_ph: "Contacto opcional para la respuesta (correo) — si no, revisa esta página",
    priv_submit: "Enviar solicitud",
    priv_form_note:
      "El campo de contacto es opcional, se usa solo para enviar esta respuesta y nunca para otra cosa. Sin él, el resultado aparece en esta página.",
    priv_mine_h: "Tus solicitudes",
    priv_due: "respuesta antes de",
    priv_appeal_btn: "Apelar esta denegación (se decide en 60 días)",
    key_h: "Tu clave de firma",
    key_p:
      "Los argumentos, propuestas y otras publicaciones públicas que haces se firman criptográficamente con una clave que solo existe en este dispositivo — prueba de que fuiste realmente tú, que ni tú mismo puedes negar después. Perder este dispositivo pierde esa prueba a menos que la respaldes.",
    key_fingerprint_label: "ID de clave",
    key_export_btn: "Respaldar tu clave",
    key_export_p: "Elige una contraseña. El archivo de respaldo es inútil sin ella — quien tenga ambos puede actuar como tú, así que guarda la contraseña por separado del archivo.",
    key_passphrase_ph: "Contraseña",
    key_export_go: "Descargar respaldo cifrado",
    key_export_ok: "Respaldo descargado.",
    key_import_btn: "Restaurar desde un respaldo",
    key_import_file_label: "Archivo de respaldo",
    key_import_go: "Restaurar",
    key_import_ok: "Clave restaurada.",
    key_import_recovered_ok: "✓ Bienvenido de nuevo — esta sesión ya es tuya otra vez, con tus prioridades, historial y suscripción restaurados.",
    key_import_wrong: "Contraseña incorrecta, o el archivo está dañado.",
    key_revoke_btn: "Revocar esta clave",
    key_revoke_confirm: "Esto no se puede deshacer — lo firmado con la clave anterior sigue siendo válido, pero solo una clave nueva podrá firmar de ahora en adelante. ¿Continuar?",
    key_revoke_ok: "Clave revocada. Se ha creado una nueva.",
    key_anomaly_banner: "Tu clave de firma se acaba de usar desde un dispositivo o navegador que no habíamos visto antes — ¿fuiste tú?",
    key_anomaly_yes: "Sí, fui yo",
    key_anomaly_no: "No fui yo — revocar esta clave",
    visit_h: "Explorar otra jurisdicción",
    visit_sub:
      "Vista de visitante, solo lectura. Tu boleta, tus votos y tu elegibilidad siempre siguen tu dirección verificada — explorar nunca los cambia.",
    visit_note:
      "Vista de visitante: %s. Esta no es tu boleta — puedes mirar, pero votar, apoyar y los referendos quedan ligados a tu dirección verificada.",
    visit_return: "Volver a mi boleta",
    visit_go: "Explorar",
    ballot_stack: "Tu dirección elige escaños en",
    ballot_addr_note:
      "Las direcciones de ciudad (p. ej., Rockville) añaden los escaños de esa ciudad. Verifica tu dirección para ver tu lista completa.",
    no_race_this_cycle: "Sin elección para este escaño en {year}",
    acct_h: "Vías de rendición de cuentas",
    acct_sub:
      "Lo que los votantes realmente pueden hacer, asiento por asiento — mecanismos reales con citas reales, nunca un botón que finja un poder que no existe.",
    acct_none_note:
      "No existe ningún mecanismo de destitución para este cargo antes de la próxima elección. Esa es la respuesta honesta — las palancas de abajo son lo real.",
    acct_no_data_yet: "Todavía no hemos investigado los mecanismos de rendición de cuentas de este cargo específico — esto no es una afirmación de que no existan, solo que aún no lo tenemos documentado aquí.",
    acct_not_office: "Esta persona no ocupa un cargo actual; se muestran los mecanismos de toda la jurisdicción.",
    acct_binding: "Vinculante",
    acct_organizing: "Organizativo",
    acct_sig_req: "Requisito de firmas",
    acct_campaigns_h: "Campañas ciudadanas",
    acct_campaigns_none: "Aún no hay campañas activas.",
    acct_support: "Apoyar esta campaña",
    acct_supported: "✓ Apoyas esta campaña",
    acct_not_eligible: "Tu dirección verificada está fuera de la jurisdicción de esta campaña.",
    acct_support_pub: "Público — tu apoyo queda atribuido, como firmar una petición pública.",
    acct_not_signature: "El apoyo en la app no es una firma de petición y no tiene efecto legal.",
    acct_supporters: "apoyos",
    acct_start_h: "Iniciar una campaña",
    acct_no_coverage:
      "Todavía no hemos investigado los mecanismos de rendición de cuentas para tu área — esto no es una afirmación de que no existan para tus representantes, solo que aún no los tenemos documentados aquí. La cobertura actual es más completa en la región de DC, Maryland y Virginia.",
    acct_target_pol: "Pedir cuentas a un funcionario",
    acct_target_reform: "Cambiar la ley o la carta del condado",
    acct_desc_ph: "¿Qué debería pasar, y por qué? Cita el historial.",
    acct_cite_ph: "URL de la fuente (opcional)",
    acct_cite_required_ph: "URL de la fuente (obligatoria, https://)",
    acct_pending_review: "En espera de revisión. Solo tú puedes ver esta campaña hasta que sea aprobada.",
    acct_review_note: "Las campañas nuevas se revisan antes de hacerse públicas. Una campaña que nombra a un funcionario necesita un enlace a la fuente.",
    acct_create_error: "No se creó la campaña. Verifica que la descripción tenga entre 20 y 1,500 caracteres y que la fuente sea un enlace https:// válido (obligatorio cuando nombras a un funcionario).",
    acct_user_link: "Enlace proporcionado por el organizador",
    acct_reform_ph: "Título de la reforma (p. ej., Añadir la revocatoria a la Carta del Condado)",
    acct_submit_politician: "Iniciar campaña contra funcionario — pública y atribuida",
    acct_submit_reform: "Iniciar campaña de reforma — pública y atribuida",
    acct_similar_h: "Ya existe",
    acct_similar_support_cta: "Apoyar esta en su lugar →",
    acct_ext_status: "Estado de la petición real",
    acct_mech: "Mecanismo",
    mech: {
      next_election_defeat: "Derrota en la próxima elección",
      primary_challenge_support: "Apoyar a un retador en la primaria",
      supermajority_council_removal: "Voto de destitución del Concejo (solo por incapacidad)",
      impeachment: "Juicio político",
      criminal_referral: "Remisión penal (destitución tras condena)",
      municipal_recall: "Revocatoria municipal",
      charter_amendment_petition: "Petición ciudadana de enmienda a la Carta",
      no_removal_mechanism_exists: "No existe mecanismo de destitución",
    },
    ext: {
      not_applicable: "no aplica",
      not_started: "sin iniciar",
      gathering_signatures: "recolectando firmas",
      submitted_to_board_of_elections: "presentada a la Junta Electoral",
      certified: "certificada",
      on_ballot: "en la boleta",
      failed_certification: "certificación fallida",
    },
  },
} as const;

export type Dict = (typeof DICT)["en"];
export function t(lang: Lang): Dict {
  return DICT[lang] as Dict;
}

/** Tiny {placeholder} interpolator, mirroring mobile's lib/i18n.ts tf() --
 *  added 2026-08-23 for seats_multi (a nationwide-scoped race can elect any
 *  number of seats, not just the county pilot's original 4). */
export function tf(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
}

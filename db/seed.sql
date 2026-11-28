-- VoteRight Phase 1 seed.
-- Real: county geography, office roster, election cycle, topics/axes, legal structure.
-- Fictional BY DESIGN (ARCHITECTURE.md §2.3): every politician, position, citation,
-- expenditure, and endorsement below. Real names never carry invented positions.

-- ── Geography ──────────────────────────────────────────────────────────────
INSERT INTO jurisdictions (ocd_id, name, level, parent_ocd_id, registered_voter_count, registered_voter_count_as_of) VALUES
 ('ocd-division/country:us/state:md', 'Maryland', 'state', NULL, NULL, NULL),
 ('ocd-division/country:us/state:md/county:montgomery', 'Montgomery County', 'county', 'ocd-division/country:us/state:md', 686000, '2026-06-01'),
 -- Virginia's state-level row: not part of the original Montgomery-pilot
 -- fixture, added here (migration 109) purely because that migration's
 -- VA-scoped topic_axes rows FK-reference it -- real production already
 -- has this row from migration 004; a fresh dev DB (SCHEMA.sql + seed.sql)
 -- never replays that migration's data, only its DDL (folded into
 -- SCHEMA.sql), so without this row here migration 109's own mirrored
 -- INSERT below would fail to load. No VA counties added -- not needed by
 -- anything seeded here.
 ('ocd-division/country:us/state:va', 'Virginia', 'state', NULL, NULL, NULL);

-- ── Offices (real roster; 11-member Council since Dec 2022) ────────────────
INSERT INTO offices (id, jurisdiction_id, title, seat_type, seat_count, term_length_years, is_partisan, is_elected, level) VALUES
 ('00000000-0000-4000-8000-000000000401', 'ocd-division/country:us/state:md/county:montgomery', 'County Executive', 'single', 1, 4, TRUE, TRUE, 'county'),
 ('00000000-0000-4000-8000-000000000402', 'ocd-division/country:us/state:md/county:montgomery', 'County Council — At-Large', 'at_large', 4, 4, TRUE, TRUE, 'county'),
 ('00000000-0000-4000-8000-000000000403', 'ocd-division/country:us/state:md/county:montgomery', 'County Council — District 5', 'district', 1, 4, TRUE, TRUE, 'county'),
 ('00000000-0000-4000-8000-000000000404', 'ocd-division/country:us/state:md/county:montgomery', 'Sheriff', 'single', 1, 4, TRUE, TRUE, 'county'),
 ('00000000-0000-4000-8000-000000000405', 'ocd-division/country:us/state:md/county:montgomery', 'State''s Attorney', 'single', 1, 4, TRUE, TRUE, 'county'),
 ('00000000-0000-4000-8000-000000000406', 'ocd-division/country:us/state:md/county:montgomery', 'Clerk of the Circuit Court', 'single', 1, 4, TRUE, TRUE, 'county'),
 ('00000000-0000-4000-8000-000000000407', 'ocd-division/country:us/state:md/county:montgomery', 'Register of Wills', 'single', 1, 4, TRUE, TRUE, 'county'),
 ('00000000-0000-4000-8000-000000000408', 'ocd-division/country:us/state:md/county:montgomery', 'Board of Education — At-Large', 'at_large', 2, 4, FALSE, TRUE, 'school_board'),
 ('00000000-0000-4000-8000-000000000409', 'ocd-division/country:us/state:md/county:montgomery', 'Circuit Court Judges', 'at_large', 4, 15, FALSE, TRUE, 'judicial');

-- ── 2026 cycle + tracked races ─────────────────────────────────────────────
INSERT INTO election_cycles (id, name, election_date, election_type, commentary_promotion_blackout_days) VALUES
 ('00000000-0000-4000-8000-000000000301', '2026 Maryland General', '2026-11-03', 'general', 30),
 ('00000000-0000-4000-8000-000000000302', '2026 Virginia General', '2026-11-03', 'general', 30);
INSERT INTO races (id, election_cycle_id, office_id, seats_elected) VALUES
 ('00000000-0000-4000-8000-000000000501', '00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-000000000401', 1),
 ('00000000-0000-4000-8000-000000000502', '00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-000000000402', 4);

-- ── Topics + axes (SCORING.md S2) ──────────────────────────────────────────
INSERT INTO topics (id, name) VALUES
 ('00000000-0000-4000-8000-000000000101', 'Housing affordability'),
 ('00000000-0000-4000-8000-000000000102', 'Transit & roads'),
 ('00000000-0000-4000-8000-000000000103', 'Public schools'),
 ('00000000-0000-4000-8000-000000000104', 'Climate & environment'),
 ('00000000-0000-4000-8000-000000000105', 'Public safety'),
 ('00000000-0000-4000-8000-000000000106', 'Taxes & budget');
-- jurisdiction_id (migration 105): these 6 are Montgomery-County-specific
-- in content (MCPS, Ride On), not generically "any county" -- scoped so a
-- fresh dev DB matches a migrated one instead of defaulting to nationwide.
INSERT INTO topic_axes (id, topic_id, key, question, negative_pole, positive_pole, jurisdiction_id) VALUES
 ('00000000-0000-4000-8000-000000000111', '00000000-0000-4000-8000-000000000101', 'rent_stabilization', 'Should annual rent increases stay capped near the current limit?', 'Repeal the cap', 'Keep or tighten the cap', 'ocd-division/country:us/state:md/county:montgomery'),
 ('00000000-0000-4000-8000-000000000112', '00000000-0000-4000-8000-000000000102', 'bus_network_expansion', 'Should Ride On bus service expand countywide?', 'Hold current service', 'Expand countywide', 'ocd-division/country:us/state:md/county:montgomery'),
 ('00000000-0000-4000-8000-000000000113', '00000000-0000-4000-8000-000000000103', 'mcps_full_funding', 'Should the county fully fund the MCPS operating budget request?', 'Fund below the request', 'Fully fund the request', 'ocd-division/country:us/state:md/county:montgomery'),
 ('00000000-0000-4000-8000-000000000114', '00000000-0000-4000-8000-000000000104', 'zero_emissions_schedule', 'Should the county meet its zero-emissions targets on schedule?', 'Delay or relax targets', 'Keep or accelerate targets', 'ocd-division/country:us/state:md/county:montgomery'),
 ('00000000-0000-4000-8000-000000000115', '00000000-0000-4000-8000-000000000105', 'police_staffing', 'Should the county hire more police officers for neighborhood patrols?', 'Hold or redirect staffing', 'Hire more officers', 'ocd-division/country:us/state:md/county:montgomery'),
 ('00000000-0000-4000-8000-000000000116', '00000000-0000-4000-8000-000000000106', 'property_tax_line', 'Should the county hold the line on property-tax increases?', 'Open to increases', 'No increases', 'ocd-division/country:us/state:md/county:montgomery');

-- migration 106: draft federal axes, DRAFTED BY CLAUDE, NOT PUBLISHED --
-- see that migration file's header for the full fit-analysis rationale.
-- status='draft' + jurisdiction_id NULL (nationwide) mirrored here so a
-- fresh dev DB's admin review queue matches a freshly-migrated one.
INSERT INTO topics (id, name) VALUES
 ('00000000-0000-4000-8000-000000000201', 'Immigration'),
 ('00000000-0000-4000-8000-000000000202', 'Health care'),
 ('00000000-0000-4000-8000-000000000203', 'Reproductive rights'),
 ('00000000-0000-4000-8000-000000000204', 'Foreign policy & defense');
INSERT INTO topic_axes (id, topic_id, key, question, negative_pole, positive_pole, status, created_by_admin, jurisdiction_id) VALUES
 ('00000000-0000-4000-8000-000000000211', '00000000-0000-4000-8000-000000000104', 'clean_energy_transition', 'Should the federal government expand incentives for clean energy and emissions reductions, or prioritize traditional energy production and reduced regulation?', 'Prioritize traditional energy production', 'Expand clean-energy incentives', 'draft', 'Claude, pending human review (2026-09-22)', NULL),
 ('00000000-0000-4000-8000-000000000212', '00000000-0000-4000-8000-000000000106', 'federal_income_tax_level', 'Should federal income tax rates be cut, or kept at current levels/raised on higher incomes?', 'Cut broadly', 'Keep or raise on higher incomes', 'draft', 'Claude, pending human review (2026-09-22)', NULL),
 ('00000000-0000-4000-8000-000000000213', '00000000-0000-4000-8000-000000000102', 'federal_transit_infrastructure_funding', 'Should federal funding for public transit and infrastructure increase?', 'Reduce or hold funding', 'Increase funding', 'draft', 'Claude, pending human review (2026-09-22)', NULL),
 ('00000000-0000-4000-8000-000000000214', '00000000-0000-4000-8000-000000000103', 'federal_k12_funding', 'Should federal funding for K-12 public schools (Title I, special education) increase?', 'Reduce or hold funding', 'Increase funding', 'draft', 'Claude, pending human review (2026-09-22)', NULL),
 ('00000000-0000-4000-8000-000000000215', '00000000-0000-4000-8000-000000000201', 'immigration_legal_pathways', 'Should Congress expand legal pathways to citizenship/status for undocumented immigrants, or prioritize border security and enforcement funding?', 'Prioritize enforcement', 'Expand legal pathways', 'draft', 'Claude, pending human review (2026-09-22)', NULL),
 ('00000000-0000-4000-8000-000000000216', '00000000-0000-4000-8000-000000000202', 'federal_health_coverage_role', 'Should the federal government expand public health coverage (ACA subsidies, Medicaid), or reduce its role and rely more on private markets?', 'Reduce federal role', 'Expand coverage', 'draft', 'Claude, pending human review (2026-09-22)', NULL),
 ('00000000-0000-4000-8000-000000000217', '00000000-0000-4000-8000-000000000203', 'federal_abortion_access', 'Should Congress codify federal protections for abortion access, or restrict abortion access at the federal level?', 'Restrict abortion access', 'Codify abortion-access protections', 'draft', 'Claude, pending human review (2026-09-22)', NULL),
 ('00000000-0000-4000-8000-000000000218', '00000000-0000-4000-8000-000000000204', 'defense_spending_level', 'Should federal defense/military spending increase?', 'Reduce spending', 'Increase spending', 'draft', 'Claude, pending human review (2026-09-22)', NULL);

-- migration 108: second batch of draft federal axes, DRAFTED BY CLAUDE, NOT
-- PUBLISHED -- see that migration file's header for the full rationale.
INSERT INTO topics (id, name) VALUES
 ('00000000-0000-4000-8000-000000000205', 'Criminal justice'),
 ('00000000-0000-4000-8000-000000000206', 'Voting & elections'),
 ('00000000-0000-4000-8000-000000000207', 'Labor & wages'),
 ('00000000-0000-4000-8000-000000000208', 'Higher education'),
 ('00000000-0000-4000-8000-000000000209', 'Drug policy'),
 ('00000000-0000-4000-8000-000000000210', 'Trade');
INSERT INTO topic_axes (id, topic_id, key, question, negative_pole, positive_pole, status, created_by_admin, jurisdiction_id) VALUES
 ('00000000-0000-4000-8000-000000000219', '00000000-0000-4000-8000-000000000105', 'gun_background_checks', 'Should Congress expand background-check requirements for gun purchases, or protect current purchasing processes from new restrictions?', 'Protect current purchasing process', 'Expand background checks', 'draft', 'Claude, pending human review (2026-09-30)', NULL),
 ('00000000-0000-4000-8000-000000000220', '00000000-0000-4000-8000-000000000205', 'federal_criminal_justice_reform', 'Should Congress expand federal criminal-justice reform (sentencing reform, policing oversight), or maintain current federal sentencing/policing standards?', 'Maintain current standards', 'Expand reform', 'draft', 'Claude, pending human review (2026-09-30)', NULL),
 ('00000000-0000-4000-8000-000000000221', '00000000-0000-4000-8000-000000000206', 'federal_voting_access_standards', 'Should Congress set new federal standards expanding voting access, or leave election administration primarily to the states?', 'Leave to the states', 'Expand federal voting-access standards', 'draft', 'Claude, pending human review (2026-09-30)', NULL),
 ('00000000-0000-4000-8000-000000000222', '00000000-0000-4000-8000-000000000207', 'federal_minimum_wage', 'Should Congress raise the federal minimum wage, or leave current wage-setting primarily to states/employers?', 'Leave to states/employers', 'Raise the federal minimum wage', 'draft', 'Claude, pending human review (2026-09-30)', NULL),
 ('00000000-0000-4000-8000-000000000223', '00000000-0000-4000-8000-000000000208', 'federal_student_loan_relief', 'Should the federal government expand student loan forgiveness/relief, or hold borrowers to current repayment terms?', 'Hold to current repayment terms', 'Expand forgiveness/relief', 'draft', 'Claude, pending human review (2026-09-30)', NULL),
 ('00000000-0000-4000-8000-000000000224', '00000000-0000-4000-8000-000000000209', 'federal_cannabis_policy', 'Should Congress ease federal restrictions on cannabis (rescheduling/legalization), or maintain current federal drug-scheduling law?', 'Maintain current federal law', 'Ease federal restrictions', 'draft', 'Claude, pending human review (2026-09-30)', NULL),
 ('00000000-0000-4000-8000-000000000225', '00000000-0000-4000-8000-000000000210', 'federal_trade_tariff_policy', 'Should Congress limit executive tariff authority and expand free trade agreements, or preserve broad tariff authority to protect domestic industries?', 'Preserve tariff authority', 'Limit tariffs / expand free trade', 'draft', 'Claude, pending human review (2026-09-30)', NULL);

-- migration 109: first batch of draft STATE-level axes (MD + VA), DRAFTED BY
-- CLAUDE, NOT PUBLISHED -- see that migration file's header for the full
-- sourcing method and jurisdiction-scoping rationale.
INSERT INTO topics (id, name) VALUES
 ('00000000-0000-4000-8000-000000000231', 'Housing & land use'),
 ('00000000-0000-4000-8000-000000000232', 'Data privacy'),
 ('00000000-0000-4000-8000-000000000233', 'Energy & utilities'),
 ('00000000-0000-4000-8000-000000000234', 'Technology & AI regulation'),
 ('00000000-0000-4000-8000-000000000235', 'Prescription drug costs');
INSERT INTO topic_axes (id, topic_id, key, question, negative_pole, positive_pole, status, created_by_admin, jurisdiction_id) VALUES
 ('00000000-0000-4000-8000-000000000236', '00000000-0000-4000-8000-000000000206', 'md_election_administration', 'Should Maryland expand voter-access provisions in election administration (early voting, accessible/expedited voting, plain-language ballot questions), or keep current election-administration rules as they are?', 'Keep current rules', 'Expand voter-access provisions', 'draft', 'Claude, pending human review (2026-09-30)', 'ocd-division/country:us/state:md'),
 ('00000000-0000-4000-8000-000000000237', '00000000-0000-4000-8000-000000000206', 'va_election_administration', 'Should Virginia expand voter-registration and voting-access tools (DMV-linked registration, ranked-choice voting), or keep current election-administration rules as they are?', 'Keep current rules', 'Expand registration/voting-access tools', 'draft', 'Claude, pending human review (2026-09-30)', 'ocd-division/country:us/state:va'),
 ('00000000-0000-4000-8000-000000000238', '00000000-0000-4000-8000-000000000105', 'md_immigration_enforcement_cooperation', 'Should Maryland restrict state and local cooperation with federal immigration enforcement (limiting information-sharing, as in the Community Trust Act), or maintain/expand that cooperation?', 'Maintain/expand cooperation', 'Restrict cooperation', 'draft', 'Claude, pending human review (2026-09-30)', 'ocd-division/country:us/state:md'),
 ('00000000-0000-4000-8000-000000000239', '00000000-0000-4000-8000-000000000232', 'md_consumer_data_privacy', 'Should Maryland expand consumer data-privacy protections and restrictions on data collection/sharing (as in the Maryland Data Privacy Act), or keep current, lighter data-privacy requirements on businesses?', 'Keep current, lighter requirements', 'Expand data-privacy protections', 'draft', 'Claude, pending human review (2026-09-30)', 'ocd-division/country:us/state:md'),
 ('00000000-0000-4000-8000-000000000240', '00000000-0000-4000-8000-000000000232', 'va_consumer_data_privacy', 'Should Virginia expand consumer data-privacy protections, including for children (as in the Consumer Data Protection Act), or keep current data-privacy requirements on businesses as they are?', 'Keep current requirements', 'Expand data-privacy protections', 'draft', 'Claude, pending human review (2026-09-30)', 'ocd-division/country:us/state:va'),
 ('00000000-0000-4000-8000-000000000241', '00000000-0000-4000-8000-000000000231', 'md_housing_zoning_preemption', 'Should Maryland law make it easier to build housing by limiting local zoning/permitting barriers (as in the Maryland Housing Certainty Act), or preserve local governments'' current zoning and permitting authority?', 'Preserve local zoning/permitting authority', 'Limit local barriers to ease housing development', 'draft', 'Claude, pending human review (2026-09-30)', 'ocd-division/country:us/state:md'),
 ('00000000-0000-4000-8000-000000000242', '00000000-0000-4000-8000-000000000231', 'va_housing_zoning_preemption', 'Should Virginia expand state authority to override local zoning barriers to affordable-housing construction, or preserve localities'' current zoning authority?', 'Preserve local zoning authority', 'Expand state authority to ease housing construction', 'draft', 'Claude, pending human review (2026-09-30)', 'ocd-division/country:us/state:va'),
 ('00000000-0000-4000-8000-000000000243', '00000000-0000-4000-8000-000000000233', 'va_data_center_energy_siting', 'Should Virginia impose new state oversight or limits on data-center siting and the electric infrastructure built to serve them, or continue allowing data-center development and utility buildout largely as it is now?', 'Continue largely as-is', 'Impose new state oversight/limits', 'draft', 'Claude, pending human review (2026-09-30)', 'ocd-division/country:us/state:va'),
 ('00000000-0000-4000-8000-000000000244', '00000000-0000-4000-8000-000000000234', 'va_synthetic_media_regulation', 'Should Virginia expand criminal/civil penalties and restrictions on AI-generated synthetic media (deepfakes used for fraud, defamation, or election interference), or rely on existing law without new synthetic-media-specific rules?', 'Rely on existing law, no new synthetic-media rules', 'Expand synthetic-media-specific penalties/restrictions', 'draft', 'Claude, pending human review (2026-09-30)', 'ocd-division/country:us/state:va'),
 ('00000000-0000-4000-8000-000000000245', '00000000-0000-4000-8000-000000000235', 'md_prescription_drug_affordability', 'Should Maryland strengthen the Prescription Drug Affordability Board''s authority to cap or limit drug costs (as in the Lowering Prescription Drug Costs for All Marylanders Now Act), or limit the Board''s authority and rely more on market pricing?', 'Limit Board authority, rely on market pricing', 'Strengthen Board''s cost-capping authority', 'draft', 'Claude, pending human review (2026-09-30)', 'ocd-division/country:us/state:md');

-- ── Fictional politicians + candidacies ────────────────────────────────────
INSERT INTO politicians (id, full_name, party, current_office_id, bio) VALUES
 ('00000000-0000-4000-8000-000000000201', 'Maya Trent', 'D', '00000000-0000-4000-8000-000000000402', 'Fictional sample candidate.'),
 ('00000000-0000-4000-8000-000000000202', 'Rafael Quintana', 'D', '00000000-0000-4000-8000-000000000402', 'Fictional sample candidate.'),
 ('00000000-0000-4000-8000-000000000203', 'Dana Okafor', 'I', NULL, 'Fictional sample candidate.'),
 ('00000000-0000-4000-8000-000000000204', 'Colin Breuer', 'R', NULL, 'Fictional sample candidate.'),
 ('00000000-0000-4000-8000-000000000205', 'Priya Raman', 'D', NULL, 'Fictional sample candidate.'),
 ('00000000-0000-4000-8000-000000000206', 'Jordan Quinn', 'I', NULL, 'Fictional sample candidate.'),
 ('00000000-0000-4000-8000-000000000207', 'Elena Vásquez', 'D', NULL, 'Fictional sample candidate.'),
 ('00000000-0000-4000-8000-000000000208', 'Marcus Hollis', 'D', NULL, 'Fictional sample candidate.'),
 ('00000000-0000-4000-8000-000000000209', 'Teresa Nakamura', 'R', NULL, 'Fictional sample candidate.');
INSERT INTO candidacies (id, politician_id, race_id, party) VALUES
 ('00000000-0000-4000-8000-000000000211', '00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000502', 'D'),
 ('00000000-0000-4000-8000-000000000212', '00000000-0000-4000-8000-000000000202', '00000000-0000-4000-8000-000000000502', 'D'),
 ('00000000-0000-4000-8000-000000000213', '00000000-0000-4000-8000-000000000203', '00000000-0000-4000-8000-000000000502', 'I'),
 ('00000000-0000-4000-8000-000000000214', '00000000-0000-4000-8000-000000000204', '00000000-0000-4000-8000-000000000502', 'R'),
 ('00000000-0000-4000-8000-000000000215', '00000000-0000-4000-8000-000000000205', '00000000-0000-4000-8000-000000000502', 'D'),
 ('00000000-0000-4000-8000-000000000216', '00000000-0000-4000-8000-000000000206', '00000000-0000-4000-8000-000000000502', 'I'),
 ('00000000-0000-4000-8000-000000000217', '00000000-0000-4000-8000-000000000207', '00000000-0000-4000-8000-000000000501', 'D'),
 ('00000000-0000-4000-8000-000000000218', '00000000-0000-4000-8000-000000000208', '00000000-0000-4000-8000-000000000501', 'D'),
 ('00000000-0000-4000-8000-000000000219', '00000000-0000-4000-8000-000000000209', '00000000-0000-4000-8000-000000000501', 'R');

INSERT INTO office_terms (office_id, politician_id, term_start, how_obtained) VALUES
 ('00000000-0000-4000-8000-000000000402', '00000000-0000-4000-8000-000000000201', '2022-12-05', 'elected'),
 ('00000000-0000-4000-8000-000000000402', '00000000-0000-4000-8000-000000000202', '2022-12-05', 'elected');
INSERT INTO race_incumbents (race_id, politician_id) VALUES
 ('00000000-0000-4000-8000-000000000502', '00000000-0000-4000-8000-000000000201'),
 ('00000000-0000-4000-8000-000000000502', '00000000-0000-4000-8000-000000000202');

-- ── Positions + citations + staff codings (one loop; SCORING.md S2) ────────
DO $$
DECLARE r jsonb; top uuid; ax uuid; cit uuid; pos uuid;
BEGIN
FOR r IN SELECT * FROM jsonb_array_elements($J$[
 {"pol":"201","topic":"Housing affordability","val":2,"src":"voting_record_inferred","date":"2023-07-18","pub":"Legistar","title":"Bill 15-23 (Rent Stabilization) · roll call · YES","stmt":"Voted for the county rent stabilization law; supports keeping the cap."},
 {"pol":"201","topic":"Transit & roads","val":1,"src":"campaign_site","date":"2026-03-02","pub":"mayatrent.example","title":"Transit plan","stmt":"More frequent Ride On service on major corridors, phased by budget."},
 {"pol":"201","topic":"Public schools","val":2,"src":"questionnaire","date":"2026-04-10","pub":"VoteRight questionnaire","title":"Schools answers","stmt":"Pledges to fully fund the MCPS request every year of the term."},
 {"pol":"201","topic":"Climate & environment","val":2,"src":"voting_record_inferred","date":"2022-04-12","pub":"Legistar","title":"Bill 13-22 (Building Energy Performance) · roll call · YES","stmt":"Voted for building energy performance standards."},
 {"pol":"201","topic":"Public safety","val":0,"src":"debate_transcript","date":"2026-05-20","pub":"At-large forum","title":"Forum transcript","stmt":"Supports current staffing with more violence-interruption investment."},
 {"pol":"201","topic":"Taxes & budget","val":-1,"src":"questionnaire","date":"2026-04-10","pub":"VoteRight questionnaire","title":"Budget answers","stmt":"Open to a modest property-tax increase if tied to schools."},
 {"pol":"202","topic":"Housing affordability","val":-1,"src":"voting_record_inferred","date":"2023-07-18","pub":"Legistar","title":"Bill 15-23 (Rent Stabilization) · roll call · NO","stmt":"Voted against the rent cap."},
 {"pol":"202","topic":"Housing affordability","val":-1,"src":"campaign_site","date":"2026-02-11","pub":"quintanaforcouncil.example","title":"Housing plan","stmt":"Supply-side zoning reform lowers rents faster than caps."},
 {"pol":"202","topic":"Transit & roads","val":2,"src":"voting_record_inferred","date":"2025-05-15","pub":"Legistar","title":"FY26 budget amendment · roll call · YES","stmt":"Sponsored the amendment expanding Ride On weekend frequency."},
 {"pol":"202","topic":"Public schools","val":1,"src":"campaign_site","date":"2026-02-11","pub":"quintanaforcouncil.example","title":"Schools plan","stmt":"Increase MCPS funding, short of the full request."},
 {"pol":"202","topic":"Climate & environment","val":1,"src":"questionnaire","date":"2026-04-10","pub":"VoteRight questionnaire","title":"Climate answers","stmt":"Backs targets with timeline flexibility for small buildings."},
 {"pol":"202","topic":"Public safety","val":1,"src":"campaign_site","date":"2026-02-11","pub":"quintanaforcouncil.example","title":"Safety plan","stmt":"Add patrol officers in high-incident corridors."},
 {"pol":"202","topic":"Taxes & budget","val":1,"src":"debate_transcript","date":"2026-05-20","pub":"At-large forum","title":"Forum transcript","stmt":"Would not support a property-tax increase this term."},
 {"pol":"203","topic":"Housing affordability","val":1,"src":"questionnaire","date":"2026-04-10","pub":"VoteRight questionnaire","title":"Housing answers","stmt":"Keep the cap while the affordability study runs."},
 {"pol":"203","topic":"Transit & roads","val":0,"src":"debate_transcript","date":"2026-05-20","pub":"At-large forum","title":"Forum transcript","stmt":"More frequency yes, but road maintenance first."},
 {"pol":"203","topic":"Public schools","val":2,"src":"campaign_site","date":"2026-01-15","pub":"okafor2026.example","title":"Platform","stmt":"Full MCPS funding is the centerpiece of the campaign."},
 {"pol":"203","topic":"Public safety","val":2,"src":"campaign_site","date":"2026-01-15","pub":"okafor2026.example","title":"Platform","stmt":"120 additional patrol officers over four years."},
 {"pol":"203","topic":"Taxes & budget","val":0,"src":"questionnaire","date":"2026-04-10","pub":"VoteRight questionnaire","title":"Budget answers","stmt":"Decide on taxes only after a line-by-line review."},
 {"pol":"204","topic":"Housing affordability","val":-2,"src":"campaign_site","date":"2026-02-01","pub":"breuerforcouncil.example","title":"Platform","stmt":"Would repeal the rent cap; calls it a deterrent to construction."},
 {"pol":"204","topic":"Transit & roads","val":-1,"src":"questionnaire","date":"2026-04-10","pub":"VoteRight questionnaire","title":"Transit answers","stmt":"Prioritizes road capacity over bus expansion."},
 {"pol":"204","topic":"Public schools","val":0,"src":"debate_transcript","date":"2026-05-20","pub":"At-large forum","title":"Forum transcript","stmt":"Independent audit before more school funding."},
 {"pol":"204","topic":"Climate & environment","val":-1,"src":"campaign_site","date":"2026-02-01","pub":"breuerforcouncil.example","title":"Platform","stmt":"Compliance costs fall too hard on small property owners."},
 {"pol":"204","topic":"Public safety","val":2,"src":"campaign_site","date":"2026-02-01","pub":"breuerforcouncil.example","title":"Platform","stmt":"Police hiring is the first plank."},
 {"pol":"204","topic":"Taxes & budget","val":2,"src":"campaign_site","date":"2026-02-01","pub":"breuerforcouncil.example","title":"Platform","stmt":"No-new-taxes pledge for the full term."},
 {"pol":"205","topic":"Housing affordability","val":2,"src":"questionnaire","date":"2026-04-10","pub":"VoteRight questionnaire","title":"Housing answers","stmt":"Keep the cap and pair it with a county acquisition fund."},
 {"pol":"205","topic":"Transit & roads","val":2,"src":"campaign_site","date":"2026-03-05","pub":"ramanforall.example","title":"Platform","stmt":"Late-night service countywide as a first-year priority."},
 {"pol":"205","topic":"Public schools","val":1,"src":"questionnaire","date":"2026-04-10","pub":"VoteRight questionnaire","title":"Schools answers","stmt":"Grow MCPS funding toward the full request over two budgets."},
 {"pol":"205","topic":"Climate & environment","val":2,"src":"campaign_site","date":"2026-03-05","pub":"ramanforall.example","title":"Platform","stmt":"Accelerate the fleet-electrification schedule."},
 {"pol":"205","topic":"Public safety","val":-1,"src":"debate_transcript","date":"2026-05-20","pub":"At-large forum","title":"Forum transcript","stmt":"Crisis-response teams over adding patrol officers."},
 {"pol":"205","topic":"Taxes & budget","val":-1,"src":"campaign_site","date":"2026-03-05","pub":"ramanforall.example","title":"Platform","stmt":"Open to a small increase dedicated to transit."},
 {"pol":"206","topic":"Public schools","val":1,"src":"campaign_site","date":"2026-03-01","pub":"quinnindependent.example","title":"Statement","stmt":"Supports increased school funding."},
 {"pol":"207","topic":"Housing affordability","val":2,"src":"campaign_site","date":"2026-02-15","pub":"vasquezforexec.example","title":"Platform","stmt":"Defend the rent cap; expand the acquisition fund."},
 {"pol":"207","topic":"Transit & roads","val":1,"src":"questionnaire","date":"2026-04-10","pub":"VoteRight questionnaire","title":"Transit answers","stmt":"Phased Ride On expansion tied to state matching funds."},
 {"pol":"207","topic":"Public schools","val":2,"src":"debate_transcript","date":"2026-05-22","pub":"Executive debate","title":"Debate transcript","stmt":"Full MCPS request in the first budget."},
 {"pol":"207","topic":"Climate & environment","val":1,"src":"questionnaire","date":"2026-04-10","pub":"VoteRight questionnaire","title":"Climate answers","stmt":"Back the targets; review small-building timelines."},
 {"pol":"207","topic":"Public safety","val":0,"src":"campaign_site","date":"2026-02-15","pub":"vasquezforexec.example","title":"Platform","stmt":"Staffing flat; growth to co-responder teams."},
 {"pol":"207","topic":"Taxes & budget","val":-1,"src":"debate_transcript","date":"2026-05-22","pub":"Executive debate","title":"Debate transcript","stmt":"Won't rule out a property-tax increase for schools."},
 {"pol":"208","topic":"Housing affordability","val":0,"src":"questionnaire","date":"2026-04-10","pub":"VoteRight questionnaire","title":"Housing answers","stmt":"Keep the cap short-term; sunset as supply arrives."},
 {"pol":"208","topic":"Transit & roads","val":2,"src":"campaign_site","date":"2026-01-20","pub":"hollis2026.example","title":"Platform","stmt":"Countywide bus-rapid-transit build-out."},
 {"pol":"208","topic":"Public schools","val":1,"src":"campaign_site","date":"2026-01-20","pub":"hollis2026.example","title":"Platform","stmt":"Grow MCPS within existing revenue."},
 {"pol":"208","topic":"Climate & environment","val":2,"src":"questionnaire","date":"2026-04-10","pub":"VoteRight questionnaire","title":"Climate answers","stmt":"Move the fleet target two years earlier."},
 {"pol":"208","topic":"Public safety","val":1,"src":"debate_transcript","date":"2026-05-22","pub":"Executive debate","title":"Debate transcript","stmt":"Modest patrol growth plus retention bonuses."},
 {"pol":"208","topic":"Taxes & budget","val":0,"src":"debate_transcript","date":"2026-05-22","pub":"Executive debate","title":"Debate transcript","stmt":"No tax position until the FY28 forecast."},
 {"pol":"209","topic":"Housing affordability","val":-2,"src":"campaign_site","date":"2026-02-20","pub":"nakamuraexec.example","title":"Platform","stmt":"Seek repeal of the rent cap in year one."},
 {"pol":"209","topic":"Transit & roads","val":0,"src":"questionnaire","date":"2026-04-10","pub":"VoteRight questionnaire","title":"Transit answers","stmt":"Current service levels; no new transit taxes."},
 {"pol":"209","topic":"Public schools","val":1,"src":"campaign_site","date":"2026-02-20","pub":"nakamuraexec.example","title":"Platform","stmt":"More school funding contingent on an efficiency audit."},
 {"pol":"209","topic":"Climate & environment","val":-1,"src":"questionnaire","date":"2026-04-10","pub":"VoteRight questionnaire","title":"Climate answers","stmt":"Extend compliance deadlines for private buildings."},
 {"pol":"209","topic":"Public safety","val":2,"src":"campaign_site","date":"2026-02-20","pub":"nakamuraexec.example","title":"Platform","stmt":"Largest police hiring plan in the race."},
 {"pol":"209","topic":"Taxes & budget","val":2,"src":"debate_transcript","date":"2026-05-22","pub":"Executive debate","title":"Debate transcript","stmt":"Property-tax cut in the first budget."}
]$J$::jsonb)
LOOP
  SELECT id INTO top FROM topics WHERE name = r->>'topic';
  SELECT id INTO ax FROM topic_axes WHERE topic_id = top;
  INSERT INTO citations (url, archive_url, title, publisher, published_at)
   VALUES ('https://' || (r->>'pub') || '/seed', 'https://web.archive.org/web/20260101000000/' || (r->>'pub'), r->>'title', r->>'pub', (r->>'date')::date)
   RETURNING id INTO cit;
  INSERT INTO politician_positions (politician_id, topic_id, statement, source_type, citation_id, recorded_at)
   VALUES (('00000000-0000-4000-8000-000000000' || (r->>'pol'))::uuid, top, r->>'stmt', r->>'src', cit, (r->>'date')::timestamptz)
   RETURNING id INTO pos;
  INSERT INTO position_codings (position_id, axis_id, value, coding_method, coder_note)
   VALUES (pos, ax, (r->>'val')::int, 'staff', 'Phase 1 seed');
END LOOP;
END $$;

-- ── Transparency: outside money + endorsements (Phase 1 scope, §8.1) ───────
INSERT INTO endorsing_organizations (id, name, org_type) VALUES
 ('00000000-0000-4000-8000-000000000601', 'County Educators Union (fictional)', 'union'),
 ('00000000-0000-4000-8000-000000000602', 'Metro Area Builders Association (fictional)', 'trade_association');
INSERT INTO citations (id, url, archive_url, title, publisher, published_at) VALUES
 ('00000000-0000-4000-8000-000000000801', 'https://educators.example/endorsements', 'https://web.archive.org/web/20260101000000/educators.example', '2026 endorsements', 'educators.example', '2026-05-01'),
 ('00000000-0000-4000-8000-000000000802', 'https://builders.example/endorsements', 'https://web.archive.org/web/20260101000000/builders.example', '2026 endorsements', 'builders.example', '2026-05-05'),
 ('00000000-0000-4000-8000-000000000803', 'https://elections.maryland.gov/filings/example-1', 'https://web.archive.org/web/20260101000000/sbe-filing-1', 'Independent expenditure report (sample)', 'MD SBE filings', '2026-06-01'),
 ('00000000-0000-4000-8000-000000000804', 'https://elections.maryland.gov/filings/example-2', 'https://web.archive.org/web/20260101000000/sbe-filing-2', 'Independent expenditure report (sample)', 'MD SBE filings', '2026-06-10');
INSERT INTO endorsements (organization_id, candidacy_id, endorsed_at, citation_id) VALUES
 ('00000000-0000-4000-8000-000000000601', '00000000-0000-4000-8000-000000000211', '2026-05-01', '00000000-0000-4000-8000-000000000801'),
 ('00000000-0000-4000-8000-000000000601', '00000000-0000-4000-8000-000000000215', '2026-05-01', '00000000-0000-4000-8000-000000000801'),
 ('00000000-0000-4000-8000-000000000602', '00000000-0000-4000-8000-000000000212', '2026-05-05', '00000000-0000-4000-8000-000000000802');
INSERT INTO independent_expenditure_committees (id, name, committee_type, registration_id) VALUES
 ('00000000-0000-4000-8000-000000000701', 'Homes for MoCo PAC (fictional)', 'super_pac', 'SBE-EX-0000');
INSERT INTO independent_expenditures (committee_id, race_id, benefits_politician_id, direction, amount_usd, expenditure_date, purpose, citation_id) VALUES
 ('00000000-0000-4000-8000-000000000701', '00000000-0000-4000-8000-000000000502', '00000000-0000-4000-8000-000000000204', 'supporting', 48000.00, '2026-06-01', 'digital ads', '00000000-0000-4000-8000-000000000803'),
 ('00000000-0000-4000-8000-000000000701', '00000000-0000-4000-8000-000000000502', '00000000-0000-4000-8000-000000000201', 'opposing', 22500.00, '2026-06-10', 'mailers', '00000000-0000-4000-8000-000000000804');

-- ═══════════════════════════ PHASE 2 SEED ═══════════════════════════
-- Promises with append-only histories, integrity flags in three states,
-- and a model-suggested coding queue. All fictional by design (§2.3).

-- ── Promises (Trent ×4, Quintana ×2) ──
DO $$
DECLARE r jsonb; ev jsonb; top uuid; pid uuid; cit uuid;
BEGIN
FOR r IN SELECT * FROM jsonb_array_elements($J$[
 {"pol":"201","topic":"Housing affordability","stmt":"Pass rent stabilization","made":"2022-11-01","status":"kept","hist":[
   {"st":"pending","d":"2022-11-01","note":"Campaign pledge.","pub":"mayatrent.example"},
   {"st":"in_progress","d":"2023-03-14","note":"Co-sponsored Bill 15-23.","pub":"Legistar"},
   {"st":"kept","d":"2023-07-18","note":"Enacted — voted YES on final passage.","pub":"Legistar"}]},
 {"pol":"201","topic":"Housing affordability","stmt":"Office hours in every district, every year","made":"2022-11-01","status":"broken","hist":[
   {"st":"pending","d":"2022-11-01","note":"Campaign pledge.","pub":"mayatrent.example"},
   {"st":"kept","d":"2023-12-15","note":"Held in all seven districts in 2023.","pub":"Council calendar"},
   {"st":"broken","d":"2026-01-10","note":"None held in 2025, per the public calendar. REPLY (right of reply): \"2025 sessions were canceled during the budget emergency; a make-up schedule is posted.\"","pub":"Council calendar"}]},
 {"pol":"201","topic":"Housing affordability","stmt":"Quadruple the housing acquisition fund","made":"2022-11-01","status":"in_progress","hist":[
   {"st":"pending","d":"2022-11-01","note":"Campaign pledge.","pub":"mayatrent.example"},
   {"st":"in_progress","d":"2024-05-20","note":"Fund doubled in the FY25 budget — halfway there.","pub":"Legistar"}]},
 {"pol":"201","topic":"Climate & environment","stmt":"All-electric county vehicle purchases by 2025","made":"2022-11-01","status":"compromised","hist":[
   {"st":"pending","d":"2022-11-01","note":"Campaign pledge.","pub":"mayatrent.example"},
   {"st":"compromised","d":"2025-09-30","note":"60% electric by the deadline; supported a revised 2027 target.","pub":"Legistar"}]},
 {"pol":"202","topic":"Transit & roads","stmt":"Weekend bus frequency on the busiest routes","made":"2022-11-01","status":"kept","hist":[
   {"st":"pending","d":"2022-11-01","note":"Campaign pledge.","pub":"quintanaforcouncil.example"},
   {"st":"kept","d":"2025-05-15","note":"FY26 amendment funded the expansion.","pub":"Legistar"}]},
 {"pol":"202","topic":"Housing affordability","stmt":"Public inventory of county land for affordable housing","made":"2022-11-01","status":"stalled","hist":[
   {"st":"pending","d":"2022-11-01","note":"Campaign pledge.","pub":"quintanaforcouncil.example"},
   {"st":"in_progress","d":"2024-02-01","note":"Pilot list published for two districts.","pub":"Council staff report"},
   {"st":"stalled","d":"2025-06-01","note":"No update in 12+ months.","pub":"Council staff report"}]}
]$J$::jsonb)
LOOP
  SELECT id INTO top FROM topics WHERE name = r->>'topic';
  INSERT INTO citations (url, archive_url, title, publisher, published_at)
   VALUES ('https://' || (r->'hist'->0->>'pub') || '/pledge', 'https://web.archive.org/web/20260101000000/pledge', 'Pledge: ' || (r->>'stmt'), r->'hist'->0->>'pub', (r->>'made')::date)
   RETURNING id INTO cit;
  INSERT INTO promises (politician_id, topic_id, statement, made_at, origin_citation_id, current_status)
   VALUES (('00000000-0000-4000-8000-000000000' || (r->>'pol'))::uuid, top, r->>'stmt', (r->>'made')::date, cit, r->>'status')
   RETURNING id INTO pid;
  FOR ev IN SELECT * FROM jsonb_array_elements(r->'hist') LOOP
    INSERT INTO citations (url, archive_url, title, publisher, published_at)
     VALUES ('https://' || (ev->>'pub') || '/evt', 'https://web.archive.org/web/20260101000000/evt', ev->>'note', ev->>'pub', (ev->>'d')::date)
     RETURNING id INTO cit;
    INSERT INTO promise_status_events (promise_id, status, citation_id, note, recorded_at)
     VALUES (pid, ev->>'st', cit, ev->>'note', (ev->>'d')::timestamptz);
  END LOOP;
END LOOP;
END $$;

-- ── Integrity flags: one OPEN (admin demo), one UPHELD·published, one DISMISSED ──
INSERT INTO citations (id, url, archive_url, title, publisher, published_at) VALUES
 ('00000000-0000-4000-8000-000000000811', 'https://legistar.example/fy27-levy', 'https://web.archive.org/web/20260101000000/fy27', 'FY27 levy adjustment · roll call', 'Legistar', '2026-06-20'),
 ('00000000-0000-4000-8000-000000000812', 'https://mailer-archive.example/breuer-ff', 'https://web.archive.org/web/20260101000000/breuer-ff', 'Mailer scan: "endorsed by county firefighters"', 'VoteRight archive', '2026-05-15'),
 ('00000000-0000-4000-8000-000000000813', 'https://iaff-local.example/endorsements', 'https://web.archive.org/web/20260101000000/iaff', 'Firefighters 2026 endorsement list (Breuer absent)', 'iaff-local.example', '2026-05-01'),
 ('00000000-0000-4000-8000-000000000814', 'https://council-archive.example/2023-hours', 'https://web.archive.org/web/20260101000000/hours', '2023 office-hours calendar archive', 'Council calendar', '2026-04-12');

INSERT INTO integrity_flags (id, politician_id, description, status, published) VALUES
 ('00000000-0000-4000-8000-000000000901', '00000000-0000-4000-8000-000000000202',
  'Stated "no property-tax increase this term" (At-large forum, 2026-05) — voted YES on the FY27 levy adjustment (2026-06).', 'open', FALSE),
 ('00000000-0000-4000-8000-000000000902', '00000000-0000-4000-8000-000000000204',
  'Mailer claims "endorsed by county firefighters" — no such endorsement on file.', 'upheld', FALSE),
 ('00000000-0000-4000-8000-000000000903', '00000000-0000-4000-8000-000000000201',
  'Claimed all 2023 district office hours were held — one district session was unverifiable.', 'dismissed', FALSE);

INSERT INTO integrity_flag_citations (integrity_flag_id, citation_id) VALUES
 ('00000000-0000-4000-8000-000000000902', '00000000-0000-4000-8000-000000000812'),
 ('00000000-0000-4000-8000-000000000902', '00000000-0000-4000-8000-000000000813'),
 ('00000000-0000-4000-8000-000000000903', '00000000-0000-4000-8000-000000000814');

-- Published only after its citations exist: the publish trigger (migration 115)
-- refuses a published flag with no evidence row.
UPDATE integrity_flags SET published = TRUE WHERE id = '00000000-0000-4000-8000-000000000902';

INSERT INTO integrity_flag_status_events (integrity_flag_id, status, citation_id, note, recorded_at) VALUES
 ('00000000-0000-4000-8000-000000000901', 'open', '00000000-0000-4000-8000-000000000811', 'System: voting-record contradiction detected at ingestion.', '2026-07-10'),
 ('00000000-0000-4000-8000-000000000902', 'open', '00000000-0000-4000-8000-000000000812', 'User report with mailer scan.', '2026-05-16'),
 ('00000000-0000-4000-8000-000000000902', 'upheld', '00000000-0000-4000-8000-000000000813', 'Upheld after reply window lapsed with no response. Published with evidence attached.', '2026-06-05'),
 ('00000000-0000-4000-8000-000000000903', 'open', NULL, 'User report: one 2023 session unverifiable.', '2026-04-01'),
 ('00000000-0000-4000-8000-000000000903', 'dismissed', '00000000-0000-4000-8000-000000000814', 'Calendar archive located; claim verified. REPLY: "Thank you for checking the record."', '2026-04-12');

-- ── Coding queue: model-suggested, UNCONFIRMED (usable_for_scoring = FALSE) ──
DO $$
DECLARE r jsonb; top uuid; ax uuid; cit uuid; pos uuid;
BEGIN
FOR r IN SELECT * FROM jsonb_array_elements($J$[
 {"pol":"203","topic":"Climate & environment","val":1,"src":"questionnaire","date":"2026-06-15","pub":"VoteRight questionnaire","title":"Late climate answers","stmt":"We should hit the dates we promised, but small landlords need real help complying."},
 {"pol":"204","topic":"Housing affordability","val":-2,"src":"debate_transcript","date":"2026-06-20","pub":"At-large forum 2","title":"Second forum transcript","stmt":"I would repeal the cap outright — full stop."},
 {"pol":"208","topic":"Transit & roads","val":2,"src":"interview","date":"2026-06-25","pub":"Local radio interview","title":"Transit interview","stmt":"BRT build-out is my first budget priority, and I will fund it in year one."}
]$J$::jsonb)
LOOP
  SELECT id INTO top FROM topics WHERE name = r->>'topic';
  SELECT id INTO ax FROM topic_axes WHERE topic_id = top;
  INSERT INTO citations (url, archive_url, title, publisher, published_at)
   VALUES ('https://' || (r->>'pub') || '/p2', 'https://web.archive.org/web/20260101000000/p2', r->>'title', r->>'pub', (r->>'date')::date)
   RETURNING id INTO cit;
  INSERT INTO politician_positions (politician_id, topic_id, statement, source_type, citation_id, recorded_at)
   VALUES (('00000000-0000-4000-8000-000000000' || (r->>'pol'))::uuid, top, r->>'stmt', r->>'src', cit, (r->>'date')::timestamptz)
   RETURNING id INTO pos;
  INSERT INTO position_codings (position_id, axis_id, value, coding_method, confirmed_by_human, coder_note)
   VALUES (pos, ax, (r->>'val')::int, 'model_suggested', FALSE, 'model suggestion — awaiting human confirmation');
END LOOP;
END $$;

-- ═══════════════════════════ PHASE 3 SEED ═══════════════════════════
-- One live debate thread (past its seconding threshold) and one proposal still
-- gathering seconds. Seed participants are fictional verified residents.

INSERT INTO users (id, auth_id, display_name, residence_jurisdiction_id, verification_tier) VALUES
 ('00000000-0000-4000-8000-000000000a01', 'seed:a01', 'Marcus J.', 'ocd-division/country:us/state:md/county:montgomery', 'address_verified'),
 ('00000000-0000-4000-8000-000000000a02', 'seed:a02', 'Lena P.', 'ocd-division/country:us/state:md/county:montgomery', 'address_verified'),
 ('00000000-0000-4000-8000-000000000a03', 'seed:a03', 'Sofia R.', 'ocd-division/country:us/state:md/county:montgomery', 'address_verified'),
 ('00000000-0000-4000-8000-000000000a04', 'seed:a04', 'Ted W.', 'ocd-division/country:us/state:md/county:montgomery', 'address_verified'),
 ('00000000-0000-4000-8000-000000000a05', 'seed:a05', 'Ana G.', 'ocd-division/country:us/state:md/county:montgomery', 'address_verified');

INSERT INTO issue_proposals (id, created_by_user_id, jurisdiction_id, topic_id, title, body, second_threshold, status) VALUES
 ('00000000-0000-4000-8000-000000000b01', '00000000-0000-4000-8000-000000000a01',
  'ocd-division/country:us/state:md/county:montgomery', '00000000-0000-4000-8000-000000000101',
  'Allow duplexes and triplexes within a half-mile of Metro stations',
  'Amend county zoning so that lots currently restricted to single-family homes within a half-mile of a Metro station may also build duplexes and triplexes, subject to existing height limits.',
  3, 'debating'),
 ('00000000-0000-4000-8000-000000000b02', '00000000-0000-4000-8000-000000000a03',
  'ocd-division/country:us/state:md/county:montgomery', '00000000-0000-4000-8000-000000000101',
  'Extend rent stabilization to buildings completed after 2010',
  'Apply the county rent stabilization law to rental buildings that received their use-and-occupancy permit after 2010, closing the newer-building exemption.',
  3, 'seconding');

INSERT INTO seconds (proposal_id, user_id, verification_tier_at_second) VALUES
 ('00000000-0000-4000-8000-000000000b01', '00000000-0000-4000-8000-000000000a02', 'address_verified'),
 ('00000000-0000-4000-8000-000000000b01', '00000000-0000-4000-8000-000000000a03', 'address_verified'),
 ('00000000-0000-4000-8000-000000000b01', '00000000-0000-4000-8000-000000000a04', 'address_verified'),
 ('00000000-0000-4000-8000-000000000b02', '00000000-0000-4000-8000-000000000a05', 'address_verified');

INSERT INTO forum_threads (id, proposal_id, opened_at, closes_at) VALUES
 ('00000000-0000-4000-8000-000000000c01', '00000000-0000-4000-8000-000000000b01', now() - interval '3 days', now() + interval '7 days');

INSERT INTO arguments (id, thread_id, user_id, side, format, body_text, moderation_status, created_at, agree_count, disagree_count, pass_count) VALUES
 ('00000000-0000-4000-8000-000000000d01', '00000000-0000-4000-8000-000000000c01', '00000000-0000-4000-8000-000000000a01', 'for', 'text',
  'The Planning Board''s own corridor study shows station areas can absorb gentle density without new road load — that''s the whole point of having Metro.', 'approved', now() - interval '3 days', 96, 21, 6),
 ('00000000-0000-4000-8000-000000000d02', '00000000-0000-4000-8000-000000000c01', '00000000-0000-4000-8000-000000000a02', 'for', 'text',
  'I teach at a school two blocks from a station and can''t afford to live within ten miles of it. Housing near transit is who gets to work here.', 'approved', now() - interval '2 days', 71, 15, 4),
 ('00000000-0000-4000-8000-000000000d03', '00000000-0000-4000-8000-000000000c01', '00000000-0000-4000-8000-000000000a03', 'for', 'text',
  'Median first-home prices near stations doubled in a decade while starter-home construction fell to almost nothing.', 'approved', now() - interval '2 days', 41, 12, 3),
 ('00000000-0000-4000-8000-000000000d04', '00000000-0000-4000-8000-000000000c01', '00000000-0000-4000-8000-000000000a04', 'against', 'text',
  'Three of the five school clusters closest to a station are over 120% capacity today. Approve the review money first, then the zoning.', 'approved', now() - interval '1 day', 52, 18, 5),
 ('00000000-0000-4000-8000-000000000d05', '00000000-0000-4000-8000-000000000c01', '00000000-0000-4000-8000-000000000a05', 'neutral_info', 'text',
  'For reference: the current overlay applies to 11 station areas; the Planning Board study covered 8 of them.', 'approved', now() - interval '1 day', 33, 2, 9),
 ('00000000-0000-4000-8000-000000000d06', '00000000-0000-4000-8000-000000000c01', '00000000-0000-4000-8000-000000000a02', 'against', 'text',
  'Property taxes near my station went up 30% already — this will price out the seniors on my street.', 'pending', now() - interval '2 hours', 0, 0, 0);

-- citations on the two evidence-backed arguments
DO $$
DECLARE c1 uuid; c2 uuid; c3 uuid;
BEGIN
  INSERT INTO citations (url, archive_url, title, publisher, published_at)
   VALUES ('https://planning.example/corridor-study', 'https://web.archive.org/web/20260101000000/corridor', 'Corridor capacity study', 'Planning Board', '2025-10-01') RETURNING id INTO c1;
  INSERT INTO citations (url, archive_url, title, publisher, published_at)
   VALUES ('https://census.example/acs-commute', 'https://web.archive.org/web/20260101000000/acs', 'ACS commute data', 'U.S. Census', '2024-09-01') RETURNING id INTO c2;
  INSERT INTO citations (url, archive_url, title, publisher, published_at)
   VALUES ('https://mcps.example/capacity-2026', 'https://web.archive.org/web/20260101000000/mcps', 'School capacity report', 'MCPS', '2026-02-01') RETURNING id INTO c3;
  INSERT INTO argument_citations (argument_id, citation_id) VALUES
   ('00000000-0000-4000-8000-000000000d01', c1),
   ('00000000-0000-4000-8000-000000000d01', c2),
   ('00000000-0000-4000-8000-000000000d04', c3);
END $$;

-- agreement votes (private signals) from seed users
INSERT INTO argument_agreement_votes (argument_id, user_id, response) VALUES
 ('00000000-0000-4000-8000-000000000d01', '00000000-0000-4000-8000-000000000a05', 'agree'),
 ('00000000-0000-4000-8000-000000000d02', '00000000-0000-4000-8000-000000000a05', 'agree'),
 ('00000000-0000-4000-8000-000000000d04', '00000000-0000-4000-8000-000000000a05', 'disagree'),
 ('00000000-0000-4000-8000-000000000d01', '00000000-0000-4000-8000-000000000a04', 'disagree'),
 ('00000000-0000-4000-8000-000000000d03', '00000000-0000-4000-8000-000000000a04', 'pass');

-- one seed user has reported the thread (2026-08-24, migration 093 --
-- replaces the removed call_the_question_votes seed row) -- exercises the
-- admin moderation page's "Reported debate threads" queue against real data.
INSERT INTO thread_reports (thread_id, user_id, reason) VALUES
 ('00000000-0000-4000-8000-000000000c01', '00000000-0000-4000-8000-000000000a01', 'This thread has devolved into personal attacks, not argument.');

-- one resolved claim flag for history (the pending argument's tax claim, author marked as opinion)
INSERT INTO argument_claim_flags (argument_id, claim_text, detection_method, algorithm_version, author_response) VALUES
 ('00000000-0000-4000-8000-000000000d06', 'Property taxes near my station went up 30% already', 'model', 'claims-heuristic-v0.1', 'marked_as_opinion');

-- ═══════════════════════════ PHASE 4 SEED ═══════════════════════════
-- The mandate loop (§7.3, §7.9, §10.1): one OPEN advisory referendum you can
-- vote in today, and one COMPLETED one — certified, published as a mandate,
-- put to every at-large candidacy as a commitment, identities already redacted.

-- ── Open referendum: proposal that finished its debate ──
INSERT INTO issue_proposals (id, created_by_user_id, jurisdiction_id, topic_id, title, body, second_threshold, status) VALUES
 ('00000000-0000-4000-8000-000000000b03', '00000000-0000-4000-8000-000000000a02',
  'ocd-division/country:us/state:md/county:montgomery', '00000000-0000-4000-8000-000000000102',
  'Make Ride On free for students and seniors',
  'Eliminate Ride On fares for riders under 19 and over 65, funded from the existing transit services budget.',
  3, 'referendum');
INSERT INTO seconds (proposal_id, user_id, verification_tier_at_second) VALUES
 ('00000000-0000-4000-8000-000000000b03', '00000000-0000-4000-8000-000000000a01', 'address_verified'),
 ('00000000-0000-4000-8000-000000000b03', '00000000-0000-4000-8000-000000000a04', 'address_verified'),
 ('00000000-0000-4000-8000-000000000b03', '00000000-0000-4000-8000-000000000a05', 'address_verified');
INSERT INTO forum_threads (id, proposal_id, opened_at, closes_at, status, closed_early, closed_early_at) VALUES
 ('00000000-0000-4000-8000-000000000c02', '00000000-0000-4000-8000-000000000b03',
  now() - interval '20 days', now() - interval '6 days', 'closed', TRUE, now() - interval '8 days');

INSERT INTO referenda (id, proposal_id, question_text, opens_at, closes_at, eligibility_jurisdiction_id, status) VALUES
 ('00000000-0000-4000-8000-000000000e01', '00000000-0000-4000-8000-000000000b03',
  'Should Ride On bus service be free for riders under 19 and over 65?',
  now() - interval '2 days', now() + interval '5 days',
  'ocd-division/country:us/state:md/county:montgomery', 'open');

-- Two seed residents have voted; one holds an unredeemed ballot token.
INSERT INTO referendum_ballot_tokens (id, referendum_id, user_id, verification_tier_at_issuance, issued_at, redeemed_at) VALUES
 ('00000000-0000-4000-8000-000000000e11', '00000000-0000-4000-8000-000000000e01', '00000000-0000-4000-8000-000000000a01', 'address_verified', now() - interval '1 day', now() - interval '1 day'),
 ('00000000-0000-4000-8000-000000000e12', '00000000-0000-4000-8000-000000000e01', '00000000-0000-4000-8000-000000000a03', 'address_verified', now() - interval '1 day', now() - interval '20 hours'),
 ('00000000-0000-4000-8000-000000000e13', '00000000-0000-4000-8000-000000000e01', '00000000-0000-4000-8000-000000000a05', 'address_verified', now() - interval '6 hours', NULL);
INSERT INTO referendum_ballots (id, referendum_id, ballot_token_id, choice, cast_at) VALUES
 ('00000000-0000-4000-8000-000000000e31', '00000000-0000-4000-8000-000000000e01', '00000000-0000-4000-8000-000000000e11', 'yes', now() - interval '1 day'),
 ('00000000-0000-4000-8000-000000000e32', '00000000-0000-4000-8000-000000000e01', '00000000-0000-4000-8000-000000000e12', 'yes', now() - interval '20 hours');

-- ── Completed loop: contract-transparency mandate on the at-large Council race ──
INSERT INTO issue_proposals (id, created_by_user_id, jurisdiction_id, topic_id, title, body, second_threshold, status) VALUES
 ('00000000-0000-4000-8000-000000000b04', '00000000-0000-4000-8000-000000000a04',
  'ocd-division/country:us/state:md/county:montgomery', '00000000-0000-4000-8000-000000000106',
  'Publish a quarterly dashboard of county contracts over $250,000',
  'Require a public, searchable quarterly dashboard listing every county contract above $250,000: vendor, amount, purpose, and amendment history.',
  3, 'closed');
INSERT INTO seconds (proposal_id, user_id, verification_tier_at_second) VALUES
 ('00000000-0000-4000-8000-000000000b04', '00000000-0000-4000-8000-000000000a01', 'address_verified'),
 ('00000000-0000-4000-8000-000000000b04', '00000000-0000-4000-8000-000000000a02', 'address_verified'),
 ('00000000-0000-4000-8000-000000000b04', '00000000-0000-4000-8000-000000000a03', 'address_verified');
INSERT INTO forum_threads (id, proposal_id, opened_at, closes_at, status) VALUES
 ('00000000-0000-4000-8000-000000000c03', '00000000-0000-4000-8000-000000000b04',
  now() - interval '90 days', now() - interval '62 days', 'closed');
INSERT INTO referenda (id, proposal_id, question_text, opens_at, closes_at, eligibility_jurisdiction_id, status) VALUES
 ('00000000-0000-4000-8000-000000000e02', '00000000-0000-4000-8000-000000000b04',
  'Should the county publish a quarterly public dashboard of every contract over $250,000?',
  now() - interval '60 days', now() - interval '46 days',
  'ocd-division/country:us/state:md/county:montgomery', 'published');

-- §10.1 end state: identities already severed (user_id NULL). These token/ballot
-- rows are a small trace sample; the certified tally lives on the mandate row.
INSERT INTO referendum_ballot_tokens (id, referendum_id, user_id, verification_tier_at_issuance, issued_at, redeemed_at) VALUES
 ('00000000-0000-4000-8000-000000000e21', '00000000-0000-4000-8000-000000000e02', NULL, 'address_verified', now() - interval '55 days', now() - interval '54 days'),
 ('00000000-0000-4000-8000-000000000e22', '00000000-0000-4000-8000-000000000e02', NULL, 'address_verified', now() - interval '53 days', now() - interval '52 days'),
 ('00000000-0000-4000-8000-000000000e23', '00000000-0000-4000-8000-000000000e02', NULL, 'address_verified', now() - interval '50 days', now() - interval '49 days');
INSERT INTO referendum_ballots (id, referendum_id, ballot_token_id, choice, cast_at) VALUES
 ('00000000-0000-4000-8000-000000000e33', '00000000-0000-4000-8000-000000000e02', '00000000-0000-4000-8000-000000000e21', 'yes', now() - interval '54 days'),
 ('00000000-0000-4000-8000-000000000e34', '00000000-0000-4000-8000-000000000e02', '00000000-0000-4000-8000-000000000e22', 'yes', now() - interval '52 days'),
 ('00000000-0000-4000-8000-000000000e35', '00000000-0000-4000-8000-000000000e02', '00000000-0000-4000-8000-000000000e23', 'no', now() - interval '49 days');

INSERT INTO voter_mandates (id, referendum_id, office_id, mandate_summary, turnout_count, margin_pct,
                            turnout_pct_of_registered, publish_threshold_pct, meets_publish_threshold,
                            overlay_status, published_at) VALUES
 ('00000000-0000-4000-8000-000000000e51', '00000000-0000-4000-8000-000000000e02',
  '00000000-0000-4000-8000-000000000402',
  'Publish a quarterly public dashboard of every county contract over $250,000.',
  41238, 28.40, 6.012, 1.0, TRUE, 'published', now() - interval '40 days');

-- §7.9: every active at-large candidacy answers on the record (or visibly doesn't).
INSERT INTO citations (id, url, archive_url, title, publisher, published_at) VALUES
 ('00000000-0000-4000-8000-000000000e61', 'https://mayatrent.example/transparency', 'https://web.archive.org/web/20260101000000/trent-transparency', 'Transparency plank', 'mayatrent.example', (now() - interval '35 days')::date),
 ('00000000-0000-4000-8000-000000000e62', 'https://quintanaforcouncil.example/mandates', 'https://web.archive.org/web/20260101000000/quintana-mandates', 'Answers to the VoteRight mandate questionnaire', 'quintanaforcouncil.example', (now() - interval '33 days')::date),
 ('00000000-0000-4000-8000-000000000e63', 'https://okafor2026.example/contracts-response', 'https://web.archive.org/web/20260101000000/okafor-contracts', 'On the contract dashboard proposal', 'okafor2026.example', (now() - interval '30 days')::date),
 ('00000000-0000-4000-8000-000000000e64', 'https://ramanforall.example/openbooks', 'https://web.archive.org/web/20260101000000/raman-openbooks', 'Open books commitment', 'ramanforall.example', (now() - interval '28 days')::date);

INSERT INTO mandate_commitments (id, voter_mandate_id, candidacy_id, stance, statement, citation_id, recorded_at) VALUES
 ('00000000-0000-4000-8000-000000000e71', '00000000-0000-4000-8000-000000000e51', '00000000-0000-4000-8000-000000000211',
  'commit', 'I will introduce the dashboard requirement within my first 90 days.', '00000000-0000-4000-8000-000000000e61', now() - interval '35 days'),
 ('00000000-0000-4000-8000-000000000e72', '00000000-0000-4000-8000-000000000e51', '00000000-0000-4000-8000-000000000212',
  'commit', 'Contract transparency is already in my platform — yes, and I will co-sponsor.', '00000000-0000-4000-8000-000000000e62', now() - interval '33 days'),
 ('00000000-0000-4000-8000-000000000e73', '00000000-0000-4000-8000-000000000e51', '00000000-0000-4000-8000-000000000213',
  'decline', 'A new dashboard duplicates the open-data portal; I would fund contract auditors instead.', '00000000-0000-4000-8000-000000000e63', now() - interval '30 days'),
 ('00000000-0000-4000-8000-000000000e74', '00000000-0000-4000-8000-000000000e51', '00000000-0000-4000-8000-000000000214',
  'no_response', NULL, NULL, now() - interval '40 days'),
 ('00000000-0000-4000-8000-000000000e75', '00000000-0000-4000-8000-000000000e51', '00000000-0000-4000-8000-000000000215',
  'commit', 'Yes — and every contract amendment should be published within 30 days.', '00000000-0000-4000-8000-000000000e64', now() - interval '28 days'),
 ('00000000-0000-4000-8000-000000000e76', '00000000-0000-4000-8000-000000000e51', '00000000-0000-4000-8000-000000000216',
  'no_response', NULL, NULL, now() - interval '40 days');

-- ═══════════════════════ PHASE 4b SEED: ACCOUNTABILITY ═══════════════════════
-- Pathways are LEGAL FACTS (§2.1/§2.1.1 — verified against primary sources; the
-- mechanisms and citations below are real). Campaigns and supporters are
-- fictional by design (§2.3), like every politician in this seed.

INSERT INTO accountability_pathways (id, jurisdiction_id, office_id, mechanism_type, is_binding, legal_citation, signature_requirement_note, description) VALUES
 ('00000000-0000-4000-8000-000000000f01', 'ocd-division/country:us/state:md/county:montgomery',
  '00000000-0000-4000-8000-000000000402', 'supermajority_council_removal', TRUE,
  'Montgomery County Charter §118', NULL,
  'A councilmember can be removed only by a 7-of-11 Council vote, after a public hearing, and only on a finding of physical or mental disability preventing service — not for policy disagreement or broken promises. Appealable de novo to the Circuit Court.'),
 ('00000000-0000-4000-8000-000000000f02', 'ocd-division/country:us/state:md/county:montgomery',
  '00000000-0000-4000-8000-000000000402', 'next_election_defeat', TRUE,
  'Md. Election Law — regular county election (2026 general)', NULL,
  'All four at-large Council seats are on the ballot at the regular county election. The ordinary, guaranteed lever — no petition required.'),
 ('00000000-0000-4000-8000-000000000f03', 'ocd-division/country:us/state:md/county:montgomery',
  '00000000-0000-4000-8000-000000000402', 'primary_challenge_support', FALSE,
  'Md. Election Law Title 5 (candidacy filing)', NULL,
  'Organize support for a primary challenger in the next cycle. Not a legal mechanism — ordinary electoral politics, done early.'),
 ('00000000-0000-4000-8000-000000000f04', 'ocd-division/country:us/state:md/county:montgomery',
  '00000000-0000-4000-8000-000000000401', 'no_removal_mechanism_exists', FALSE,
  'Montgomery County Charter (no recall or removal provision for the Executive)', NULL,
  'No mechanism removes a sitting County Executive before the next election, short of criminal conviction. The County''s own 2022 Charter Review Commission considered adding recall and voted against it.'),
 ('00000000-0000-4000-8000-000000000f05', 'ocd-division/country:us/state:md/county:montgomery',
  '00000000-0000-4000-8000-000000000401', 'criminal_referral', TRUE,
  'Md. Constitution (removal upon conviction of certain crimes)', NULL,
  'Conviction of certain crimes triggers removal under the Maryland Constitution — a matter for prosecutors and courts, never for petitions or apps.'),
 ('00000000-0000-4000-8000-000000000f06', 'ocd-division/country:us/state:md/county:montgomery',
  '00000000-0000-4000-8000-000000000401', 'next_election_defeat', TRUE,
  'Md. Election Law — regular county election (2026 general)', NULL,
  'The Executive''s seat is on the ballot at the regular county election (2026: open seat — the incumbent is term-limited).'),
 ('00000000-0000-4000-8000-000000000f07', 'ocd-division/country:us/state:md/county:montgomery',
  NULL, 'charter_amendment_petition', TRUE,
  'Md. Const. Art. XI-A, Sec. 5; Local Government Article',
  '20% of registered voters, or 10,000 signatures, whichever is FEWER (the 2024 term-limit petition qualified with 15,956 certified signatures)',
  'Voters can amend the County Charter directly by petition — the binding path that could, for example, create the recall provision that does not exist today. Used successfully in 2008, 2016, and 2024.');

INSERT INTO accountability_campaigns (id, pathway_id, target_type, politician_id, reform_title, initiated_by_user_id, description, support_count, status, external_petition_status, disclosure_text, created_at) VALUES
 ('00000000-0000-4000-8000-000000000f11', '00000000-0000-4000-8000-000000000f07', 'charter_or_law_change',
  NULL, 'Add a recall provision to the Montgomery County Charter', '00000000-0000-4000-8000-000000000a03',
  'The county has no recall for any office — the Charter Review Commission said no in 2022, but voters never got to. Petition to amend the charter and create one, with clear grounds and thresholds.',
  3, 'gathering_support', 'not_started',
  'This is a citizen-organized campaign on VoteRight — not a legal petition, not an official proceeding, and not affiliated with any election authority. In-app support is not a petition signature and has no legal effect. The underlying mechanism — the voter-initiated charter amendment (Md. Const. Art. XI-A, Sec. 5; Local Government Article) — is a real, binding legal process, but a real signature drive has its own legal form, circulators, and Board of Elections verification, entirely outside this app.',
  now() - interval '12 days'),
 ('00000000-0000-4000-8000-000000000f12', '00000000-0000-4000-8000-000000000f03', 'politician',
  '00000000-0000-4000-8000-000000000201', NULL, '00000000-0000-4000-8000-000000000a04',
  'Councilmember Trent''s district office-hours pledge is marked broken on her public record. Support a primary challenger for the at-large seat in 2026.',
  2, 'gathering_support', 'not_applicable',
  'This is a citizen-organized campaign on VoteRight — not a legal petition, not an official proceeding, and not affiliated with any election authority. In-app support is not a petition signature and has no legal effect. No petition-based recall exists for this office. This campaign organizes voters within the ordinary electoral process (Md. Election Law Title 5 (candidacy filing)); it does not and cannot remove anyone from office.',
  now() - interval '5 days');

INSERT INTO accountability_campaign_supports (campaign_id, user_id, verification_tier_at_support) VALUES
 ('00000000-0000-4000-8000-000000000f11', '00000000-0000-4000-8000-000000000a01', 'address_verified'),
 ('00000000-0000-4000-8000-000000000f11', '00000000-0000-4000-8000-000000000a02', 'address_verified'),
 ('00000000-0000-4000-8000-000000000f11', '00000000-0000-4000-8000-000000000a03', 'address_verified'),
 ('00000000-0000-4000-8000-000000000f12', '00000000-0000-4000-8000-000000000a04', 'address_verified'),
 ('00000000-0000-4000-8000-000000000f12', '00000000-0000-4000-8000-000000000a05', 'address_verified');

-- ═══════════════ JURISDICTION STACK SEED: CITY OF ROCKVILLE ═══════════════
-- First municipal layer for the address-driven resolver: a Rockville address
-- adds these seats on top of the county stack. Office structure is real
-- (Mayor + 6-member Council, at-large, nonpartisan, 4-year terms since the
-- Nov 2023 election; odd-year city elections — next in 2027, so no 2026 race
-- rows, and the ballot honestly says so). Re-verify roster facts at data-ops
-- time (§2 discipline). The officeholder below is fictional by design (§2.3).
INSERT INTO jurisdictions (ocd_id, name, level, parent_ocd_id, registered_voter_count, registered_voter_count_as_of) VALUES
 ('ocd-division/country:us/state:md/place:rockville', 'City of Rockville', 'municipal',
  'ocd-division/country:us/state:md/county:montgomery', NULL, NULL);

INSERT INTO offices (id, jurisdiction_id, title, seat_type, seat_count, term_length_years, is_partisan, is_elected, level) VALUES
 ('00000000-0000-4000-8000-000000000411', 'ocd-division/country:us/state:md/place:rockville', 'Mayor', 'single', 1, 4, FALSE, TRUE, 'municipal'),
 ('00000000-0000-4000-8000-000000000412', 'ocd-division/country:us/state:md/place:rockville', 'City Council', 'at_large', 6, 4, FALSE, TRUE, 'municipal');

INSERT INTO politicians (id, full_name, party, current_office_id, bio) VALUES
 ('00000000-0000-4000-8000-000000000221', 'Alicia Fontaine', NULL, '00000000-0000-4000-8000-000000000411', 'Fictional sample officeholder.');
INSERT INTO office_terms (office_id, politician_id, term_start, how_obtained) VALUES
 ('00000000-0000-4000-8000-000000000411', '00000000-0000-4000-8000-000000000221', '2023-11-20', 'elected');

-- ═══════════════════ PRIVACY (MODPA) SEED: one open request ═══════════════════
INSERT INTO privacy_requests (id, user_id, request_type, details, status, received_at, due_at) VALUES
 ('00000000-0000-4000-8000-000000000fa1', '00000000-0000-4000-8000-000000000a02', 'access',
  'Please send me everything you hold about my participation.', 'received',
  now() - interval '3 days', now() + interval '42 days');

-- ── Demo content is pre-approved ──
-- Since migrations 114 and 116 every new campaign and proposal starts
-- 'pending' (visible to its author only) until a moderator approves it. The
-- fictional demo rows above are approved here so a fresh dev database shows
-- them. The politician-targeted demo campaign gets a (fictional) source first:
-- such a campaign cannot be public without one.
INSERT INTO citations (id, url, title, publisher)
VALUES ('00000000-0000-4000-8000-000000000815', 'https://council-archive.example/2025-hours', 'council-archive.example', 'council-archive.example')
ON CONFLICT (id) DO NOTHING;
INSERT INTO campaign_citations (campaign_id, citation_id)
SELECT c.id, '00000000-0000-4000-8000-000000000815' FROM accountability_campaigns c
 WHERE c.target_type = 'politician'
   AND NOT EXISTS (SELECT 1 FROM campaign_citations cc WHERE cc.campaign_id = c.id);
UPDATE accountability_campaigns SET moderation_status = 'approved', moderated_by = 'seed', moderated_at = now();
UPDATE issue_proposals SET moderation_status = 'approved', moderated_by = 'seed', moderated_at = now();

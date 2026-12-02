import test from "node:test";
import assert from "node:assert/strict";

import {
  buildOutreachTimeline,
  buildLeadEventTimeline,
  getTimelineAlignment,
  getLeadDraftText,
  canTransitionLead,
  getLeadStateBadgeClass,
  LEAD_STATE_FILTERS,
} from "../../src/lib/outreach-helpers.ts";

test("Outreach Leads Timeline: sorts by created_at ASC then id ASC and maps state_change pills and actor alignment", () => {
  const events = [
    {
      id: 240,
      owner_id: "owner-1",
      lead_id: "lead-1",
      actor: "bot",
      event_type: "draft_created",
      from_state: "drafting",
      to_state: "awaiting_approval",
      note: "draft ready (71 words, email)",
      payload: {},
      created_at: "2026-12-02T17:57:21.456159+00:00",
    },
    {
      id: 236,
      owner_id: "owner-1",
      lead_id: "lead-1",
      actor: "bot",
      event_type: "state_change",
      from_state: "discovered",
      to_state: "filtered",
      note: "passed Job Bot filters",
      payload: {},
      created_at: "2026-12-02T17:57:21.456159+00:00",
    },
    {
      id: 241,
      owner_id: "owner-1",
      lead_id: "lead-1",
      actor: "owner",
      event_type: "draft_edited",
      from_state: "awaiting_approval",
      to_state: "awaiting_approval",
      note: "Owner edited draft",
      payload: { approved_text: "Edited outreach note for Mujahid." },
      created_at: "2026-12-02T18:05:00+00:00",
    },
    {
      id: 242,
      owner_id: "owner-1",
      lead_id: "lead-1",
      actor: "sender",
      event_type: "sent",
      from_state: "sending",
      to_state: "sent",
      note: "Email delivered",
      payload: {},
      created_at: "2026-12-02T18:10:00+00:00",
    },
  ];

  // Reuses buildOutreachTimeline via { mode: "lead" }
  const timeline = buildOutreachTimeline(events, { mode: "lead" });
  assert.equal(timeline.length, 4);

  // Tie-break by numeric id when created_at matches
  assert.equal(timeline[0].eventId, 236);
  assert.equal(timeline[0].kind, "state_change");
  assert.equal(timeline[0].alignment, "center");
  assert.ok(timeline[0].text.includes("discovered -> filtered"));

  // Bot message on left
  assert.equal(timeline[1].eventId, 240);
  assert.equal(timeline[1].kind, "message");
  assert.equal(timeline[1].alignment, "left");

  // Owner message on right with edited approved_text
  assert.equal(timeline[2].eventId, 241);
  assert.equal(timeline[2].kind, "message");
  assert.equal(timeline[2].alignment, "right");
  assert.equal(timeline[2].text, "Edited outreach note for Mujahid.");

  // Sender message on left
  assert.equal(timeline[3].eventId, 242);
  assert.equal(timeline[3].kind, "message");
  assert.equal(timeline[3].alignment, "left");
});

test("Outreach Leads Timeline: buildLeadEventTimeline handles empty/null gracefully and shared alignment helper works", () => {
  assert.deepEqual(buildLeadEventTimeline([]), []);
  assert.deepEqual(buildLeadEventTimeline(null), []);
  assert.equal(getTimelineAlignment("owner"), "right");
  assert.equal(getTimelineAlignment("outbound"), "right");
  assert.equal(getTimelineAlignment("bot"), "left");
  assert.equal(getTimelineAlignment("system"), "left");
  assert.equal(getTimelineAlignment("sender"), "left");
  assert.equal(getTimelineAlignment("inbound"), "left");
});

test("Outreach Leads Draft & Transitions: prefers approved_text over draft_text and enforces transition matrix", () => {
  assert.equal(
    getLeadDraftText({ draft_text: "Bot draft", approved_text: null }),
    "Bot draft"
  );
  assert.equal(
    getLeadDraftText({ draft_text: "Bot draft", approved_text: "Owner edited draft" }),
    "Owner edited draft"
  );

  // From awaiting_approval: approve, reject, redraft (drafting) are valid
  assert.equal(canTransitionLead("awaiting_approval", "approved"), true);
  assert.equal(canTransitionLead("awaiting_approval", "rejected"), true);
  assert.equal(canTransitionLead("awaiting_approval", "drafting"), true);
  assert.equal(canTransitionLead("awaiting_approval", "sent"), false);

  // From approved: rejected & awaiting_approval valid; drafting not directly allowed
  assert.equal(canTransitionLead("approved", "rejected"), true);
  assert.equal(canTransitionLead("approved", "drafting"), false);

  // From failed_draft: redraft (drafting) valid
  assert.equal(canTransitionLead("failed_draft", "drafting"), true);

  // Default filter is awaiting_approval first
  assert.equal(LEAD_STATE_FILTERS[0].value, "awaiting_approval");
  assert.ok(getLeadStateBadgeClass("awaiting_approval").includes("amber"));
  assert.ok(getLeadStateBadgeClass("approved").includes("emerald"));
  assert.ok(getLeadStateBadgeClass("rejected").includes("rose"));
});

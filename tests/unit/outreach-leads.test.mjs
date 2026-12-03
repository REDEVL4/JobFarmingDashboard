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
  getResumeFileName,
  classifyResumeStoragePath,
  BOT_LOCAL_RESUME_ERROR,
} from "../../src/lib/outreach-helpers.ts";
import {
  OUTREACH_DOCS_BUCKET,
  resolveOutreachAttachment,
} from "../../src/lib/outreach-storage.ts";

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

test("Outreach Lead Resume Path: extracts last path segment and distinguishes bucket keys vs /workspace/ vs traversal", () => {
  assert.equal(
    getResumeFileName("applications/sqlite_li_448/resume/v1/Govardhan_Resume.pdf"),
    "Govardhan_Resume.pdf"
  );
  assert.equal(
    getResumeFileName("/workspace/outreach-v1/resumes/sai/DotNet_Resume.pdf"),
    "DotNet_Resume.pdf"
  );
  assert.equal(getResumeFileName(null), "Resume");
  assert.equal(getResumeFileName(""), "Resume");

  assert.deepEqual(
    classifyResumeStoragePath("applications/sqlite_li_448/resume/v1/Govardhan_Resume.pdf"),
    {
      kind: "storage_key",
      cleanPath: "applications/sqlite_li_448/resume/v1/Govardhan_Resume.pdf",
    }
  );
  assert.deepEqual(
    classifyResumeStoragePath("/workspace/outreach-v1/resumes/sai/DotNet_Resume.pdf"),
    {
      kind: "local_bot_path",
      cleanPath: "/workspace/outreach-v1/resumes/sai/DotNet_Resume.pdf",
    }
  );
  assert.equal(classifyResumeStoragePath("../secret/file.pdf").kind, "traversal");
  assert.equal(classifyResumeStoragePath("applications/../secret.pdf").kind, "traversal");
  assert.equal(classifyResumeStoragePath("   ").kind, "empty");
  assert.match(BOT_LOCAL_RESUME_ERROR, /jobbot-application-docs/);
});

test("Outreach Storage Resolver: returns signed URL, falls back to blob, or returns not_found", async () => {
  assert.equal(OUTREACH_DOCS_BUCKET, "jobbot-application-docs");

  // 1. Signed URL hit
  let capturedBucket = null;
  const signedClient = {
    storage: {
      from(bucket) {
        capturedBucket = bucket;
        return {
          async createSignedUrl(path) {
            return { data: { signedUrl: `https://example.supabase.co/sign/${path}` }, error: null };
          },
          async download() {
            return { data: null, error: null };
          },
        };
      },
    },
  };
  const res1 = await resolveOutreachAttachment(signedClient, "applications/app-1/resume/v1/Test.pdf");
  assert.equal(capturedBucket, "jobbot-application-docs");
  assert.equal(res1.kind, "signed_url");
  if (res1.kind === "signed_url") {
    assert.equal(res1.fileName, "Test.pdf");
    assert.match(res1.signedUrl, /applications\/app-1\/resume\/v1\/Test\.pdf/);
  }

  // 2. Fallback to download blob
  const blobClient = {
    storage: {
      from() {
        return {
          async createSignedUrl() {
            return { data: null, error: { message: "sign error" } };
          },
          async download() {
            return { data: new Blob(["%PDF-1.4"], { type: "application/pdf" }), error: null };
          },
        };
      },
    },
  };
  const res2 = await resolveOutreachAttachment(blobClient, "applications/app-1/resume/v1/Fallback.pdf");
  assert.equal(res2.kind, "blob");
  assert.equal(res2.fileName, "Fallback.pdf");

  // 3. Not found
  const missingClient = {
    storage: {
      from() {
        return {
          async createSignedUrl() {
            return { data: null, error: { message: "Object not found" } };
          },
          async download() {
            return { data: null, error: { message: "No such file" } };
          },
        };
      },
    },
  };
  const res3 = await resolveOutreachAttachment(missingClient, "applications/app-1/missing.pdf");
  assert.equal(res3.kind, "not_found");
});

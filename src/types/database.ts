/**
 * Database definitions for the Supabase `jobbot` schema.
 * Source of truth: Supabase PostgreSQL database tables in schema `jobbot`.
 */

export interface DbJobOpportunity {
  id: string;
  company: string;
  job_title: string;
  requisition_id?: string | null;
  posting_url?: string | null;
  application_url?: string | null;
  job_description?: string | null;
  jd_ref?: string | null;
  date_posted?: string | null;
  date_discovered: string;
  location?: string | null;
  work_mode?: "remote" | "hybrid" | "onsite" | string | null;
  employment_type?: "full_time" | "contract" | "internship" | string | null;
  hire_type?: string | null;
  salary_text?: string | null;
  fit_score?: number | null;
  fit_explanation?: string | null;
  discovery_source?: string | null;
  processing_status: string;
  external_key: string;
  created_at: string;
  updated_at: string;
}

export interface DbJobApplication {
  id: string;
  opportunity_id?: string;
  company?: string;
  job_title?: string;
  requisition_id?: string | null;
  posting_url?: string | null;
  application_url?: string | null;
  resume_version?: string | null;
  cover_letter_version?: string | null;
  applied_at?: string | null;
  timezone?: string;
  application_status?: string; // 'Applied Confirmed', 'Reported Submitted', 'Submitted Unverified', etc.
  status?: string; // tracker alias
  user_approval_status?: string;
  user_approval_at?: string | null;
  submission_evidence?: string | null;
  confirmation_id?: string | null;
  confirmation_email_ref?: string | null;
  hiring_stage?: string | null; // null, 'Rejected', 'Assessment Requested', 'Interview', 'Offer'
  notes?: string | null;
  verification_status?: string;
  verification_source?: string | null;
  verified_at?: string | null;
  original_tracker_status?: string | null;
  resume_document_id?: string | null;
  cover_letter_document_id?: string | null;
  recruiter_name?: string | null;
  recruiter_email?: string | null;
  score?: number | string | null;
  role?: string;
  source_apply_mode?: string;
  follow_up_at?: string | null;
  timeline_json?: any;
  job?: any;
  jobs?: any;
  created_at: string;
  updated_at: string;

  // Joined opportunity
  job_opportunities?: DbJobOpportunity | null;
}

export interface DbApplicationEvent {
  id: string;
  application_id: string;
  event_type: "status_change" | "submission_confirmation_observed" | "hiring_stage_change" | "recruitment_update" | string;
  previous_status?: string | null;
  new_status?: string | null;
  event_at?: string | null;
  evidence_source?: string | null;
  external_event_id?: string | null;
  actor: string;
  verification_status?: string | null;
  notes?: string | null;
}

export interface DbApplicationDocument {
  id: string;
  application_id?: string | null;
  opportunity_external_key?: string | null;
  doc_type: "resume" | "cover_letter" | "portfolio" | "other" | string;
  storage_path?: string | null;
  original_filename?: string | null;
  content_sha256?: string | null;
  byte_size?: number | null;
  mime_type?: string | null;
  source_local_path?: string | null;
  created_at: string;
  doc_version?: string | null;
  upload_status: string;
  uploaded_at?: string | null;
  upload_verified_at?: string | null;
  master_base_ref?: string | null;
  is_editable_source: boolean;
}

export interface DbRecruitmentReviewItem {
  id: string;
  mailbox: string;
  message_id: string;
  thread_id: string;
  event_at?: string | null;
  reason_code: string;
  proposed_stage?: string | null;
  candidate_applications: any;
  evidence_summary: string;
  state: "open" | "resolved" | "dismissed" | string;
  resolved_application_id?: string | null;
  reviewed_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbOutreachContact {
  id: string;
  owner_id?: string;
  full_name?: string;
  name?: string;
  company?: string | null;
  professional_title?: string | null;
  role?: string | null;
  category?: "recruiter" | "hiring_manager" | "peer" | "founder" | "other" | string;
  contact_type?: "recruiter" | "hiring_manager" | "peer" | "founder" | "other" | string;
  linkedin_url?: string | null;
  team_affiliation?: string | null;
  team_verification?: string | null;
  relevance_score?: number | null;
  score?: number | null;
  technical_overlap?: string | null;
  personalization_context?: string | null;
  connection_note?: string | null;
  follow_up_note?: string | null;
  application_id?: string | null;
  matched_application_id?: string | null;
  opportunity_id?: string | null;
  connection_stage?: string;
  status?: "research" | "draft_pending_approval" | "approved" | "sent" | "connected" | "in_conversation" | "rejected" | "postponed" | string;
  reply_state?: string;
  priority?: "high" | "medium" | "low" | string;
  last_interaction_at?: string | null;
  next_action?: string | null;
  follow_up_at?: string | null;
  notes?: string | null;
  evidence_source?: string | null;
  last_verified_at?: string | null;
  do_not_contact?: boolean;
  created_at: string;
  updated_at: string;
}

export interface DbOutreachProposal {
  id: string;
  owner_id?: string;
  contact_id?: string | null;
  inbound_event_id?: string | null;
  action_type:
    | "connection_request"
    | "message"
    | "follow_up"
    | "comment"
    | "reply"
    | "resume_share"
    | "handoff_to_job_bot"
    | string;
  channel: "gmail" | "linkedin" | string;
  target_name?: string | null;
  target_title?: string | null;
  target_company?: string | null;
  linkedin_url?: string | null;
  email?: string | null;
  signal?: string | null;
  proposed_text: string;
  approved_text?: string | null;
  state:
    | "pending_approval"
    | "approved"
    | "rejected"
    | "queued"
    | "sent"
    | "draft_ready"
    | "failed"
    | string;
  approved_at?: string | null;
  sent_at?: string | null;
  attachment_path?: string | null;
  error?: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbOutreachInteraction {
  id: string;
  owner_id?: string;
  contact_id: string;
  action_id?: string | null;
  revision_id?: string | null;
  event_type: string;
  channel: string;
  direction?: "inbound" | "outbound" | string | null;
  message_summary?: string | null;
  event_at?: string | null;
  verification?: string;
  evidence_source?: string | null;
  evidence_ref?: string | null;
  application_id?: string | null;
  external_key?: string | null;
  created_at: string;
}

export type OutreachLeadState =
  | "discovered"
  | "filtered"
  | "scored"
  | "queued"
  | "drafting"
  | "awaiting_approval"
  | "approved"
  | "sending"
  | "sent"
  | "skipped_duplicate"
  | "skipped_low_score"
  | "skipped_filtered"
  | "skipped_do_not_contact"
  | "rejected"
  | "closed"
  | "failed_draft"
  | "failed_send"
  | string;

export interface DbOutreachLead {
  id: string;
  owner_id: string;
  run_id?: string | null;
  post_url: string;
  source: "linkedin" | "gmail" | "x" | string;
  source_ref?: string | null;
  author_name?: string | null;
  author_profile_url?: string | null;
  author_headline?: string | null;
  author_email?: string | null;
  company?: string | null;
  company_norm?: string | null;
  role_title?: string | null;
  role_title_norm?: string | null;
  location?: string | null;
  post_text?: string | null;
  posted_at?: string | null;
  has_clear_jd: boolean;
  title_family?: "primary" | "secondary" | string | null;
  score?: number | null;
  score_breakdown?: Record<string, any> | null;
  state: OutreachLeadState;
  duplicate_reason?: string | null;
  skip_reason?: string | null;
  draft_channel?: "linkedin_connection_note" | "linkedin_message" | "email" | string | null;
  draft_subject?: string | null;
  draft_text?: string | null;
  approved_text?: string | null;
  resume_path?: string | null;
  resume_note?: string | null;
  jd_summary?: string | null;
  applied_company_flag?: string | null;
  approved_at?: string | null;
  sent_at?: string | null;
  error?: string | null;
  created_at: string;
  updated_at: string;
  last_event_at?: string | null;
  event_count?: number | null;
}

export interface DbOutreachLeadEvent {
  id: number | string;
  owner_id: string;
  lead_id: string;
  run_id?: string | null;
  actor: "bot" | "owner" | "system" | "sender" | string;
  event_type: string;
  from_state?: string | null;
  to_state?: string | null;
  note?: string | null;
  payload: Record<string, any>;
  created_at: string;
}

export interface DbOutreachRun {
  id: string;
  owner_id: string;
  run_key: string;
  trigger: "manual" | "routine" | "test" | string;
  status: "running" | "completed" | "failed" | string;
  queue_floor: number;
  started_at: string;
  finished_at?: string | null;
  source_counts: Record<string, any>;
  state_counts: Record<string, any>;
  cost_usd?: number | null;
  notes?: string | null;
  error?: string | null;
}

export interface DbSyncLogVerificationResults {
  status?: string;
  mailbox?: string;
  run_kind?: string;
  scan_start_at?: string;
  last_gmail_scan_at?: string;
  full_scan_cutoff_at?: string;
  ignored_message_ids?: string[];
  processed_message_ids?: string[];
  unresolved_review_count?: number;
  latest_successful_database_write_at?: string;
  proposed_changes_count?: number;
  dry_run?: boolean;
}

export interface DbSyncLog {
  run_id: string;
  bot_name: string;
  started_at: string;
  completed_at?: string | null;
  created_count: number;
  updated_count: number;
  skipped_count: number;
  errors: any;
  verification_results: DbSyncLogVerificationResults | any;
}

export interface DbMonitorSettings {
  id: string;
  owner_id: string;
  enabled: boolean;
  paused: boolean;
  interval_minutes: number;
  last_run_at?: string | null;
  next_run_at?: string | null;
  ai_dispatch_enabled: boolean;
  updated_at: string;
}

// Compatibility aliases for dashboard view models
export type DbJob = DbJobOpportunity;
export type DbApplication = DbJobApplication;

export interface DbEmailEvent {
  id: string;
  gmail_message_id?: string;
  thread_id?: string | null;
  from_email?: string;
  sender?: string;
  subject: string;
  snippet?: string | null;
  body_excerpt?: string | null;
  received_at?: string;
  receivedAt?: string;
  classification?: "interview" | "rejection" | "assessment" | "offer" | "acknowledgement" | "needs_review" | string;
  confidence?: number | null;
  matched_job_id?: string | null;
  matched_application_id?: string | null;
  action_taken?: string | null;
  actionTaken?: string | null;
  created_at?: string;
  evidence_summary?: string;
  proposed_stage?: string | null;
  candidate_applications?: any[];
  state?: "open" | "resolved" | "ignored" | string;
  reason_code?: string;
}


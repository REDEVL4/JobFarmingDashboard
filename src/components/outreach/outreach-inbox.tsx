"use client";

import React, { useState, useEffect, useRef, useTransition, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Search,
  ExternalLink,
  Linkedin,
  MessageSquare,
  Check,
  X,
  RotateCw,
  ArrowLeft,
  Bot,
  Clock,
  ShieldAlert,
  ShieldCheck,
  Zap,
  Sparkles,
  UserPlus,
  UserCheck,
  FileText,
  Plus,
  Trash2,
  Pencil,
  ChevronDown,
  ChevronUp,
  Send,
  Save,
  Globe,
  Mail,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn, formatDateTime, formatRelativeTime } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import {
  getInteractionStatus,
  buildRegeneratePayload,
  applyRegeneratedProposalText,
  buildOutreachTimeline,
  getLeadDraftText,
  canTransitionLead,
  getLeadStateBadgeClass,
  LEAD_STATE_FILTERS,
  getResumeFileName,
} from "@/lib/outreach-helpers";
import type { DbOutreachContact } from "@/types/database";
import type {
  OutreachConversationItem,
  OutreachInteraction,
  OutreachProposal,
  OutreachLead,
  OutreachLeadEvent,
} from "@/types/dashboard";

interface OutreachInboxProps {
  conversations: OutreachConversationItem[];
  selectedContactId: string | null;
  selectedContact: DbOutreachContact | null;
  initialInteractions: OutreachInteraction[];
  initialProposals: OutreachProposal[];
  initialLeads?: OutreachLead[];
  initialLeadCounts?: Record<string, number>;
  initialSelectedLead?: OutreachLead | null;
  initialLeadEvents?: OutreachLeadEvent[];
  defaultTab?: "leads" | "contacts";
  initialOutreachMode?: "review" | "auto";
  initialAutoConnectionRequests?: boolean;
  initialAutoAcceptConnections?: boolean;
}

function getInitials(name: string): string {
  if (!name) return "?";
  const cleaned = name.replace(/,\s*MBA/i, "").trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const OUTREACH_REGENERATE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL
    ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/outreach-regenerate`
    : "https://mldtysploensrrulchdl.supabase.co/functions/v1/outreach-regenerate";

export function OutreachInbox({
  conversations,
  selectedContactId,
  selectedContact,
  initialInteractions,
  initialProposals,
  initialLeads = [],
  initialLeadCounts = {},
  initialSelectedLead = null,
  initialLeadEvents = [],
  defaultTab,
  initialOutreachMode = "review",
  initialAutoConnectionRequests = false,
  initialAutoAcceptConnections = false,
}: OutreachInboxProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isManualRefreshing, setIsManualRefreshing] = useState(false);
  const isRefreshing = isPending || isManualRefreshing;

  // Inbox mode tab: default to Bot Leads on /outreach, Contacts when a specific contactId route is open
  const [activeTab, setActiveTab] = useState<"leads" | "contacts">(
    defaultTab ?? (selectedContactId ? "contacts" : "leads")
  );

  // Bot Leads state (loaded from jobbot.outreach_leads_list via API, React-state only updates)
  const resolvedInitialLead =
    initialSelectedLead || (initialLeads.length > 0 ? initialLeads[0] : null);
  const [leads, setLeads] = useState<OutreachLead[]>(initialLeads);
  const [leadCounts, setLeadCounts] = useState<Record<string, number>>(initialLeadCounts);
  const [leadStateFilter, setLeadStateFilter] = useState<string>("awaiting_approval");
  const [leadSearchQuery, setLeadSearchQuery] = useState<string>("");
  const [isLoadingLeads, setIsLoadingLeads] = useState<boolean>(false);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(
    resolvedInitialLead?.id || null
  );
  const [selectedLead, setSelectedLead] = useState<OutreachLead | null>(resolvedInitialLead);
  const [leadEvents, setLeadEvents] = useState<OutreachLeadEvent[]>(initialLeadEvents);
  const [isLoadingLeadEvents, setIsLoadingLeadEvents] = useState<boolean>(false);
  const [leadComposerText, setLeadComposerText] = useState<string>(
    getLeadDraftText(resolvedInitialLead)
  );
  const leadComposerTextRef = useRef<string>(getLeadDraftText(resolvedInitialLead));
  const leadSavedTextRef = useRef<string>(getLeadDraftText(resolvedInitialLead));
  const leadTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [isSavingLeadDraft, setIsSavingLeadDraft] = useState<boolean>(false);
  const [isTransitioningLead, setIsTransitioningLead] = useState<boolean>(false);
  const [leadErrorFeedback, setLeadErrorFeedback] = useState<string | null>(null);
  const [leadSuccessFeedback, setLeadSuccessFeedback] = useState<string | null>(null);
  const [showFullPostText, setShowFullPostText] = useState<boolean>(false);

  // Bot Lead Resume Dialog State
  const [resumeDialogOpen, setResumeDialogOpen] = useState<boolean>(false);
  const [resumeDialogLoading, setResumeDialogLoading] = useState<boolean>(false);
  const [resumeDialogFileName, setResumeDialogFileName] = useState<string>("Resume");
  const [resumeDialogPath, setResumeDialogPath] = useState<string | null>(null);
  const [resumeDialogUrl, setResumeDialogUrl] = useState<string | null>(null);
  const [resumeDialogError, setResumeDialogError] = useState<string | null>(null);
  const resumeObjectUrlRef = useRef<string | null>(null);
  const resumeRequestIdRef = useRef<number>(0);

  const revokeResumeObjectUrl = () => {
    if (resumeObjectUrlRef.current) {
      URL.revokeObjectURL(resumeObjectUrlRef.current);
      resumeObjectUrlRef.current = null;
    }
  };

  const closeResumeDialog = () => {
    resumeRequestIdRef.current += 1;
    revokeResumeObjectUrl();
    setResumeDialogOpen(false);
    setResumeDialogLoading(false);
    setResumeDialogUrl(null);
    setResumeDialogError(null);
    setResumeDialogPath(null);
  };

  useEffect(() => {
    return () => {
      revokeResumeObjectUrl();
    };
  }, []);

  const handleOpenLeadResume = async (lead: OutreachLead) => {
    if (!lead.resume_path) return;

    const reqId = resumeRequestIdRef.current + 1;
    resumeRequestIdRef.current = reqId;
    revokeResumeObjectUrl();

    const fileName = getResumeFileName(lead.resume_path);
    setResumeDialogFileName(fileName);
    setResumeDialogPath(null);
    setResumeDialogUrl(null);
    setResumeDialogError(null);
    setResumeDialogLoading(true);
    setResumeDialogOpen(true);

    try {
      const res = await fetch(`/api/outreach/leads/${encodeURIComponent(lead.id)}/resume`, {
        cache: "no-store",
      });

      if (resumeRequestIdRef.current !== reqId) {
        return;
      }

      const contentType = (res.headers.get("content-type") || "").toLowerCase();
      if (res.ok && contentType.includes("application/pdf")) {
        const blob = await res.blob();
        const objectUrl = URL.createObjectURL(blob);
        if (resumeRequestIdRef.current !== reqId) {
          URL.revokeObjectURL(objectUrl);
          return;
        }
        resumeObjectUrlRef.current = objectUrl;
        setResumeDialogUrl(objectUrl);
        setResumeDialogPath(lead.resume_path);
        return;
      }

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setResumeDialogError(json.error || `Failed to load resume (${res.status})`);
        return;
      }

      if (json.signedUrl) {
        setResumeDialogUrl(json.signedUrl);
        setResumeDialogPath(json.path || lead.resume_path);
      } else {
        setResumeDialogError("Resume URL could not be generated.");
      }
    } catch (err: any) {
      if (resumeRequestIdRef.current === reqId) {
        setResumeDialogError(err?.message || "Failed to load resume.");
      }
    } finally {
      if (resumeRequestIdRef.current === reqId) {
        setResumeDialogLoading(false);
      }
    }
  };

  const leadTimelineItems = useMemo(() => {
    return buildOutreachTimeline(leadEvents, { mode: "lead" });
  }, [leadEvents]);

  const filteredLeads = useMemo(() => {
    if (!leadSearchQuery.trim()) return leads;
    const q = leadSearchQuery.toLowerCase();
    return leads.filter(
      (lead) =>
        (lead.author_name && lead.author_name.toLowerCase().includes(q)) ||
        (lead.company && lead.company.toLowerCase().includes(q)) ||
        (lead.role_title && lead.role_title.toLowerCase().includes(q)) ||
        (lead.source && lead.source.toLowerCase().includes(q)) ||
        (lead.location && lead.location.toLowerCase().includes(q)) ||
        (lead.post_url && lead.post_url.toLowerCase().includes(q))
    );
  }, [leads, leadSearchQuery]);

  const syncLeadTextarea = (nextText: string) => {
    setLeadComposerText(nextText);
    leadComposerTextRef.current = nextText;
    leadSavedTextRef.current = nextText;
    if (leadTextareaRef.current) {
      leadTextareaRef.current.value = nextText;
      leadTextareaRef.current.dispatchEvent(new Event("input", { bubbles: true }));
    }
  };

  const fetchLeadDetailsAndEvents = async (leadId: string) => {
    setIsLoadingLeadEvents(true);
    setLeadErrorFeedback(null);
    try {
      const res = await fetch(`/api/outreach/leads/${encodeURIComponent(leadId)}`, {
        cache: "no-store",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || `Failed to load lead (${res.status})`);
      }
      if (json.lead) {
        setSelectedLead(json.lead);
        setLeads((prev) =>
          prev.map((item) => (item.id === json.lead.id ? json.lead : item))
        );
        const draft = getLeadDraftText(json.lead);
        syncLeadTextarea(draft);
      }
      setLeadEvents(Array.isArray(json.events) ? json.events : []);
    } catch (err: any) {
      console.error("[outreach] Failed to load lead events:", err);
      setLeadErrorFeedback(err?.message || "Failed to load lead timeline.");
    } finally {
      setIsLoadingLeadEvents(false);
    }
  };

  const fetchLeadsByState = async (stateFilter: string) => {
    setIsLoadingLeads(true);
    setLeadErrorFeedback(null);
    try {
      const res = await fetch(
        `/api/outreach/leads?state=${encodeURIComponent(stateFilter)}`,
        { cache: "no-store" }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || `Failed to load leads (${res.status})`);
      }
      const nextLeads: OutreachLead[] = Array.isArray(json.data) ? json.data : [];
      setLeads(nextLeads);
      if (json.counts) {
        setLeadCounts(json.counts);
      }
      if (nextLeads.length > 0) {
        const keepSelected = nextLeads.find((l) => l.id === selectedLeadId) || nextLeads[0];
        setSelectedLeadId(keepSelected.id);
        setSelectedLead(keepSelected);
        syncLeadTextarea(getLeadDraftText(keepSelected));
        await fetchLeadDetailsAndEvents(keepSelected.id);
      } else {
        setSelectedLeadId(null);
        setSelectedLead(null);
        setLeadEvents([]);
        syncLeadTextarea("");
      }
    } catch (err: any) {
      console.error("[outreach] Failed to load outreach leads:", err);
      setLeadErrorFeedback(err?.message || "Failed to load bot leads.");
    } finally {
      setIsLoadingLeads(false);
    }
  };

  const handleLeadFilterChange = (nextState: string) => {
    setLeadStateFilter(nextState);
    void fetchLeadsByState(nextState);
  };

  const handleSelectLead = (lead: OutreachLead) => {
    setSelectedLeadId(lead.id);
    setSelectedLead(lead);
    setLeadErrorFeedback(null);
    setLeadSuccessFeedback(null);
    setShowFullPostText(false);
    syncLeadTextarea(getLeadDraftText(lead));
    void fetchLeadDetailsAndEvents(lead.id);
  };

  const handleSaveLeadDraft = async () => {
    if (!selectedLead || isSavingLeadDraft || isTransitioningLead) return;
    setIsSavingLeadDraft(true);
    setLeadErrorFeedback(null);
    setLeadSuccessFeedback(null);

    const textToSave = leadTextareaRef.current
      ? leadTextareaRef.current.value
      : leadComposerTextRef.current;

    try {
      const res = await fetch(`/api/outreach/leads/${encodeURIComponent(selectedLead.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approved_text: textToSave }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || `Failed to save draft (${res.status})`);
      }

      const updatedLead: OutreachLead = json.lead || {
        ...selectedLead,
        approved_text: textToSave,
        updated_at: new Date().toISOString(),
      };
      setSelectedLead(updatedLead);
      setLeads((prev) =>
        prev.map((item) => (item.id === updatedLead.id ? updatedLead : item))
      );
      syncLeadTextarea(getLeadDraftText(updatedLead));

      if (json.event) {
        setLeadEvents((prev) =>
          prev.some((ev) => String(ev.id) === String(json.event.id))
            ? prev
            : [...prev, json.event]
        );
      }
      setLeadSuccessFeedback("Draft saved to approved_text and logged.");
    } catch (err: any) {
      console.error("[outreach] Save lead draft error:", err);
      setLeadErrorFeedback(err?.message || "Failed to save draft.");
    } finally {
      setIsSavingLeadDraft(false);
    }
  };

  const handleTransitionLead = async (
    toState: "approved" | "rejected" | "drafting"
  ) => {
    if (!selectedLead || isTransitioningLead || isSavingLeadDraft) return;
    setIsTransitioningLead(true);
    setLeadErrorFeedback(null);
    setLeadSuccessFeedback(null);

    const currentText = leadTextareaRef.current
      ? leadTextareaRef.current.value
      : leadComposerTextRef.current;

    const noteMap: Record<string, string> = {
      approved: "Approved by owner",
      rejected: "Rejected by owner",
      drafting: "Redraft requested by owner",
    };

    try {
      const res = await fetch(
        `/api/outreach/leads/${encodeURIComponent(selectedLead.id)}/transition`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            to_state: toState,
            event_type: "state_change",
            note: noteMap[toState] || null,
            approved_text: toState === "approved" ? currentText : undefined,
          }),
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || `Transition to ${toState} failed (${res.status})`);
      }

      const prevState = selectedLead.state;
      const updatedLead: OutreachLead = json.lead || {
        ...selectedLead,
        state: toState,
        approved_text: toState === "approved" ? currentText : selectedLead.approved_text,
        updated_at: new Date().toISOString(),
      };

      setSelectedLead(updatedLead);
      setLeads((prev) =>
        prev.map((item) => (item.id === updatedLead.id ? updatedLead : item))
      );

      if (prevState !== updatedLead.state) {
        setLeadCounts((prev) => ({
          ...prev,
          [prevState]: Math.max(0, (prev[prevState] || 1) - 1),
          [updatedLead.state]: (prev[updatedLead.state] || 0) + 1,
        }));
      }

      if (Array.isArray(json.events)) {
        setLeadEvents(json.events);
      } else if (json.event) {
        setLeadEvents((prev) =>
          prev.some((ev) => String(ev.id) === String(json.event.id))
            ? prev
            : [...prev, json.event]
        );
      }

      const nextDraft = getLeadDraftText(updatedLead);
      syncLeadTextarea(nextDraft);

      setLeadSuccessFeedback(
        toState === "approved"
          ? "Lead approved."
          : toState === "rejected"
          ? "Lead rejected."
          : "Lead moved back to drafting for redraft."
      );
    } catch (err: any) {
      console.error("[outreach] Lead transition error:", err);
      setLeadErrorFeedback(err?.message || `Failed to transition lead to ${toState}.`);
    } finally {
      setIsTransitioningLead(false);
    }
  };

  // Load initial selected lead events if rendered without initialLeadEvents (e.g. /outreach/[contactId] switching to Bot Leads)
  const initialLeadEventsLoadedRef = useRef<boolean>(initialLeadEvents.length > 0);
  useEffect(() => {
    if (activeTab !== "leads" || !selectedLeadId || initialLeadEventsLoadedRef.current) {
      return;
    }
    initialLeadEventsLoadedRef.current = true;
    let isMounted = true;
    fetch(`/api/outreach/leads/${encodeURIComponent(selectedLeadId)}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!isMounted || !json) return;
        if (json.lead) {
          setSelectedLead(json.lead);
        }
        if (Array.isArray(json.events)) {
          setLeadEvents(json.events);
        }
      })
      .catch((err) => {
        console.error("[outreach] Initial lead event load failed:", err);
      });
    return () => {
      isMounted = false;
    };
  }, [activeTab, selectedLeadId]);

  const [searchQuery, setSearchQuery] = useState("");
  const [proposals, setProposals] = useState<OutreachProposal[]>(initialProposals);
  const [interactions, setInteractions] = useState<OutreachInteraction[]>(initialInteractions);

  // Timeline with deletion marker notes hidden and deleted proposals mapped to original slot
  const timelineInteractions = useMemo(() => {
    return buildOutreachTimeline(interactions, proposals);
  }, [interactions, proposals]);

  // Outreach mode state ("review" | "auto")
  const [outreachMode, setOutreachMode] = useState<"review" | "auto">(initialOutreachMode);
  const [isUpdatingMode, setIsUpdatingMode] = useState(false);

  // Auto connection requests toggle state
  const [autoConnectionRequests, setAutoConnectionRequests] = useState<boolean>(initialAutoConnectionRequests);
  const [isUpdatingConn, setIsUpdatingConn] = useState(false);

  // Auto-accept connection requests toggle state
  const [autoAcceptConnections, setAutoAcceptConnections] = useState<boolean>(initialAutoAcceptConnections);
  const [isUpdatingAccept, setIsUpdatingAccept] = useState(false);

  // Live Fetch Messages State
  const [isFetchingLive, setIsFetchingLive] = useState(false);
  const [liveFetchFeedback, setLiveFetchFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const liveFetchTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Active proposal in pending_approval (or approved_for_send)
  const activeProposal = useMemo(() => {
    const list = selectedContactId
      ? proposals.filter((p) => p.contact_id === selectedContactId)
      : proposals;
    return (
      list.find((p) => p.state === "pending_approval") ||
      list.find((p) => p.state === "approved_for_send") ||
      null
    );
  }, [proposals, selectedContactId]);

  const [composerText, setComposerText] = useState(
    activeProposal?.approved_text || activeProposal?.proposed_text || ""
  );
  const composerTextRef = useRef<string>(
    activeProposal?.approved_text || activeProposal?.proposed_text || ""
  );
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    composerTextRef.current = composerText;
  }, [composerText]);

  const [isResolving, setIsResolving] = useState(false);
  const [justApproved, setJustApproved] = useState(
    activeProposal?.state === "approved_for_send"
  );
  const [errorFeedback, setErrorFeedback] = useState<string | null>(null);

  // Rewrite & Customize State
  const [customizeInstruction, setCustomizeInstruction] = useState("");
  const [isRewriting, setIsRewriting] = useState(false);
  const pollTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Refs to preserve user edits during refreshes
  const savedProposalTextRef = useRef<string>(
    activeProposal?.approved_text || activeProposal?.proposed_text || ""
  );
  const prevContactIdRef = useRef<string | null>(selectedContactId);
  const prevProposalIdRef = useRef<string | null>(activeProposal?.id || null);

  // Requirement 1: Expanded interactions for deleted / edited messages
  const [expandedInteractions, setExpandedInteractions] = useState<Record<string, boolean>>({});

  const toggleInteractionExpanded = (interactionId: string) => {
    setExpandedInteractions((prev) => {
      const isCurrentlyExpanded = Boolean(prev[interactionId]);
      if (isCurrentlyExpanded) {
        return {};
      }
      return { [interactionId]: true };
    });
  };

  // Requirement 2: Bot-driven New message drafting state
  const [isDraftingNewMessage, setIsDraftingNewMessage] = useState(false);
  const proposalsRef = useRef<OutreachProposal[]>(proposals);
  useEffect(() => {
    proposalsRef.current = proposals;
  }, [proposals]);

  // Cleanup polling interval on unmount
  useEffect(() => {
    return () => {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      if (liveFetchTimerRef.current) {
        clearInterval(liveFetchTimerRef.current);
        liveFetchTimerRef.current = null;
      }
    };
  }, []);

  // Load existing pending draft into composer on open if not already loaded (no new proposal)
  useEffect(() => {
    if (!selectedContactId) return;

    let isCurrent = true;

    // Check if proposals already has a pending_approval proposal for this contact
    const existingPending = proposalsRef.current.find(
      (p) => p.contact_id === selectedContactId && p.state === "pending_approval"
    );

    if (existingPending) {
      const existingText = existingPending.approved_text || existingPending.proposed_text || "";
      if (composerTextRef.current !== existingText) {
        setComposerText(existingText);
        composerTextRef.current = existingText;
        savedProposalTextRef.current = existingText;
        if (textareaRef.current) {
          textareaRef.current.value = existingText;
          textareaRef.current.dispatchEvent(new Event("input", { bubbles: true }));
        }
      }
      return;
    }

    // If not found in local proposals state, query Supabase / API
    const loadPendingDraft = async () => {
      try {
        let pendingRow: OutreachProposal | null = null;
        try {
          const supabase = createClient();
          const { data, error } = await supabase
            .from("jf_outreach_proposals")
            .select("id, contact_id, proposed_text, approved_text, action_type, channel, state, created_at, updated_at")
            .eq("contact_id", selectedContactId)
            .eq("state", "pending_approval")
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          if (!error && data) {
            pendingRow = data as OutreachProposal;
          }
        } catch {
          // ignore
        }

        if (isCurrent && pendingRow) {
          setProposals((prev) => {
            if (prev.some((p) => p.id === pendingRow!.id)) return prev;
            return [pendingRow!, ...prev];
          });
          const textToLoad = pendingRow.approved_text || pendingRow.proposed_text || "";
          setComposerText(textToLoad);
          composerTextRef.current = textToLoad;
          savedProposalTextRef.current = textToLoad;
          if (textareaRef.current) {
            textareaRef.current.value = textToLoad;
            textareaRef.current.dispatchEvent(new Event("input", { bubbles: true }));
          }
        }
      } catch (err) {
        console.warn("[outreach] Error loading pending draft on open:", err);
      }
    };

    loadPendingDraft();

    return () => {
      isCurrent = false;
    };
  }, [selectedContactId]);

  // Sync state when selected contact or proposals change from server
  useEffect(() => {
    // If currently drafting or polling, do not let server props clobber the active draft or cancel polling!
    if (isDraftingNewMessage || isRewriting) return;

    setProposals(initialProposals);
    setInteractions(initialInteractions);

    const curr = initialProposals.find(
      (p) => p.state === "pending_approval" || p.state === "approved_for_send"
    );
    const newSavedText = curr?.approved_text || curr?.proposed_text || "";
    const isDifferentContact = selectedContactId !== prevContactIdRef.current;
    const isDifferentProposal = (curr?.id || null) !== prevProposalIdRef.current;

    setJustApproved(curr?.state === "approved_for_send");
    setErrorFeedback(null);

    if (isDifferentContact || isDifferentProposal) {
      // Switched contact or proposal: cancel any active rewriting poll
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      setIsRewriting(false);
      setIsDraftingNewMessage(false);

      // Switched contact or proposal: load the new proposal text
      setComposerText(newSavedText);
      composerTextRef.current = newSavedText;
      savedProposalTextRef.current = newSavedText;
      if (textareaRef.current) {
        textareaRef.current.value = newSavedText;
        textareaRef.current.dispatchEvent(new Event("input", { bubbles: true }));
      }
      prevContactIdRef.current = selectedContactId;
      prevProposalIdRef.current = curr?.id || null;
    } else {
      // Same contact and proposal on server refresh:
      // Do not clear the composer if the user has edited the draft text and it differs from the saved proposal text
      setComposerText((prevText) => {
        const userHasEdited =
          prevText !== savedProposalTextRef.current && prevText !== newSavedText;
        if (userHasEdited) {
          return prevText; // Preserve user's edited draft
        }
        return newSavedText;
      });
      savedProposalTextRef.current = newSavedText;
    }
  }, [selectedContactId, initialProposals, initialInteractions, isDraftingNewMessage, isRewriting]);

  // Manual refresh button click handler
  const handleManualRefresh = () => {
    if (isRefreshing) return;
    setIsManualRefreshing(true);
    startTransition(() => {
      router.refresh();
    });
    // Ensure smooth spin feedback for at least 600ms
    setTimeout(() => {
      setIsManualRefreshing(false);
    }, 600);
  };

  // Read current settings directly from rpc jf_outreach_settings on mount
  useEffect(() => {
    let isMounted = true;
    async function loadSettingsFromRpc() {
      try {
        const supabase = createClient();
        const { data, error } = await supabase.rpc("jf_outreach_settings");
        if (!error && data && isMounted) {
          const row = Array.isArray(data) ? data[0] : data;
          if (row) {
            if (row.outreach_mode) {
              setOutreachMode(row.outreach_mode === "auto" ? "auto" : "review");
            }
            if (typeof row.auto_connection_requests === "boolean") {
              setAutoConnectionRequests(row.auto_connection_requests);
            }
            if (typeof row.auto_accept_connections === "boolean") {
              setAutoAcceptConnections(row.auto_accept_connections);
            }
          }
        }
      } catch (err) {
        console.error("Failed to read rpc jf_outreach_settings:", err);
      }
    }
    loadSettingsFromRpc();
    return () => {
      isMounted = false;
    };
  }, []);

  // Sync outreach settings if props update
  useEffect(() => {
    setOutreachMode(initialOutreachMode);
  }, [initialOutreachMode]);

  useEffect(() => {
    setAutoConnectionRequests(initialAutoConnectionRequests);
  }, [initialAutoConnectionRequests]);

  useEffect(() => {
    setAutoAcceptConnections(initialAutoAcceptConnections);
  }, [initialAutoAcceptConnections]);

  const handleModeChange = async (newMode: "review" | "auto") => {
    if (newMode === outreachMode || isUpdatingMode) return;
    const previousMode = outreachMode;
    setOutreachMode(newMode);
    setIsUpdatingMode(true);

    try {
      const supabase = createClient();
      const { error: rpcError } = await supabase.rpc("set_outreach_mode", {
        p_mode: newMode,
      });

      if (rpcError) {
        console.warn("Browser RPC set_outreach_mode warning, falling back to server API:", rpcError);
        const res = await fetch("/api/outreach/mode", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: newMode }),
        });
        if (!res.ok) {
          const json = await res.json().catch(() => ({}));
          throw new Error(json.error || "Failed to update outreach mode");
        }
      }
    } catch (err: any) {
      console.error("Failed to switch outreach mode:", err);
      setOutreachMode(previousMode);
    } finally {
      setIsUpdatingMode(false);
    }
  };

  const handleToggleAutoConnectionRequests = async (newValue: boolean) => {
    if (outreachMode === "review" || isUpdatingConn) return;
    const previousValue = autoConnectionRequests;
    setAutoConnectionRequests(newValue);
    setIsUpdatingConn(true);

    try {
      const supabase = createClient();
      const { error: rpcError } = await supabase.rpc("jf_set_auto_connection_requests", {
        p_enabled: newValue,
      });

      if (rpcError) {
        console.warn("Browser RPC jf_set_auto_connection_requests warning, falling back to server API:", rpcError);
        const res = await fetch("/api/outreach/settings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ auto_connection_requests: newValue }),
        });
        if (!res.ok) {
          const json = await res.json().catch(() => ({}));
          throw new Error(json.error || "Failed to update auto connection requests");
        }
      }
    } catch (err: any) {
      console.error("Failed to update auto connection requests:", err);
      setAutoConnectionRequests(previousValue);
    } finally {
      setIsUpdatingConn(false);
    }
  };

  const handleToggleAutoAcceptConnections = async (newValue: boolean) => {
    if (isUpdatingAccept) return;
    const previousValue = autoAcceptConnections;
    setAutoAcceptConnections(newValue);
    setIsUpdatingAccept(true);

    try {
      const supabase = createClient();
      const { error: rpcError } = await supabase.rpc("jf_set_auto_accept_connections", {
        p_enabled: newValue,
      });

      if (rpcError) {
        console.warn("Browser RPC jf_set_auto_accept_connections warning, falling back to server API:", rpcError);
        const res = await fetch("/api/outreach/settings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ auto_accept_connections: newValue }),
        });
        if (!res.ok) {
          const json = await res.json().catch(() => ({}));
          throw new Error(json.error || "Failed to update auto-accept connections");
        }
      }
    } catch (err: any) {
      console.error("Failed to update auto-accept connections:", err);
      setAutoAcceptConnections(previousValue);
    } finally {
      setIsUpdatingAccept(false);
    }
  };

  const handleFetchLiveMessages = async () => {
    if (isFetchingLive) return;

    if (liveFetchTimerRef.current) {
      clearInterval(liveFetchTimerRef.current);
      liveFetchTimerRef.current = null;
    }

    setIsFetchingLive(true);
    setLiveFetchFeedback(null);

    try {
      const supabase = createClient();
      let resData: any = null;

      const { data: rpcData, error: rpcError } = await supabase.rpc(
        "jf_request_linkedin_live_fetch"
      );

      if (rpcError) {
        console.warn(
          "Browser RPC jf_request_linkedin_live_fetch warning, falling back to server API:",
          rpcError
        );
        const apiRes = await fetch("/api/outreach/live-fetch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        });
        const json = await apiRes.json().catch(() => ({}));
        if (!apiRes.ok || !json.data) {
          throw new Error(json.error || rpcError.message || "Failed to start live fetch");
        }
        resData = json.data;
      } else {
        resData = rpcData;
      }

      if (resData?.ok === false) {
        throw new Error(resData.error || "Failed to start live fetch");
      }

      const fetchId = resData?.fetch_id;
      if (!fetchId) {
        throw new Error("No fetch_id returned from live fetch request");
      }

      // If already_running is true, poll that fetch_id. Do not start a second one.
      const pollStatus = async () => {
        try {
          let status: any = null;
          const { data: sData, error: sError } = await supabase.rpc(
            "jf_linkedin_live_fetch_status",
            { p_fetch_id: fetchId }
          );

          if (sError) {
            const apiRes = await fetch(
              `/api/outreach/live-fetch?fetch_id=${encodeURIComponent(fetchId)}`
            );
            const json = await apiRes.json().catch(() => ({}));
            if (apiRes.ok && json.data) {
              status = json.data;
            } else {
              console.warn("Poll status check failed:", sError.message);
              return;
            }
          } else {
            status = sData;
          }

          if (!status) return;

          if (status.state === "done") {
            if (liveFetchTimerRef.current) {
              clearInterval(liveFetchTimerRef.current);
              liveFetchTimerRef.current = null;
            }
            setIsFetchingLive(false);
            const nNew = status.messages_new ?? 0;
            const mHad = status.messages_duplicate ?? 0;
            setLiveFetchFeedback({
              type: "success",
              text: `Fetched. ${nNew} new, ${mHad} already had.`,
            });
            startTransition(() => {
              router.refresh();
            });
          } else if (status.state === "failed") {
            if (liveFetchTimerRef.current) {
              clearInterval(liveFetchTimerRef.current);
              liveFetchTimerRef.current = null;
            }
            setIsFetchingLive(false);
            setLiveFetchFeedback({
              type: "error",
              text: status.error || "Fetch failed",
            });
          }
        } catch (pollErr: any) {
          console.error("Live fetch polling error:", pollErr);
        }
      };

      liveFetchTimerRef.current = setInterval(pollStatus, 5000);
      pollStatus();
    } catch (err: any) {
      console.error("Failed to request live fetch:", err);
      setIsFetchingLive(false);
      setLiveFetchFeedback({
        type: "error",
        text: err?.message || "Failed to start live fetch",
      });
    }
  };

  // Filter conversations based on search
  const filteredConversations = conversations.filter((conv) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      conv.full_name.toLowerCase().includes(q) ||
      (conv.company && conv.company.toLowerCase().includes(q)) ||
      (conv.professional_title && conv.professional_title.toLowerCase().includes(q)) ||
      (conv.last_message_preview && conv.last_message_preview.toLowerCase().includes(q))
    );
  });

  const handleApproveProposal = async () => {
    if (!activeProposal) return;
    setIsResolving(true);
    setErrorFeedback(null);

    try {
      const res = await fetch("/api/outreach/proposals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: activeProposal.id,
          action: "approve",
          approved_text: composerText,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Failed to approve proposal");
      }

      setJustApproved(true);
      setProposals((prev) =>
        prev.map((p) =>
          p.id === activeProposal.id
            ? {
                ...p,
                state: "approved_for_send",
                approved_text: composerText,
                approved_at: new Date().toISOString(),
              }
            : p
        )
      );
    } catch (err: any) {
      console.error("Approve proposal error:", err);
      setErrorFeedback(err.message || "Failed to approve draft");
    } finally {
      setIsResolving(false);
    }
  };

  const handleRejectProposal = async () => {
    if (!activeProposal) return;
    setIsResolving(true);
    setErrorFeedback(null);

    try {
      const res = await fetch("/api/outreach/proposals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: activeProposal.id,
          action: "reject",
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Failed to reject proposal");
      }

      setProposals((prev) => prev.filter((p) => p.id !== activeProposal.id));
      setComposerText("");
      setJustApproved(false);
    } catch (err: any) {
      console.error("Reject proposal error:", err);
      setErrorFeedback(err.message || "Failed to reject draft");
    } finally {
      setIsResolving(false);
    }
  };

  /**
   * Helper to poll a proposal every 3 seconds until proposed_text updates or 45s pass or unmount.
   * Requirement 1: Immediately set local state to "Drafting…" and disable the buttons.
   * Requirement 2: Start a client-side poll (setInterval every 3 seconds):
   *   - Fetch only the proposal row by id (proposed_text, updated_at).
   *   - When proposed_text differs from the current textarea value:
   *     - Set the textarea value (or the React state that controls it) to the new proposed_text.
   *     - Clear the "Drafting…" state.
   *     - Stop the interval.
   *   - Do this by updating the controlled component state or by setting the DOM node value + dispatching an input event. Do not remount the page.
   * Requirement 3: Stop the poll after 45 seconds or on component unmount.
   * Requirement 4: Do not call router.refresh() or any full-page reload to show the new text.
   */
  const startProposalPolling = (proposalId: string) => {
    const startTime = Date.now();
    const MAX_DURATION_MS = 45000; // Stop polling after 45 seconds
    const POLL_INTERVAL_MS = 3000; // Poll every 3 seconds

    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }

    setIsDraftingNewMessage(true);
    setIsRewriting(true);

    const checkProposal = async () => {
      const elapsed = Date.now() - startTime;
      if (elapsed >= MAX_DURATION_MS) {
        if (pollTimerRef.current) {
          clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
        setIsDraftingNewMessage(false);
        setIsRewriting(false);
        return;
      }

      try {
        let row: { id: string; proposed_text?: string | null; updated_at?: string | null } | null = null;

        // 1. Fetch only the proposal row by id (proposed_text, updated_at) from Supabase
        try {
          const supabase = createClient();
          const { data, error } = await supabase
            .from("jf_outreach_proposals")
            .select("id, proposed_text, updated_at")
            .eq("id", proposalId)
            .maybeSingle();

          if (!error && data) {
            row = data;
          }
        } catch {
          // Fallback to API if client query fails
        }

        // 2. Fallback to server API endpoint with cache-control no-store
        if (!row) {
          const pollRes = await fetch(
            `/api/outreach/proposals?id=${encodeURIComponent(proposalId)}&t=${Date.now()}`,
            { cache: "no-store" }
          );
          if (pollRes.ok) {
            const pollJson = await pollRes.json();
            row = pollJson.data;
          }
        }

        if (row && typeof row.proposed_text === "string") {
          const newText = row.proposed_text;
          const currentTextareaVal = textareaRef.current
            ? textareaRef.current.value
            : (composerTextRef.current || "");

          // When proposed_text differs from the current textarea value:
          if (newText.trim() && newText !== currentTextareaVal) {
            if (pollTimerRef.current) {
              clearInterval(pollTimerRef.current);
              pollTimerRef.current = null;
            }

            // Set the controlled component state
            setComposerText(newText);
            composerTextRef.current = newText;
            savedProposalTextRef.current = newText;

            // Set the DOM node value directly + dispatch input event
            if (textareaRef.current) {
              textareaRef.current.value = newText;
              textareaRef.current.dispatchEvent(new Event("input", { bubbles: true }));
            }

            // Update proposals in local state without remounting the page
            setProposals((prev) =>
              prev.map((p) =>
                p.id === proposalId
                  ? { ...p, proposed_text: newText, state: "pending_approval" }
                  : p
              )
            );

            // Clear the "Drafting…" state
            setIsDraftingNewMessage(false);
            setIsRewriting(false);

            // Stop the poll (already cleared pollTimerRef.current)
          }
        }
      } catch (pollErr) {
        console.error("[outreach] Polling check failed:", pollErr);
      }
    };

    pollTimerRef.current = setInterval(checkProposal, POLL_INTERVAL_MS);
  };

  /**
   * Helper to trigger draft generation via /api/outreach/draft then poll for updates.
   * Requirement 1: After calling regenerate (or New message), do not stop at the 200 response.
   * Requirement 2: Immediately start polling the proposal by id every 3 seconds.
   */
  const triggerProposalGeneration = async (proposalId: string) => {
    // 1. Set the textarea placeholder to "Drafting…" and disable the buttons
    setIsDraftingNewMessage(true);
    setIsRewriting(true);
    setErrorFeedback(null);
    setComposerText("");
    composerTextRef.current = "";
    if (textareaRef.current) {
      textareaRef.current.value = "";
    }

    // 2. Immediately start polling the proposal by id every 3 seconds
    startProposalPolling(proposalId);

    try {
      const draftRes = await fetch("/api/outreach/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          proposal_id: proposalId,
          instruction: customizeInstruction || undefined,
          contact_id: selectedContact?.id,
          thread: timelineInteractions.map((int: OutreachInteraction) => ({
            direction: int.direction,
            event_type: int.event_type,
            message_summary: int.message_summary,
            event_at: int.event_at || int.created_at,
          })),
        }),
      });

      if (!draftRes.ok) {
        if (pollTimerRef.current) {
          clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
        const draftErr = await draftRes.json().catch(() => ({}));
        const statusMsg =
          draftRes.status === 404
            ? "Proposal not found (404). Please click Regenerate to retry."
            : draftRes.status === 409
            ? "Proposal is not pending approval (409)."
            : draftRes.status === 400
            ? "Bad Request (400): Missing proposal id."
            : draftErr.error || `Bot failed to initiate draft (${draftRes.status})`;
        setErrorFeedback(statusMsg);
        setIsDraftingNewMessage(false);
        setIsRewriting(false);
        return;
      }

      // If draft returned text immediately, update composer without waiting for poll
      const draftJson = await draftRes.json().catch(() => ({}));
      if (draftJson.data && draftJson.data.proposed_text) {
        const syncText = draftJson.data.proposed_text;
        const currentVal = textareaRef.current ? textareaRef.current.value : (composerTextRef.current || "");
        if (syncText.trim() && syncText !== currentVal) {
          if (pollTimerRef.current) {
            clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
          }
          setComposerText(syncText);
          composerTextRef.current = syncText;
          savedProposalTextRef.current = syncText;
          if (textareaRef.current) {
            textareaRef.current.value = syncText;
            textareaRef.current.dispatchEvent(new Event("input", { bubbles: true }));
          }
          setProposals((prev) =>
            prev.map((p) =>
              p.id === proposalId
                ? { ...p, proposed_text: syncText, state: "pending_approval" }
                : p
            )
          );
          setIsDraftingNewMessage(false);
          setIsRewriting(false);
        }
      }
    } catch (err: any) {
      console.error("[outreach] Draft generation trigger error:", err);
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      setErrorFeedback(err?.message || "Failed to initiate draft generation");
      setIsDraftingNewMessage(false);
      setIsRewriting(false);
    }
  };

  const handleNewMessageDraft = async () => {
    if (!selectedContact || isDraftingNewMessage || isRewriting || isResolving) return;

    // Immediately set local state to "Drafting…" and disable the buttons
    setIsDraftingNewMessage(true);
    setIsRewriting(true);
    setErrorFeedback(null);
    setComposerText("");
    composerTextRef.current = "";
    if (textareaRef.current) {
      textareaRef.current.value = "";
    }

    try {
      // 1. Create or use the existing pending proposal id
      let pendingProposal = proposalsRef.current.find(
        (p) => p.contact_id === selectedContact.id && p.state === "pending_approval"
      );

      if (!pendingProposal) {
        // Also check Supabase / API before inserting to avoid duplicates
        try {
          const supabase = createClient();
          const { data } = await supabase
            .from("jf_outreach_proposals")
            .select("id, contact_id, proposed_text, approved_text, action_type, channel, state, created_at, updated_at")
            .eq("contact_id", selectedContact.id)
            .eq("state", "pending_approval")
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          if (data) {
            pendingProposal = data as OutreachProposal;
            setProposals((prev) => [pendingProposal!, ...prev.filter((p) => p.id !== pendingProposal!.id)]);
          }
        } catch {
          // ignore
        }
      }

      let targetProposalId: string;

      if (pendingProposal) {
        targetProposalId = pendingProposal.id;
        setJustApproved(false);
      } else {
        // Insert a real outreach_proposal
        const createRes = await fetch("/api/outreach/proposals", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "create",
            contact_id: selectedContact.id,
            action_type: "message",
            channel: "linkedin",
            proposed_text: "",
          }),
        });

        const createJson = await createRes.json().catch(() => ({}));
        if (!createRes.ok || !createJson.data) {
          throw new Error(createJson.error || "Failed to create new outreach proposal");
        }

        const createdProposal = createJson.data as OutreachProposal;
        targetProposalId = createdProposal.id;
        setProposals((prev) => [createdProposal, ...prev.filter((p) => p.id !== createdProposal.id)]);
        setJustApproved(false);
      }

      if (!targetProposalId) {
        throw new Error("Cannot call draft endpoint: missing proposal id");
      }

      // 2. Call the regenerate/draft endpoint and start polling
      await triggerProposalGeneration(targetProposalId);
    } catch (err: any) {
      console.error("[outreach] New message bot drafting error:", err);
      setErrorFeedback(err?.message || "Failed to generate bot draft");
      setIsDraftingNewMessage(false);
      setIsRewriting(false);
    }
  };

  const handleRegenerate = async (targetProposalId?: string) => {
    const proposal = targetProposalId
      ? proposals.find((p) => p.id === targetProposalId)
      : activeProposal;

    if (
      !proposal ||
      proposal.state !== "pending_approval" ||
      isRewriting ||
      isDraftingNewMessage ||
      isResolving
    ) {
      return;
    }

    const proposalId = proposal.id;
    if (!proposalId) return;

    // Immediately set local state to "Drafting…" and disable the buttons
    setIsDraftingNewMessage(true);
    setIsRewriting(true);
    setErrorFeedback(null);
    setComposerText("");
    composerTextRef.current = "";
    if (textareaRef.current) {
      textareaRef.current.value = "";
    }

    await triggerProposalGeneration(proposalId);
  };

  const contactName = selectedContact?.full_name || selectedContact?.name || "";
  const contactTitle = selectedContact?.professional_title || selectedContact?.role || "";
  const connectionStage = selectedContact?.connection_stage || selectedContact?.status || "";

  const modeDescription =
    outreachMode === "review"
      ? "You approve every draft."
      : "Messages send without a click. Connection requests still wait for you.";

  return (
    <div className="h-[calc(100vh-6.5rem)] md:h-[calc(100vh-8.5rem)] min-h-[580px] rounded-xl border border-border bg-card overflow-hidden flex flex-col md:flex-row shadow-sm">
      {/* ================= LEFT PANE (Bot Leads / Conversations List, ~320px) ================= */}
      <aside
        className={cn(
          "w-full md:w-[320px] md:min-w-[320px] md:max-w-[320px] border-b md:border-b-0 md:border-r border-border flex flex-col h-full bg-card shrink-0",
          (activeTab === "leads" ? selectedLeadId : selectedContactId) ? "hidden md:flex" : "flex"
        )}
      >
        {/* Tab Switcher: Bot Leads (default on /outreach) | Contacts (LinkedIn CRM) */}
        <div className="p-2.5 border-b border-border bg-card/90">
          <div
            role="tablist"
            aria-label="Outreach views"
            className="grid grid-cols-2 gap-1 bg-muted/80 p-1 rounded-lg border border-border"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "leads"}
              onClick={() => setActiveTab("leads")}
              className={cn(
                "px-2.5 py-1.5 text-[11px] font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 cursor-pointer",
                activeTab === "leads"
                  ? "bg-background text-foreground shadow-xs font-bold"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Bot className="h-3.5 w-3.5 text-cyan-500 shrink-0" />
              <span>Bot Leads</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30">
                {leadCounts.awaiting_approval ?? leads.filter((l) => l.state === "awaiting_approval").length}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "contacts"}
              onClick={() => setActiveTab("contacts")}
              className={cn(
                "px-2.5 py-1.5 text-[11px] font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 cursor-pointer",
                activeTab === "contacts"
                  ? "bg-background text-foreground shadow-xs font-bold"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <MessageSquare className="h-3.5 w-3.5 text-primary shrink-0" />
              <span>Contacts</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-muted text-muted-foreground border border-border/60">
                {conversations.length}
              </span>
            </button>
          </div>
        </div>

        {activeTab === "leads" ? (
          <>
            {/* Bot Leads Filter & Search Header */}
            <div className="p-3 border-b border-border bg-card/60 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <select
                  aria-label="Filter bot leads by state"
                  value={leadStateFilter}
                  onChange={(e) => handleLeadFilterChange(e.target.value)}
                  disabled={isLoadingLeads}
                  className="h-7 flex-1 px-2 text-xs rounded-md border border-input bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                >
                  {LEAD_STATE_FILTERS.map((opt) => {
                    const count =
                      opt.value === "skipped"
                        ? (leadCounts.skipped_duplicate || 0) +
                          (leadCounts.skipped_low_score || 0) +
                          (leadCounts.skipped_filtered || 0) +
                          (leadCounts.skipped_do_not_contact || 0)
                        : opt.value === "failed"
                        ? (leadCounts.failed_draft || 0) + (leadCounts.failed_send || 0)
                        : leadCounts[opt.value];
                    return (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                        {typeof count === "number" ? ` (${count})` : ""}
                      </option>
                    );
                  })}
                </select>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isLoadingLeads}
                  onClick={() => void fetchLeadsByState(leadStateFilter)}
                  className="h-7 px-2 text-xs border-border bg-background hover:bg-muted shrink-0"
                  title="Reload bot leads list"
                >
                  <RotateCw className={cn("h-3 w-3", isLoadingLeads && "animate-spin")} />
                </Button>
              </div>

              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search author, company, role..."
                  value={leadSearchQuery}
                  onChange={(e) => setLeadSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-muted/40 border border-input rounded-lg text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-all"
                />
              </div>
            </div>

            {/* Bot Leads List */}
            <div className="flex-1 overflow-y-auto divide-y divide-border/40">
              {isLoadingLeads && leads.length === 0 ? (
                <div className="p-8 text-center text-muted-foreground space-y-2">
                  <RotateCw className="h-6 w-6 mx-auto animate-spin opacity-60" />
                  <p className="text-xs">Loading bot leads…</p>
                </div>
              ) : filteredLeads.length === 0 ? (
                <div className="p-8 text-center text-muted-foreground space-y-1">
                  <Bot className="h-8 w-8 mx-auto opacity-30 mb-2" />
                  <p className="text-xs font-semibold text-foreground">No leads found.</p>
                  <p className="text-[11px] text-muted-foreground">
                    Try switching the state filter above to view all leads.
                  </p>
                </div>
              ) : (
                filteredLeads.map((lead) => {
                  const isSelected = selectedLeadId === lead.id;
                  const author = lead.author_name || "Unknown Author";
                  const initials = getInitials(author);
                  const relTime = formatRelativeTime(lead.updated_at);

                  return (
                    <div
                      key={lead.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleSelectLead(lead)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleSelectLead(lead);
                        }
                      }}
                      className={cn(
                        "flex items-start gap-2.5 p-3 text-left transition-colors cursor-pointer border-l-2",
                        isSelected
                          ? "bg-muted/70 border-l-primary"
                          : "border-l-transparent hover:bg-muted/30"
                      )}
                    >
                      <div
                        className={cn(
                          "w-9 h-9 rounded-full font-bold text-[11px] flex items-center justify-center shrink-0 border mt-0.5",
                          isSelected
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-muted text-muted-foreground border-border/60"
                        )}
                      >
                        {initials}
                      </div>

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-semibold text-foreground truncate">
                            {author}
                          </span>
                          {relTime && (
                            <span className="text-[10px] text-muted-foreground font-mono shrink-0">
                              {relTime}
                            </span>
                          )}
                        </div>

                        <p className="text-[11px] text-foreground/90 font-medium truncate">
                          {lead.role_title || "Role unspecified"}
                          {lead.company ? ` @ ${lead.company}` : ""}
                        </p>

                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          <span
                            className={cn(
                              "inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-semibold uppercase tracking-wider border",
                              getLeadStateBadgeClass(lead.state)
                            )}
                          >
                            {lead.state}
                          </span>

                          {typeof lead.score === "number" && (
                            <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-mono font-semibold bg-cyan-500/10 text-cyan-600 dark:text-cyan-300 border border-cyan-500/25">
                              Score {lead.score}
                            </span>
                          )}

                          <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-mono uppercase bg-muted text-muted-foreground border border-border/60">
                            {lead.source}
                          </span>

                          {lead.resume_path && (
                            <span
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 border border-emerald-500/25"
                              title={lead.resume_path}
                            >
                              <FileText className="h-2.5 w-2.5" />
                              Resume
                            </span>
                          )}

                          {lead.post_url && (
                            <a
                              href={lead.post_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9px] font-medium bg-background hover:bg-muted text-primary border border-border/70 ml-auto"
                              title={lead.post_url}
                            >
                              <span>Post</span>
                              <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        ) : (
          <>
        {/* Outreach Settings Controls Header on Left Pane */}
        <div className="p-3 border-b border-border bg-card space-y-2.5">
          {/* 1. Outreach Mode */}
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-foreground">Outreach Mode</span>
              <div className="inline-flex items-center bg-muted/80 p-0.5 rounded-lg border border-border">
                <button
                  type="button"
                  disabled={isUpdatingMode}
                  onClick={() => handleModeChange("review")}
                  className={cn(
                    "px-2.5 py-1 text-[11px] font-semibold rounded-md transition-all flex items-center gap-1 cursor-pointer",
                    outreachMode === "review"
                      ? "bg-background text-foreground shadow-xs font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                  title="Review: You approve every draft."
                >
                  <ShieldCheck className="h-3 w-3" />
                  <span>Review</span>
                </button>
                <button
                  type="button"
                  disabled={isUpdatingMode}
                  onClick={() => handleModeChange("auto")}
                  className={cn(
                    "px-2.5 py-1 text-[11px] font-semibold rounded-md transition-all flex items-center gap-1 cursor-pointer",
                    outreachMode === "auto"
                      ? "bg-emerald-600 text-white shadow-xs font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                  title="Auto: Messages send without a click. Connection requests still wait for you."
                >
                  <Zap className="h-3 w-3" />
                  <span>Auto</span>
                </button>
              </div>
            </div>
            <p className="text-[10px] text-muted-foreground leading-tight">
              {modeDescription}
            </p>
          </div>

          {/* 2. Auto connection requests */}
          <div className="space-y-1 pt-2 border-t border-border/40">
            <div className="flex items-center justify-between gap-2">
              <span
                className={cn(
                  "text-xs font-semibold transition-colors",
                  outreachMode === "review" ? "text-muted-foreground/60" : "text-foreground"
                )}
              >
                Auto connection requests
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={autoConnectionRequests}
                disabled={outreachMode === "review" || isUpdatingConn}
                onClick={() => handleToggleAutoConnectionRequests(!autoConnectionRequests)}
                className={cn(
                  "relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-40",
                  autoConnectionRequests && outreachMode !== "review"
                    ? "bg-emerald-600"
                    : "bg-muted-foreground/30"
                )}
                title="When Auto is on, connection requests send without a click."
              >
                <span
                  className={cn(
                    "pointer-events-none inline-block h-4 w-4 transform rounded-full bg-background shadow-xs ring-0 transition duration-200 ease-in-out",
                    autoConnectionRequests && outreachMode !== "review"
                      ? "translate-x-4"
                      : "translate-x-0"
                  )}
                />
              </button>
            </div>
            <p className="text-[10px] text-muted-foreground leading-tight">
              When Auto is on, connection requests send without a click.
            </p>
          </div>

          {/* 3. Auto-accept connection requests */}
          <div className="space-y-1 pt-2 border-t border-border/40">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">
                Auto-accept connection requests
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={autoAcceptConnections}
                disabled={isUpdatingAccept}
                onClick={() => handleToggleAutoAcceptConnections(!autoAcceptConnections)}
                className={cn(
                  "relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-40",
                  autoAcceptConnections ? "bg-emerald-600" : "bg-muted-foreground/30"
                )}
                title="Accept incoming LinkedIn invites without a click."
              >
                <span
                  className={cn(
                    "pointer-events-none inline-block h-4 w-4 transform rounded-full bg-background shadow-xs ring-0 transition duration-200 ease-in-out",
                    autoAcceptConnections ? "translate-x-4" : "translate-x-0"
                  )}
                />
              </button>
            </div>
            <p className="text-[10px] text-muted-foreground leading-tight">
              Accept incoming LinkedIn invites without a click.
            </p>
          </div>

          {/* 4. Fetch live messages */}
          <div className="space-y-1.5 pt-2 border-t border-border/40">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">
                Fetch live messages
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isFetchingLive}
                onClick={handleFetchLiveMessages}
                className={cn(
                  "h-7 px-2.5 text-xs font-medium gap-1.5 border-border bg-background hover:bg-muted text-foreground transition-colors shrink-0",
                  isFetchingLive && "cursor-not-allowed opacity-75"
                )}
                title="Pull the latest LinkedIn threads now. Does not send anything."
              >
                {isFetchingLive ? (
                  <>
                    <RotateCw className="h-3 w-3 animate-spin text-primary" />
                    <span>Fetching…</span>
                  </>
                ) : (
                  <>
                    <RotateCw className="h-3 w-3 text-muted-foreground" />
                    <span>Fetch live messages</span>
                  </>
                )}
              </Button>
            </div>
            <p className="text-[10px] text-muted-foreground leading-tight">
              Pull the latest LinkedIn threads now. Does not send anything.
            </p>
            {liveFetchFeedback && (
              <div
                className={cn(
                  "text-[11px] p-2 rounded-md border flex items-start gap-1.5 transition-all",
                  liveFetchFeedback.type === "success"
                    ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20"
                    : "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20"
                )}
              >
                {liveFetchFeedback.type === "success" ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                )}
                <span className="font-medium leading-snug">{liveFetchFeedback.text}</span>
              </div>
            )}
          </div>
        </div>

        {/* Search Header */}
        <div className="p-3 border-b border-border bg-card/50">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
            <input
              type="text"
              placeholder="Search messages"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-muted/40 border border-input rounded-lg text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-all"
            />
          </div>
        </div>

        {/* Conversation List */}
        <div className="flex-1 overflow-y-auto divide-y divide-border/40">
          {conversations.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground space-y-1">
              <MessageSquare className="h-8 w-8 mx-auto opacity-30 mb-2" />
              <p className="text-xs font-semibold text-foreground">No conversations yet.</p>
              <p className="text-[11px] text-muted-foreground">Contacts will appear here once added to CRM.</p>
            </div>
          ) : filteredConversations.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground space-y-1">
              <p className="text-xs font-medium text-foreground">No results</p>
              <p className="text-[11px] text-muted-foreground">No conversations matching &quot;{searchQuery}&quot;</p>
            </div>
          ) : (
            filteredConversations.map((conv) => {
              const isSelected = selectedContactId === conv.id;
              const initials = getInitials(conv.full_name);
              const relTime = formatRelativeTime(conv.last_interaction_at);

              return (
                <Link
                  key={conv.id}
                  href={`/outreach/${conv.id}`}
                  className={cn(
                    "flex items-start gap-3 p-3 text-left transition-colors cursor-pointer border-l-2",
                    isSelected
                      ? "bg-muted/70 border-l-primary"
                      : "border-l-transparent hover:bg-muted/30"
                  )}
                >
                  {/* Avatar */}
                  <div
                    className={cn(
                      "w-10 h-10 rounded-full font-bold text-xs flex items-center justify-center shrink-0 border",
                      isSelected
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-muted text-muted-foreground border-border/60"
                    )}
                  >
                    {initials}
                  </div>

                  {/* Details */}
                  <div className="flex-1 min-w-0 space-y-0.5">
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={cn(
                          "text-xs font-semibold truncate",
                          isSelected ? "text-foreground font-bold" : "text-foreground"
                        )}
                      >
                        {conv.full_name}
                      </span>
                      {relTime && (
                        <span className="text-[10px] text-muted-foreground font-mono shrink-0">
                          {relTime}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-1.5">
                      <p className="text-[11px] text-muted-foreground truncate">
                        {conv.last_message_preview || conv.professional_title || "No messages yet"}
                      </p>

                      {conv.has_pending_proposal && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0">
                          Draft
                        </span>
                      )}
                    </div>
                  </div>
                </Link>
              );
            })
          )}
        </div>
          </>
        )}
      </aside>

      {/* ================= RIGHT PANE (Thread & Composer) ================= */}
      <section
        className={cn(
          "flex-1 flex flex-col h-full bg-background min-w-0",
          !(activeTab === "leads" ? selectedLeadId : selectedContactId)
            ? "hidden md:flex"
            : "flex"
        )}
      >
        {activeTab === "leads" ? (
          !selectedLead ? (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center text-muted-foreground space-y-2">
              <Bot className="h-10 w-10 opacity-30" />
              <p className="text-sm font-semibold text-foreground">
                {leads.length === 0 ? "No leads match this filter." : "Select a bot lead"}
              </p>
              <p className="text-xs text-muted-foreground max-w-xs">
                Choose a lead from the left pane to inspect its event timeline and review or edit the draft.
              </p>
            </div>
          ) : (
            <>
              {/* Lead Thread Header */}
              <header className="min-h-14 py-2.5 px-4 border-b border-border bg-card/60 backdrop-blur-xs flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedLeadId(null);
                      setSelectedLead(null);
                    }}
                    className="md:hidden p-1.5 -ml-1 text-muted-foreground hover:text-foreground rounded-lg hover:bg-muted transition-colors"
                    title="Back to leads list"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>

                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h2 className="text-xs font-bold text-foreground truncate">
                        {selectedLead.author_name || "Unknown Author"}
                      </h2>
                      <span
                        className={cn(
                          "text-[10px] px-2 py-0.2 rounded-full font-semibold uppercase tracking-wider border shrink-0",
                          getLeadStateBadgeClass(selectedLead.state)
                        )}
                      >
                        {selectedLead.state}
                      </span>
                      {typeof selectedLead.score === "number" && (
                        <span className="text-[10px] px-2 py-0.2 rounded-full font-mono font-semibold bg-cyan-500/10 text-cyan-600 dark:text-cyan-300 border border-cyan-500/25 shrink-0">
                          Score {selectedLead.score}
                        </span>
                      )}
                      <span className="text-[10px] px-1.5 py-0.2 rounded font-mono uppercase bg-muted text-muted-foreground border border-border/60 shrink-0">
                        {selectedLead.source}
                      </span>
                    </div>

                    <p className="text-[11px] text-muted-foreground truncate">
                      {selectedLead.role_title || "Role unspecified"}
                      {selectedLead.company ? ` • ${selectedLead.company}` : ""}
                      {selectedLead.location ? ` • ${selectedLead.location}` : ""}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {selectedLead.resume_path && (
                    <button
                      type="button"
                      data-testid="lead-resume-chip"
                      onClick={() => void handleOpenLeadResume(selectedLead)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 text-[11px] font-medium transition-colors cursor-pointer"
                      title={getResumeFileName(selectedLead.resume_path)}
                    >
                      <FileText className="h-3.5 w-3.5 shrink-0" />
                      <span className="max-w-[140px] truncate">
                        {getResumeFileName(selectedLead.resume_path)}
                      </span>
                    </button>
                  )}

                  {selectedLead.author_profile_url && (
                    <a
                      href={selectedLead.author_profile_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border bg-background text-[11px] font-medium text-foreground hover:bg-muted transition-colors"
                    >
                      <User className="h-3.5 w-3.5 text-sky-500" />
                      <span className="hidden sm:inline">Author</span>
                      <ExternalLink className="h-3 w-3 opacity-60" />
                    </a>
                  )}

                  {selectedLead.post_url && (
                    <a
                      href={selectedLead.post_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border bg-background text-[11px] font-medium text-foreground hover:bg-muted transition-colors"
                    >
                      <Globe className="h-3.5 w-3.5 text-cyan-500" />
                      <span>Post URL</span>
                      <ExternalLink className="h-3 w-3 opacity-60" />
                    </a>
                  )}
                </div>
              </header>

              {/* Lead Context Strip */}
              {(selectedLead.author_headline ||
                selectedLead.author_email ||
                selectedLead.post_text ||
                selectedLead.resume_note) && (
                <div className="px-4 py-2 border-b border-border/60 bg-muted/20 text-[11px] space-y-1 shrink-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-3 text-muted-foreground min-w-0">
                      {selectedLead.author_headline && (
                        <span className="truncate max-w-md" title={selectedLead.author_headline}>
                          {selectedLead.author_headline}
                        </span>
                      )}
                      {selectedLead.author_email && (
                        <span className="inline-flex items-center gap-1 font-mono text-foreground/80">
                          <Mail className="h-3 w-3 text-primary" />
                          {selectedLead.author_email}
                        </span>
                      )}
                    </div>
                    {selectedLead.post_text && (
                      <button
                        type="button"
                        onClick={() => setShowFullPostText((v) => !v)}
                        className="text-[11px] font-medium text-primary hover:underline flex items-center gap-0.5 cursor-pointer shrink-0"
                      >
                        <span>{showFullPostText ? "Hide post" : "View post"}</span>
                        {showFullPostText ? (
                          <ChevronUp className="h-3 w-3" />
                        ) : (
                          <ChevronDown className="h-3 w-3" />
                        )}
                      </button>
                    )}
                  </div>

                  {selectedLead.resume_note && (
                    <p className="text-[10px] text-emerald-600 dark:text-emerald-400">
                      Resume: {selectedLead.resume_note}
                    </p>
                  )}

                  {showFullPostText && selectedLead.post_text && (
                    <div className="mt-1.5 p-2.5 rounded-lg border border-border/70 bg-background/80 text-xs text-foreground/90 whitespace-pre-wrap max-h-48 overflow-y-auto leading-relaxed">
                      {selectedLead.post_text}
                    </div>
                  )}
                </div>
              )}

              {/* Lead Events Timeline */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3">
                {isLoadingLeadEvents && leadTimelineItems.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center p-8 text-center text-muted-foreground space-y-2">
                    <RotateCw className="h-6 w-6 animate-spin opacity-60" />
                    <p className="text-xs font-medium">Loading lead timeline…</p>
                  </div>
                ) : leadTimelineItems.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center p-8 text-center text-muted-foreground space-y-1">
                    <Bot className="h-8 w-8 opacity-30 mb-1" />
                    <p className="text-sm font-semibold text-foreground">No events yet.</p>
                    <p className="text-xs text-muted-foreground/80 max-w-xs">
                      Events from outreach_lead_events will appear here.
                    </p>
                  </div>
                ) : (
                  leadTimelineItems.map((item) => {
                    if (item.kind === "state_change") {
                      return (
                        <div key={item.id} className="flex flex-col items-center py-0.5 space-y-0.5">
                          <span className="inline-flex flex-wrap items-center justify-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium bg-muted/60 text-muted-foreground border border-border/60 shadow-2xs text-center">
                            <span className="font-mono text-[10px] uppercase tracking-wider text-foreground/80">
                              {item.from_state ? `${item.from_state} → ${item.to_state}` : item.to_state}
                            </span>
                            {item.note && (
                              <span className="text-muted-foreground">• {item.note}</span>
                            )}
                          </span>
                          <span className="text-[10px] text-muted-foreground font-mono">
                            {formatDateTime(item.created_at)}
                          </span>
                        </div>
                      );
                    }

                    const isOwner = item.alignment === "right";
                    return (
                      <div
                        key={item.id}
                        className={cn(
                          "flex flex-col space-y-1",
                          isOwner ? "items-end" : "items-start"
                        )}
                      >
                        <div className="flex items-center gap-1.5 px-1 text-[10px] text-muted-foreground font-mono">
                          <span className="uppercase font-semibold">{item.actor}</span>
                          <span>•</span>
                          <span>{item.event_type}</span>
                          {item.from_state && item.to_state && item.from_state !== item.to_state && (
                            <span className="px-1.5 py-0.2 rounded bg-muted border border-border/60 text-[9px]">
                              {item.from_state} → {item.to_state}
                            </span>
                          )}
                        </div>

                        <div
                          className={cn(
                            "px-4 py-2.5 max-w-[82%] sm:max-w-[75%] text-xs leading-relaxed whitespace-pre-wrap rounded-2xl shadow-xs",
                            isOwner
                              ? "rounded-tr-xs bg-primary text-primary-foreground"
                              : "rounded-tl-xs bg-muted text-foreground border border-border/50"
                          )}
                        >
                          {item.text}
                        </div>

                        <span className="text-[10px] text-muted-foreground font-mono px-1">
                          {formatDateTime(item.created_at)}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Lead Draft Composer */}
              <div className="p-3 sm:p-4 border-t border-border bg-card/80 space-y-2 shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-semibold text-foreground flex items-center gap-1.5">
                      <Bot className="h-3.5 w-3.5 text-primary shrink-0" />
                      <span>
                        Lead Draft ({selectedLead.draft_channel || "message"})
                      </span>
                    </span>
                    {selectedLead.draft_subject && (
                      <span
                        className="px-2 py-0.5 rounded bg-muted text-foreground/80 border border-border/60 text-[10px] truncate max-w-[260px]"
                        title={`Subject: ${selectedLead.draft_subject}`}
                      >
                        Subject: {selectedLead.draft_subject}
                      </span>
                    )}
                  </div>

                  <span className="font-mono text-[10px]">
                    {leadComposerText.length} characters
                  </span>
                </div>

                <textarea
                  ref={leadTextareaRef}
                  value={leadComposerText}
                  onChange={(e) => {
                    setLeadComposerText(e.target.value);
                    leadComposerTextRef.current = e.target.value;
                    if (leadSuccessFeedback) setLeadSuccessFeedback(null);
                  }}
                  rows={3}
                  disabled={isSavingLeadDraft || isTransitioningLead}
                  placeholder="Edit outreach draft for this lead..."
                  className="w-full resize-y p-2.5 text-xs rounded-lg border border-input bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-all disabled:opacity-70"
                />

                {selectedLead.resume_path && (
                  <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-border/80 bg-muted/40 text-xs text-foreground/90 w-fit max-w-full">
                    <FileText className="h-4 w-4 text-emerald-500 shrink-0" />
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 border border-emerald-500/20 shrink-0">
                      Resume
                    </span>
                    <span
                      className="font-medium text-xs truncate max-w-[240px] sm:max-w-sm"
                      title={getResumeFileName(selectedLead.resume_path)}
                    >
                      {getResumeFileName(selectedLead.resume_path)}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleOpenLeadResume(selectedLead)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-background hover:bg-muted border border-input text-foreground transition-colors shrink-0 ml-1 cursor-pointer"
                      title="Preview resume"
                    >
                      <span>Open</span>
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  </div>
                )}

                {leadErrorFeedback && (
                  <div className="flex items-center gap-1.5 text-xs text-rose-600 bg-rose-500/10 border border-rose-500/20 p-2 rounded-lg">
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                    <span>{leadErrorFeedback}</span>
                  </div>
                )}

                {leadSuccessFeedback && (
                  <div className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 p-2 rounded-lg">
                    <Check className="h-3.5 w-3.5 shrink-0" />
                    <span>{leadSuccessFeedback}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-muted-foreground">
                    Actions call <code className="font-mono text-[10px]">jobbot.outreach_lead_transition</code> as <code className="font-mono text-[10px]">owner</code>.
                  </span>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isSavingLeadDraft || isTransitioningLead}
                      onClick={handleSaveLeadDraft}
                      className="h-7 text-xs font-medium gap-1 px-3 border-border text-foreground hover:bg-muted cursor-pointer disabled:cursor-not-allowed"
                    >
                      {isSavingLeadDraft ? (
                        <RotateCw className="h-3 w-3 animate-spin" />
                      ) : (
                        <Save className="h-3 w-3" />
                      )}
                      <span>Save</span>
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      disabled={
                        isSavingLeadDraft ||
                        isTransitioningLead ||
                        !canTransitionLead(selectedLead.state, "approved")
                      }
                      onClick={() => handleTransitionLead("approved")}
                      className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-medium gap-1 px-3 shadow-xs cursor-pointer disabled:cursor-not-allowed"
                    >
                      {isTransitioningLead ? (
                        <RotateCw className="h-3 w-3 animate-spin" />
                      ) : (
                        <Check className="h-3 w-3" />
                      )}
                      <span>Approve</span>
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={
                        isSavingLeadDraft ||
                        isTransitioningLead ||
                        !canTransitionLead(selectedLead.state, "rejected")
                      }
                      onClick={() => handleTransitionLead("rejected")}
                      className="h-7 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/20 font-medium gap-1 px-3 border-border cursor-pointer disabled:cursor-not-allowed"
                    >
                      <X className="h-3 w-3" />
                      <span>Reject</span>
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={
                        isSavingLeadDraft ||
                        isTransitioningLead ||
                        !canTransitionLead(selectedLead.state, "drafting")
                      }
                      onClick={() => handleTransitionLead("drafting")}
                      className="h-7 text-xs font-medium gap-1 px-3 border-border text-foreground hover:bg-muted cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Sparkles className="h-3 w-3 text-amber-500" />
                      <span>Redraft</span>
                    </Button>
                  </div>
                </div>
              </div>
            </>
          )
        ) : !selectedContact ? (
          <div className="h-full flex flex-col items-center justify-center p-8 text-center text-muted-foreground space-y-2">
            <MessageSquare className="h-10 w-10 opacity-30" />
            <p className="text-sm font-semibold text-foreground">
              {conversations.length === 0 ? "No conversations yet." : "Select a conversation"}
            </p>
            <p className="text-xs text-muted-foreground max-w-xs">
              {conversations.length === 0
                ? "Outreach records will be displayed here once synchronized."
                : "Choose a contact from the left pane to view messages and bot proposals."}
            </p>
          </div>
        ) : (
          <>
            {/* Thread Header with Outreach Controls, Refresh & Contact Details */}
            <header className="min-h-14 py-2 px-4 border-b border-border bg-card/60 backdrop-blur-xs flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                {/* Mobile Back Button */}
                <Link
                  href="/outreach"
                  className="md:hidden p-1.5 -ml-1 text-muted-foreground hover:text-foreground rounded-lg hover:bg-muted transition-colors"
                  title="Back to conversations"
                >
                  <ArrowLeft className="h-4 w-4" />
                </Link>

                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-xs font-bold text-foreground truncate">
                      {contactName}
                    </h2>
                    {connectionStage && (
                      <span className="text-[10px] px-2 py-0.2 rounded-full font-semibold uppercase tracking-wider bg-primary/10 text-primary border border-primary/20 shrink-0">
                        {connectionStage}
                      </span>
                    )}
                  </div>
                  {contactTitle && (
                    <p className="text-[11px] text-muted-foreground truncate">
                      {contactTitle}
                      {selectedContact.company ? ` • ${selectedContact.company}` : ""}
                    </p>
                  )}
                </div>
              </div>

              {/* Header Right Actions: Mode Switch + Auto Connect + Auto Accept + Refresh + LinkedIn Link */}
              <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0">
                {/* 1. Two-state Outreach Mode Switch (Header Control) */}
                <div className="flex flex-col items-end text-right">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] uppercase font-semibold text-muted-foreground tracking-wider hidden sm:inline">
                      Mode:
                    </span>
                    <div className="inline-flex items-center bg-muted/80 p-0.5 rounded-lg border border-border text-[11px]">
                      <button
                        type="button"
                        disabled={isUpdatingMode}
                        onClick={() => handleModeChange("review")}
                        className={cn(
                          "px-2 py-0.5 rounded font-medium transition-all cursor-pointer",
                          outreachMode === "review"
                            ? "bg-background text-foreground shadow-xs font-bold"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                        title="You approve every draft."
                      >
                        Review
                      </button>
                      <button
                        type="button"
                        disabled={isUpdatingMode}
                        onClick={() => handleModeChange("auto")}
                        className={cn(
                          "px-2 py-0.5 rounded font-medium transition-all cursor-pointer",
                          outreachMode === "auto"
                            ? "bg-emerald-600 text-white shadow-xs font-bold"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                        title="Messages send without a click. Connection requests still wait for you."
                      >
                        Auto
                      </button>
                    </div>
                  </div>
                  <span
                    className="text-[9px] text-muted-foreground hidden 2xl:inline max-w-[200px] truncate"
                    title={modeDescription}
                  >
                    {modeDescription}
                  </span>
                </div>

                {/* 2. Auto connection requests Toggle */}
                <div className="flex flex-col items-end text-right">
                  <div
                    className="flex items-center gap-1.5"
                    title="When Auto is on, connection requests send without a click."
                  >
                    <span
                      className={cn(
                        "text-[10px] font-semibold tracking-tight hidden sm:inline",
                        outreachMode === "review" ? "text-muted-foreground/60" : "text-foreground"
                      )}
                    >
                      Auto connection requests:
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={autoConnectionRequests}
                      disabled={outreachMode === "review" || isUpdatingConn}
                      onClick={() =>
                        handleToggleAutoConnectionRequests(!autoConnectionRequests)
                      }
                      className={cn(
                        "relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-40",
                        autoConnectionRequests && outreachMode !== "review"
                          ? "bg-emerald-600"
                          : "bg-muted-foreground/30"
                      )}
                      title="When Auto is on, connection requests send without a click."
                    >
                      <span
                        className={cn(
                          "pointer-events-none inline-block h-4 w-4 transform rounded-full bg-background shadow-xs ring-0 transition duration-200 ease-in-out",
                          autoConnectionRequests && outreachMode !== "review"
                            ? "translate-x-4"
                            : "translate-x-0"
                        )}
                      />
                    </button>
                  </div>
                  <span
                    className="text-[9px] text-muted-foreground hidden 2xl:inline max-w-[200px] truncate"
                    title="When Auto is on, connection requests send without a click."
                  >
                    When Auto is on, connection requests send without a click.
                  </span>
                </div>

                {/* 3. Auto-accept connection requests Toggle */}
                <div className="flex flex-col items-end text-right">
                  <div
                    className="flex items-center gap-1.5"
                    title="Accept incoming LinkedIn invites without a click."
                  >
                    <span className="text-[10px] font-semibold text-foreground tracking-tight hidden sm:inline">
                      Auto-accept connection requests:
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={autoAcceptConnections}
                      disabled={isUpdatingAccept}
                      onClick={() =>
                        handleToggleAutoAcceptConnections(!autoAcceptConnections)
                      }
                      className={cn(
                        "relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-40",
                        autoAcceptConnections ? "bg-emerald-600" : "bg-muted-foreground/30"
                      )}
                      title="Accept incoming LinkedIn invites without a click."
                    >
                      <span
                        className={cn(
                          "pointer-events-none inline-block h-4 w-4 transform rounded-full bg-background shadow-xs ring-0 transition duration-200 ease-in-out",
                          autoAcceptConnections ? "translate-x-4" : "translate-x-0"
                        )}
                      />
                    </button>
                  </div>
                  <span
                    className="text-[9px] text-muted-foreground hidden 2xl:inline max-w-[200px] truncate"
                    title="Accept incoming LinkedIn invites without a click."
                  >
                    Accept incoming LinkedIn invites without a click.
                  </span>
                </div>

                {/* Fetch live messages Button */}
                <div className="flex flex-col items-end text-right">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isFetchingLive}
                    onClick={handleFetchLiveMessages}
                    className={cn(
                      "h-7 px-2 sm:px-2.5 text-[11px] font-medium gap-1.5 border-border bg-background hover:bg-muted text-foreground transition-colors shrink-0",
                      isFetchingLive && "cursor-not-allowed opacity-75"
                    )}
                    title="Pull the latest LinkedIn threads now. Does not send anything."
                  >
                    <RotateCw className={cn("h-3.5 w-3.5 text-muted-foreground", isFetchingLive && "animate-spin text-primary")} />
                    <span>{isFetchingLive ? "Fetching…" : "Fetch live messages"}</span>
                  </Button>
                  <span
                    className={cn(
                      "text-[9px] hidden 2xl:inline max-w-[200px] truncate",
                      liveFetchFeedback
                        ? liveFetchFeedback.type === "success"
                          ? "text-emerald-600 dark:text-emerald-400 font-semibold"
                          : "text-rose-600 dark:text-rose-400 font-semibold"
                        : "text-muted-foreground"
                    )}
                    title={
                      liveFetchFeedback?.text ||
                      "Pull the latest LinkedIn threads now. Does not send anything."
                    }
                  >
                    {liveFetchFeedback?.text ||
                      "Pull the latest LinkedIn threads now. Does not send anything."}
                  </span>
                </div>

                {/* New message Action Button */}
                <div className="flex flex-col items-end text-right">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isDraftingNewMessage || isRewriting || isResolving}
                    onClick={handleNewMessageDraft}
                    className="h-7 px-2 sm:px-2.5 text-[11px] font-medium gap-1.5 border-border bg-background hover:bg-muted text-foreground transition-colors shrink-0 disabled:opacity-50"
                    title="Call bot to draft a fresh message based on conversation history"
                  >
                    {(isDraftingNewMessage || isRewriting) ? (
                      <RotateCw className="h-3.5 w-3.5 animate-spin text-primary" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5 text-primary" />
                    )}
                    <span>{(isDraftingNewMessage || isRewriting) ? "Drafting…" : "New message"}</span>
                  </Button>
                  <span className="text-[9px] text-muted-foreground hidden 2xl:inline max-w-[200px] truncate">
                    {(isDraftingNewMessage || isRewriting) ? "Bot drafting message…" : "Bot drafts message from history"}
                  </span>
                </div>

                {/* Refresh Button */}
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isRefreshing}
                  onClick={handleManualRefresh}
                  className="h-7 px-2 sm:px-2.5 text-[11px] font-medium gap-1.5 border-border bg-background hover:bg-muted text-foreground transition-colors shrink-0"
                  title="Refresh messages and proposals"
                >
                  <RotateCw className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")} />
                  <span className="hidden sm:inline">Refresh</span>
                </Button>

                {/* LinkedIn Link */}
                {selectedContact.linkedin_url && (
                  <a
                    href={selectedContact.linkedin_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-border bg-background text-[11px] font-medium text-foreground hover:bg-muted transition-colors shrink-0"
                  >
                    <Linkedin className="h-3.5 w-3.5 text-sky-600" />
                    <span className="hidden sm:inline">LinkedIn</span>
                    <ExternalLink className="h-3 w-3 opacity-60" />
                  </a>
                )}
              </div>
            </header>

            {/* Scrollable Message Thread */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
              {timelineInteractions.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center p-8 text-center text-muted-foreground space-y-1">
                  <MessageSquare className="h-8 w-8 opacity-30 mb-1" />
                  <p className="text-sm font-semibold text-foreground">No messages yet.</p>
                  <p className="text-xs text-muted-foreground/80 max-w-xs">
                    Messages and notifications with this contact will appear here.
                  </p>
                </div>
              ) : (
                timelineInteractions.map((interaction: OutreachInteraction) => {
                  const isOutbound = (interaction.direction || "").toLowerCase() === "outbound";
                  const eventTime = interaction.event_at || interaction.created_at;
                  const status = getInteractionStatus(interaction);
                  const isExpanded = Boolean(expandedInteractions[interaction.id]);

                  if (status === "deleted") {
                    const originalText =
                      (interaction as any).original_text ||
                      (interaction.message_summary && interaction.message_summary.trim() !== "deleted_on_linkedin"
                        ? interaction.message_summary
                        : null) ||
                      (interaction as any).raw_text ||
                      (interaction as any).body ||
                      "(No content)";

                    return (
                      <div
                        key={interaction.id}
                        className={cn(
                          "flex flex-col space-y-1 py-0.5",
                          isOutbound ? "items-end" : "items-start"
                        )}
                      >
                        {/* Compact row: small muted tag with timestamp on the same row */}
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => toggleInteractionExpanded(interaction.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              toggleInteractionExpanded(interaction.id);
                            }
                          }}
                          className={cn(
                            "group inline-flex items-center gap-2 cursor-pointer select-none",
                            isOutbound ? "justify-end" : "justify-start"
                          )}
                          title={isExpanded ? "Click to collapse" : "Click to view original message"}
                        >
                          {isOutbound && (
                            <span className="text-[10px] text-muted-foreground font-mono">
                              {formatDateTime(eventTime)}
                            </span>
                          )}

                          <span
                            className={cn(
                              "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium transition-colors border shadow-2xs",
                              "bg-muted/60 group-hover:bg-muted text-muted-foreground group-hover:text-foreground border-border/60"
                            )}
                          >
                            <Trash2 className="h-3 w-3 opacity-70 shrink-0" />
                            <span>Message deleted</span>
                            {isExpanded ? (
                              <ChevronUp className="h-3 w-3 opacity-60 ml-0.5" />
                            ) : (
                              <ChevronDown className="h-3 w-3 opacity-60 ml-0.5" />
                            )}
                          </span>

                          {!isOutbound && (
                            <span className="text-[10px] text-muted-foreground font-mono">
                              {formatDateTime(eventTime)}
                            </span>
                          )}
                        </div>

                        {/* On click of the tag (or the row), toggle an expanded state that shows the original message text in a secondary, slightly faded bubble below the tag */}
                        {isExpanded && (
                          <div
                            className={cn(
                              "px-3.5 py-2 max-w-[82%] sm:max-w-[75%] text-xs leading-relaxed whitespace-pre-wrap rounded-2xl shadow-2xs border border-border/60 bg-muted/40 text-muted-foreground opacity-85 mt-0.5",
                              isOutbound ? "rounded-tr-xs" : "rounded-tl-xs"
                            )}
                          >
                            {originalText}
                          </div>
                        )}
                      </div>
                    );
                  }

                  if (status === "edited") {
                    const originalText =
                      interaction.message_summary ||
                      (interaction as any).original_text ||
                      (interaction as any).raw_text ||
                      (interaction as any).body ||
                      "(No content)";

                    return (
                      <div
                        key={interaction.id}
                        className={cn(
                          "flex flex-col space-y-1 py-0.5",
                          isOutbound ? "items-end" : "items-start"
                        )}
                      >
                        {/* Compact row: small muted tag with timestamp on the same row */}
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => toggleInteractionExpanded(interaction.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              toggleInteractionExpanded(interaction.id);
                            }
                          }}
                          className={cn(
                            "group inline-flex items-center gap-2 cursor-pointer select-none",
                            isOutbound ? "justify-end" : "justify-start"
                          )}
                          title={isExpanded ? "Click to collapse" : "Click to view original message"}
                        >
                          {isOutbound && (
                            <span className="text-[10px] text-muted-foreground font-mono">
                              {formatDateTime(eventTime)}
                            </span>
                          )}

                          <span
                            className={cn(
                              "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium transition-colors border shadow-2xs",
                              "bg-muted/60 group-hover:bg-muted text-muted-foreground group-hover:text-foreground border-border/60"
                            )}
                          >
                            <Pencil className="h-3 w-3 opacity-70 shrink-0" />
                            <span>Message edited</span>
                            {isExpanded ? (
                              <ChevronUp className="h-3 w-3 opacity-60 ml-0.5" />
                            ) : (
                              <ChevronDown className="h-3 w-3 opacity-60 ml-0.5" />
                            )}
                          </span>

                          {!isOutbound && (
                            <span className="text-[10px] text-muted-foreground font-mono">
                              {formatDateTime(eventTime)}
                            </span>
                          )}
                        </div>

                        {/* On click of the tag (or the row), toggle an expanded state that shows the original message text in a secondary, slightly faded bubble below the tag */}
                        {isExpanded && (
                          <div
                            className={cn(
                              "px-3.5 py-2 max-w-[82%] sm:max-w-[75%] text-xs leading-relaxed whitespace-pre-wrap rounded-2xl shadow-2xs border border-border/60 bg-muted/40 text-muted-foreground opacity-85 mt-0.5",
                              isOutbound ? "rounded-tr-xs" : "rounded-tl-xs"
                            )}
                          >
                            {originalText}
                          </div>
                        )}
                      </div>
                    );
                  }

                  return (
                    <div
                      key={interaction.id}
                      className={cn(
                        "flex flex-col space-y-1",
                        isOutbound ? "items-end" : "items-start"
                      )}
                    >
                      {/* Message Bubble - exact text, no cards around every bubble */}
                      <div
                        className={cn(
                          "px-4 py-2.5 max-w-[82%] sm:max-w-[75%] text-xs leading-relaxed whitespace-pre-wrap rounded-2xl shadow-xs",
                          isOutbound
                            ? "rounded-tr-xs bg-primary text-primary-foreground"
                            : "rounded-tl-xs bg-muted text-foreground border border-border/50"
                        )}
                      >
                        {interaction.message_summary || "(No content)"}
                      </div>

                      {/* Time under each message */}
                      <span className="text-[10px] text-muted-foreground font-mono px-1">
                        {formatDateTime(eventTime)}
                      </span>
                    </div>
                  );
                })
              )}
            </div>

            {/* Bottom Composer */}
            <div className="p-3 sm:p-4 border-t border-border bg-card/80 space-y-2 shrink-0">
              {justApproved ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-semibold text-xs">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Approved. Bot will send.</span>
                  </div>
                  <textarea
                    disabled
                    value={composerText}
                    rows={2}
                    className="w-full resize-none p-2.5 text-xs bg-muted/30 text-muted-foreground border border-input rounded-lg cursor-not-allowed opacity-80"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    {outreachMode === "auto"
                      ? "Messages send without a click. Connection requests still wait for you."
                      : "Bot will draft the next message. You approve before anything is sent."}
                  </p>
                </div>
              ) : (activeProposal && activeProposal.state === "pending_approval") || isDraftingNewMessage ? (
                /* Editable Composer for Pending Proposal */
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span className="font-semibold text-foreground flex items-center gap-1.5">
                      <Bot className="h-3.5 w-3.5 text-primary" />
                      <span>Bot Draft ({activeProposal?.channel || "LinkedIn"})</span>
                      {(isRewriting || isDraftingNewMessage) && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 animate-pulse">
                          <RotateCw className="h-2.5 w-2.5 animate-spin" />
                          Drafting…
                        </span>
                      )}
                    </span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        disabled={isDraftingNewMessage || isRewriting || isResolving}
                        onClick={handleNewMessageDraft}
                        className="text-[10px] text-primary hover:underline flex items-center gap-1 font-semibold cursor-pointer disabled:opacity-50"
                        title="Call bot to draft a fresh message based on conversation history"
                      >
                        {(isDraftingNewMessage || isRewriting) ? (
                          <RotateCw className="h-2.5 w-2.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-2.5 w-2.5" />
                        )}
                        <span>{(isDraftingNewMessage || isRewriting) ? "Drafting…" : "New message"}</span>
                      </button>
                      <span className="font-mono text-[10px]">
                        {composerText.length} characters
                      </span>
                    </div>
                  </div>

                  {activeProposal?.signal && (
                    <p className="text-[10px] text-muted-foreground italic px-0.5">
                      Signal: {activeProposal.signal}
                    </p>
                  )}

                  {(isRewriting || isDraftingNewMessage) && (
                    <div className="flex items-center gap-2 p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-300 text-xs">
                      <RotateCw className="h-3.5 w-3.5 animate-spin shrink-0 text-amber-600 dark:text-amber-400" />
                      <span>Drafting… Waiting for bot to generate text.</span>
                    </div>
                  )}

                  <textarea
                    ref={textareaRef}
                    value={composerText}
                    onChange={(e) => {
                      setComposerText(e.target.value);
                      composerTextRef.current = e.target.value;
                    }}
                    rows={3}
                    disabled={isResolving || isRewriting || isDraftingNewMessage}
                    placeholder={(isRewriting || isDraftingNewMessage) ? "Drafting…" : "Edit message..."}
                    className="w-full resize-y p-2.5 text-xs rounded-lg border border-input bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-all disabled:opacity-70"
                  />

                  {activeProposal?.attachment_path && (
                    <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-border/80 bg-muted/40 text-xs text-foreground/90 w-fit max-w-full">
                      <FileText className="h-4 w-4 text-primary shrink-0" />
                      {activeProposal.action_type === "resume_share" && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-primary/10 text-primary border border-primary/20 shrink-0">
                          Resume attached
                        </span>
                      )}
                      <span
                        className="font-medium text-xs truncate max-w-[220px] sm:max-w-xs"
                        title={activeProposal.attachment_path.split("/").pop()}
                      >
                        {activeProposal.attachment_path.split("/").pop()}
                      </span>
                      <a
                        href={`/api/outreach/attachment-url?path=${encodeURIComponent(activeProposal.attachment_path)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-background hover:bg-muted border border-input text-foreground transition-colors shrink-0 ml-1"
                        title="Open attached document"
                      >
                        <span>Open</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  )}

                  {errorFeedback && (
                    <div className="flex items-center gap-1.5 text-xs text-rose-600 bg-rose-500/10 border border-rose-500/20 p-2 rounded-lg">
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                      <span>{errorFeedback}</span>
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                    {/* Tone Instruction Field */}
                    <div className="flex items-center gap-1.5 flex-1 min-w-0">
                      <label
                        htmlFor="outreach-customize-input"
                        className="text-[11px] font-semibold text-muted-foreground shrink-0"
                      >
                        Tone:
                      </label>
                      <input
                        id="outreach-customize-input"
                        type="text"
                        placeholder="e.g. make it more casual, show curiosity..."
                        value={customizeInstruction}
                        onChange={(e) => setCustomizeInstruction(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleRegenerate();
                          }
                        }}
                        disabled={isResolving || isRewriting || isDraftingNewMessage}
                        className="h-7 px-2.5 text-xs bg-background border border-input rounded-md text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring flex-1 max-w-sm transition-colors disabled:opacity-50"
                      />
                    </div>

                    {/* Action buttons: Approve / Reject / Regenerate */}
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        size="sm"
                        disabled={isResolving || isRewriting || isDraftingNewMessage}
                        onClick={handleApproveProposal}
                        className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-medium gap-1 px-3 shadow-xs cursor-pointer disabled:cursor-not-allowed"
                      >
                        {isResolving ? (
                          <RotateCw className="h-3 w-3 animate-spin" />
                        ) : (
                          <Check className="h-3 w-3" />
                        )}
                        <span>Approve</span>
                      </Button>

                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isResolving || isRewriting || isDraftingNewMessage}
                        onClick={handleRejectProposal}
                        className="h-7 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/20 font-medium gap-1 px-3 border-border cursor-pointer disabled:cursor-not-allowed"
                      >
                        <X className="h-3 w-3" />
                        <span>Reject</span>
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isResolving || isRewriting || isDraftingNewMessage}
                        onClick={() => handleRegenerate()}
                        className="h-7 text-xs font-medium gap-1 px-3 border-border text-foreground hover:bg-muted cursor-pointer disabled:cursor-not-allowed"
                        title="Regenerate proposal draft"
                      >
                        {(isRewriting || isDraftingNewMessage) ? (
                          <RotateCw className="h-3 w-3 animate-spin text-amber-500" />
                        ) : (
                          <Sparkles className="h-3 w-3 text-amber-500" />
                        )}
                        <span>{(isRewriting || isDraftingNewMessage) ? "Drafting…" : "Regenerate"}</span>
                      </Button>
                    </div>
                  </div>
                </div>
              ) : (
                /* Composer when no pending proposal */
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-foreground">Outbound Composer</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isDraftingNewMessage || isRewriting || isResolving}
                      onClick={handleNewMessageDraft}
                      className="h-6 text-[11px] font-medium gap-1 px-2.5 border-border text-foreground hover:bg-muted disabled:opacity-50 cursor-pointer"
                      title="Call bot to draft a fresh message based on conversation history"
                    >
                      {(isDraftingNewMessage || isRewriting) ? (
                        <RotateCw className="h-3 w-3 animate-spin text-primary" />
                      ) : (
                        <Sparkles className="h-3 w-3 text-primary" />
                      )}
                      <span>{(isDraftingNewMessage || isRewriting) ? "Drafting…" : "New message"}</span>
                    </Button>
                  </div>
                  <textarea
                    ref={textareaRef}
                    disabled
                    placeholder={(isDraftingNewMessage || isRewriting) ? "Drafting… Calling bot to generate proposal." : "No pending draft. Click 'New message' to have the bot draft a message based on conversation history..."}
                    rows={2}
                    className="w-full resize-none p-2.5 text-xs bg-muted/40 text-muted-foreground border border-input rounded-lg cursor-not-allowed placeholder:text-muted-foreground/60 focus:outline-none"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    {outreachMode === "auto"
                      ? "Messages send without a click. Connection requests still wait for you."
                      : "Bot will draft the next message. You approve before anything is sent."}
                  </p>
                </div>
              )}
            </div>
          </>
        )}
      </section>

      {/* Bot Lead Resume Preview Dialog */}
      <Dialog
        open={resumeDialogOpen}
        onOpenChange={(open) => {
          if (!open) {
            closeResumeDialog();
          }
        }}
      >
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 min-w-0">
              <FileText className="h-4 w-4 text-emerald-500 shrink-0" />
              <span className="truncate">{resumeDialogFileName}</span>
            </DialogTitle>
          </DialogHeader>

          <div className="min-h-[160px] flex flex-col justify-center">
            {resumeDialogLoading ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                <RotateCw className="h-5 w-5 animate-spin text-primary" />
                <span className="text-xs font-medium">Loading resume…</span>
              </div>
            ) : resumeDialogError ? (
              <div className="flex items-start gap-2.5 text-xs text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/20 p-3.5 rounded-lg leading-relaxed">
                <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{resumeDialogError}</span>
              </div>
            ) : resumeDialogUrl ? (
              <iframe
                src={resumeDialogUrl}
                title={resumeDialogFileName}
                className="w-full h-[70vh] rounded-lg border border-border bg-white"
              />
            ) : null}
          </div>

          <DialogFooter>
            {resumeDialogPath && !resumeDialogError && (
              <a
                href={`/api/outreach/attachment-url?path=${encodeURIComponent(resumeDialogPath)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium border border-input bg-background shadow-sm hover:bg-accent hover:text-accent-foreground transition-colors"
              >
                <span>Open in new tab</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={closeResumeDialog}
              className="h-8 text-xs font-medium cursor-pointer"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedOwner, validateSameOriginRequest } from "@/lib/supabase/server";
import {
  fetchOutreachLeadById,
  fetchOutreachLeadEvents,
  saveOutreachLeadDraft,
} from "@/lib/data-service";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ leadId: string }> }
) {
  try {
    const auth = await getAuthenticatedOwner();
    if (!auth.success) {
      return NextResponse.json(
        { error: auth.error || "Authentication required." },
        { status: auth.reason === "unauthenticated" ? 401 : 403 }
      );
    }

    const { leadId } = await params;
    if (!leadId) {
      return NextResponse.json({ error: "leadId is required." }, { status: 400 });
    }

    const [leadRes, eventsRes] = await Promise.all([
      fetchOutreachLeadById(leadId),
      fetchOutreachLeadEvents(leadId),
    ]);

    if (leadRes.status === "permission_denied") {
      return NextResponse.json({ error: leadRes.error || "Permission denied." }, { status: 403 });
    }
    if (leadRes.status === "connection_error") {
      return NextResponse.json({ error: leadRes.error || "Failed to load lead." }, { status: 500 });
    }
    if (!leadRes.data) {
      return NextResponse.json({ error: "Lead not found." }, { status: 404 });
    }

    return NextResponse.json(
      {
        success: true,
        lead: leadRes.data,
        events: eventsRes.data || [],
      },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  } catch (err: any) {
    console.error("[api/outreach/leads/[leadId] GET] Error:", err);
    return NextResponse.json(
      { error: "An unexpected error occurred while loading lead details." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ leadId: string }> }
) {
  try {
    const csrfError = validateSameOriginRequest(req);
    if (csrfError) {
      return NextResponse.json({ error: csrfError }, { status: 403 });
    }

    const auth = await getAuthenticatedOwner();
    if (!auth.success) {
      return NextResponse.json(
        { error: auth.error || "Authentication required." },
        { status: auth.reason === "unauthenticated" ? 401 : 403 }
      );
    }

    const { leadId } = await params;
    if (!leadId) {
      return NextResponse.json({ error: "leadId is required." }, { status: 400 });
    }

    const body = await req.json().catch(() => ({}));
    if (typeof body.approved_text !== "string") {
      return NextResponse.json(
        { error: "Bad Request: approved_text string is required." },
        { status: 400 }
      );
    }

    const result = await saveOutreachLeadDraft(leadId, body.approved_text);
    if (!result.success) {
      return NextResponse.json({ error: result.error || "Failed to save draft." }, { status: 400 });
    }

    return NextResponse.json(
      {
        success: true,
        lead: result.lead,
        event: result.event,
      },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  } catch (err: any) {
    console.error("[api/outreach/leads/[leadId] PATCH] Error:", err);
    return NextResponse.json(
      { error: "An unexpected error occurred while saving the draft." },
      { status: 500 }
    );
  }
}

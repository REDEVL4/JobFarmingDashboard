import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedOwner, validateSameOriginRequest } from "@/lib/supabase/server";
import { transitionOutreachLead } from "@/lib/data-service";

export const dynamic = "force-dynamic";

const ALLOWED_OWNER_TARGETS = new Set([
  "approved",
  "rejected",
  "drafting",
  "awaiting_approval",
  "closed",
]);

export async function POST(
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
    const toState = typeof body.to_state === "string" ? body.to_state.trim() : "";
    if (!toState || !ALLOWED_OWNER_TARGETS.has(toState)) {
      return NextResponse.json(
        { error: "Bad Request: valid to_state is required ('approved', 'rejected', 'drafting')." },
        { status: 400 }
      );
    }

    const result = await transitionOutreachLead({
      leadId,
      toState,
      eventType: typeof body.event_type === "string" ? body.event_type : "state_change",
      note: typeof body.note === "string" ? body.note : null,
      payload: body.payload && typeof body.payload === "object" ? body.payload : {},
      runId: typeof body.run_id === "string" ? body.run_id : null,
      approvedText: typeof body.approved_text === "string" ? body.approved_text : undefined,
    });

    if (!result.success) {
      return NextResponse.json(
        { error: result.error || "Failed to transition lead." },
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        lead: result.lead,
        event: result.event,
        events: result.events,
      },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  } catch (err: any) {
    console.error("[api/outreach/leads/[leadId]/transition POST] Error:", err);
    return NextResponse.json(
      { error: "An unexpected error occurred while transitioning lead state." },
      { status: 500 }
    );
  }
}

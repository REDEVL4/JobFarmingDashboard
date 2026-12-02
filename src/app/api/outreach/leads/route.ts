import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedOwner } from "@/lib/supabase/server";
import { fetchOutreachLeads, fetchOutreachLeadCounts } from "@/lib/data-service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const auth = await getAuthenticatedOwner();
    if (!auth.success) {
      return NextResponse.json(
        { error: auth.error || "Authentication required." },
        { status: auth.reason === "unauthenticated" ? 401 : 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const state = searchParams.get("state") || "awaiting_approval";

    const [leadsRes, countsRes] = await Promise.all([
      fetchOutreachLeads(state),
      fetchOutreachLeadCounts(),
    ]);

    if (leadsRes.status === "permission_denied" || leadsRes.status === "unauthenticated") {
      return NextResponse.json(
        { error: leadsRes.error || "Permission denied." },
        { status: 403 }
      );
    }

    if (leadsRes.status === "connection_error") {
      return NextResponse.json(
        { error: leadsRes.error || "Failed to load leads." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        data: leadsRes.data,
        counts: countsRes.data,
      },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  } catch (err: any) {
    console.error("[api/outreach/leads GET] Error:", err);
    return NextResponse.json(
      { error: "An unexpected error occurred while fetching outreach leads." },
      { status: 500 }
    );
  }
}

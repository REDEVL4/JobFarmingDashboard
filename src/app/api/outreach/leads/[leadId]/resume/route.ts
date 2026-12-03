import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedOwner } from "@/lib/supabase/server";
import { fetchOutreachLeadById } from "@/lib/data-service";
import {
  BOT_LOCAL_RESUME_ERROR,
  classifyResumeStoragePath,
} from "@/lib/outreach-helpers";
import { resolveOutreachAttachment } from "@/lib/outreach-storage";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ leadId: string }> }
) {
  try {
    const auth = await getAuthenticatedOwner();
    if (!auth.success) {
      return NextResponse.json(
        { error: auth.error || "Unauthorized: Active owner session required." },
        { status: auth.reason === "unauthenticated" ? 401 : 403 }
      );
    }

    const { leadId } = await params;
    if (!leadId || !leadId.trim()) {
      return NextResponse.json({ error: "leadId is required." }, { status: 400 });
    }

    const leadRes = await fetchOutreachLeadById(leadId.trim());
    if (leadRes.status === "permission_denied") {
      return NextResponse.json(
        { error: leadRes.error || "Permission denied." },
        { status: 403 }
      );
    }
    if (leadRes.status === "connection_error") {
      return NextResponse.json(
        { error: leadRes.error || "Failed to load lead." },
        { status: 500 }
      );
    }
    if (!leadRes.data) {
      return NextResponse.json({ error: "Lead not found." }, { status: 404 });
    }

    const classified = classifyResumeStoragePath(leadRes.data.resume_path);

    if (classified.kind === "empty") {
      return NextResponse.json(
        { error: "No resume_path is set for this lead." },
        { status: 404 }
      );
    }

    if (classified.kind === "traversal") {
      return NextResponse.json(
        { error: "Invalid storage path traversal." },
        { status: 400 }
      );
    }

    if (classified.kind === "local_bot_path") {
      return NextResponse.json(
        { error: BOT_LOCAL_RESUME_ERROR },
        { status: 409, headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
      );
    }

    const resolved = await resolveOutreachAttachment(auth.client, classified.cleanPath, 3600);

    if (resolved.kind === "not_found") {
      return NextResponse.json(
        { error: resolved.error },
        { status: 404, headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
      );
    }

    if (resolved.kind === "blob") {
      return new Response(resolved.data, {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="${encodeURIComponent(resolved.fileName)}"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    return NextResponse.json(
      {
        success: true,
        signedUrl: resolved.signedUrl,
        fileName: resolved.fileName,
        path: classified.cleanPath,
      },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  } catch (err: any) {
    console.error("[api/outreach/leads/[leadId]/resume GET] Error:", err);
    return NextResponse.json(
      { error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}

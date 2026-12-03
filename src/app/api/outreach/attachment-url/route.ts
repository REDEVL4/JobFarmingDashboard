import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedOwner } from "@/lib/supabase/server";
import { resolveOutreachAttachment, OUTREACH_DOCS_BUCKET } from "@/lib/outreach-storage";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const auth = await getAuthenticatedOwner();
    if (!auth.success) {
      return NextResponse.json(
        { error: "Unauthorized: Active owner session required." },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const storagePath = searchParams.get("path");
    const format = searchParams.get("format");
    const wantsJson = format === "json" || request.headers.get("accept")?.includes("application/json");

    if (!storagePath) {
      return NextResponse.json(
        { error: "Missing required query parameter: path" },
        { status: 400 }
      );
    }

    // Clean and validate storage path
    const cleanPath = storagePath.trim();
    if (cleanPath.includes("..")) {
      return NextResponse.json(
        { error: "Invalid storage path traversal." },
        { status: 400 }
      );
    }

    // Generate signed URL (valid for 1 hour) or fallback stream via shared resolver
    const resolved = await resolveOutreachAttachment(auth.client, cleanPath, 3600);

    if (resolved.kind === "not_found") {
      return NextResponse.json({ error: resolved.error }, { status: 404 });
    }

    if (resolved.kind === "blob") {
      return new Response(resolved.data, {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="${encodeURIComponent(resolved.fileName)}"`,
          "Cache-Control": "private, max-age=3600",
        },
      });
    }

    if (wantsJson) {
      return NextResponse.json({
        success: true,
        signedUrl: resolved.signedUrl,
      });
    }

    return NextResponse.redirect(resolved.signedUrl);
  } catch (err: any) {
    console.error("[attachment-url] Exception:", err);
    return NextResponse.json(
      { error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await getAuthenticatedOwner();
    if (!auth.success) {
      return NextResponse.json(
        { error: "Unauthorized: Active owner session required." },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const storagePath = body.path;

    if (!storagePath || typeof storagePath !== "string") {
      return NextResponse.json(
        { error: "Missing or invalid 'path' in request body." },
        { status: 400 }
      );
    }

    const cleanPath = storagePath.trim();
    if (cleanPath.includes("..")) {
      return NextResponse.json(
        { error: "Invalid storage path traversal." },
        { status: 400 }
      );
    }

    const { data: signedData, error: signError } = await auth.client.storage
      .from(OUTREACH_DOCS_BUCKET)
      .createSignedUrl(cleanPath, 3600);

    if (signError || !signedData?.signedUrl) {
      return NextResponse.json(
        { error: `Failed to create signed URL: ${signError?.message || "File not found"}` },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      signedUrl: signedData.signedUrl,
    });
  } catch (err: any) {
    console.error("[attachment-url POST] Exception:", err);
    return NextResponse.json(
      { error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}

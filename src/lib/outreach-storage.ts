import type { SupabaseClient } from "@supabase/supabase-js";

export const OUTREACH_DOCS_BUCKET = "jobbot-application-docs";

export type BucketAttachmentResolution =
  | { kind: "signed_url"; signedUrl: string; fileName: string }
  | { kind: "blob"; data: Blob; fileName: string }
  | { kind: "not_found"; error: string };

/**
 * Shared signed-URL / fallback-download resolver for objects in `jobbot-application-docs`.
 */
export async function resolveOutreachAttachment(
  client: SupabaseClient,
  cleanPath: string,
  expiresInSeconds: number = 3600
): Promise<BucketAttachmentResolution> {
  const fileName = cleanPath.split(/[/\\]+/).filter(Boolean).pop() || "document.pdf";

  const { data: signedData, error: signError } = await client.storage
    .from(OUTREACH_DOCS_BUCKET)
    .createSignedUrl(cleanPath, expiresInSeconds);

  if (!signError && signedData?.signedUrl) {
    return {
      kind: "signed_url",
      signedUrl: signedData.signedUrl,
      fileName,
    };
  }

  console.warn("[outreach-storage] createSignedUrl failed:", signError?.message);

  const { data: fileData, error: dlError } = await client.storage
    .from(OUTREACH_DOCS_BUCKET)
    .download(cleanPath);

  if (dlError || !fileData) {
    return {
      kind: "not_found",
      error: `Failed to retrieve attachment: ${signError?.message || dlError?.message || "File unavailable"}`,
    };
  }

  return {
    kind: "blob",
    data: fileData,
    fileName,
  };
}

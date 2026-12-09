export type ApplicationDocumentRow = {
  id: string;
  application_id?: string | null;
  doc_type?: string | null;
  original_filename?: string | null;
};

export type LinkedDocument = {
  id: string;
  name: string;
  type: string;
  url: string;
};

export type ResolvedApplicationDocuments = {
  resumeUrl?: string;
  resumeFileName: string;
  coverLetterUrl?: string;
  documents: LinkedDocument[];
};

const RESUME_FILE_FALLBACK = "Tailored Resume (PDF)";

function cleanId(id: string | null | undefined): string | undefined {
  if (typeof id !== "string") return undefined;
  const trimmed = id.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function documentUrl(id: string): string {
  return `/api/documents/${id}`;
}

export function indexDocuments(docs: ApplicationDocumentRow[]): {
  docsByApp: Map<string, ApplicationDocumentRow[]>;
  docsById: Map<string, ApplicationDocumentRow>;
} {
  const docsByApp = new Map<string, ApplicationDocumentRow[]>();
  const docsById = new Map<string, ApplicationDocumentRow>();

  for (const doc of docs) {
    const id = cleanId(doc?.id);
    if (!id) continue;
    docsById.set(id, doc);
    const applicationId = cleanId(doc.application_id);
    if (!applicationId) continue;
    const existing = docsByApp.get(applicationId);
    if (existing) existing.push(doc);
    else docsByApp.set(applicationId, [doc]);
  }

  return { docsByApp, docsById };
}

function linkedName(doc: ApplicationDocumentRow): string {
  return doc.original_filename || (doc.doc_type === "resume" ? "Resume (PDF)" : "Cover Letter (PDF)");
}

/**
 * Prefer a loaded document row. When the row was past the page cap, still
 * build Resume and Cover letter links from the application's own foreign keys.
 * `/api/documents/[id]` loads a single document, so the link works without the list.
 */
export function resolveApplicationDocuments(
  item: {
    id: string;
    resume_document_id?: string | null;
    cover_letter_document_id?: string | null;
  },
  docsByApp: Map<string, ApplicationDocumentRow[]>,
  docsById: Map<string, ApplicationDocumentRow>
): ResolvedApplicationDocuments {
  const appDocs = [...(docsByApp.get(item.id) ?? [])];
  const included = new Set(appDocs.map((doc) => cleanId(doc.id)).filter((id): id is string => Boolean(id)));

  const resumeId = cleanId(item.resume_document_id);
  const coverId = cleanId(item.cover_letter_document_id);

  const resumeDoc =
    appDocs.find((doc) => doc.doc_type === "resume") || (resumeId ? docsById.get(resumeId) : undefined);
  const coverDoc =
    appDocs.find((doc) => doc.doc_type === "cover_letter") ||
    (coverId ? docsById.get(coverId) : undefined);

  const resolvedResumeId = cleanId(resumeDoc?.id) || resumeId;
  const resolvedCoverId = cleanId(coverDoc?.id) || coverId;

  const ensure = (
    id: string | undefined,
    doc: ApplicationDocumentRow | undefined,
    docType: "resume" | "cover_letter"
  ) => {
    if (!id || included.has(id)) return;
    appDocs.push({
      id,
      application_id: item.id,
      doc_type: doc?.doc_type || docType,
      original_filename: doc?.original_filename ?? null,
    });
    included.add(id);
  };

  ensure(resolvedResumeId, resumeDoc, "resume");
  ensure(resolvedCoverId, coverDoc, "cover_letter");

  return {
    resumeUrl: resolvedResumeId ? documentUrl(resolvedResumeId) : undefined,
    resumeFileName: resumeDoc?.original_filename || RESUME_FILE_FALLBACK,
    coverLetterUrl: resolvedCoverId ? documentUrl(resolvedCoverId) : undefined,
    documents: appDocs.map((doc) => ({
      id: doc.id,
      name: linkedName(doc),
      type: doc.doc_type || "other",
      url: documentUrl(doc.id),
    })),
  };
}

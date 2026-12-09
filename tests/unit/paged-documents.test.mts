import test from "node:test";
import assert from "node:assert/strict";
import { fetchAllRows, POSTGREST_PAGE_SIZE } from "../../src/lib/supabase-page.ts";
import {
  indexDocuments,
  resolveApplicationDocuments,
  type ApplicationDocumentRow,
} from "../../src/lib/application-documents.ts";

const NOBLESOFT_APP = "57eceb69-a857-4e7c-91cc-e22f68da1631";
const NOBLESOFT_RESUME = "51131b3d-48db-4992-9158-823ae452893c";
const NOBLESOFT_COVER = "57edc683-1635-4d51-8e9c-a171bbe32a26";
const EXPERIAN_APP = "34b4f479-6a9d-4031-8986-c06bbfa1ea21";
const EXPERIAN_RESUME = "2fcf1468-d47e-45c5-ae8a-915927aeebb2";

function pageOf<T>(rows: T[], from: number, to: number): T[] {
  return rows.slice(from, to + 1);
}

test("fetchAllRows keeps rows past the PostgREST 1000-row cap", async () => {
  const total = 1045;
  const rows: ApplicationDocumentRow[] = Array.from({ length: total }, (_, index) => ({
    id: `doc-${String(index).padStart(4, "0")}`,
    application_id: `app-${index}`,
    doc_type: "resume",
    original_filename: `resume-${index}.pdf`,
  }));
  rows[1000] = {
    id: NOBLESOFT_RESUME,
    application_id: NOBLESOFT_APP,
    doc_type: "resume",
    original_filename: "Govardhan_Narala_Resume_Noblesoft_DotNetDeveloper.pdf",
  };
  rows[1001] = {
    id: NOBLESOFT_COVER,
    application_id: NOBLESOFT_APP,
    doc_type: "cover_letter",
    original_filename: "Govardhan_Narala_CoverLetter_Noblesoft_DotNetDeveloper.pdf",
  };
  rows[1044] = {
    id: EXPERIAN_RESUME,
    application_id: EXPERIAN_APP,
    doc_type: "resume",
    original_filename: "Govardhan_Narala_Resume_Experian_SoftwareEngineer.pdf",
  };

  const calls: Array<[number, number]> = [];
  const result = await fetchAllRows<ApplicationDocumentRow>(async (from, to) => {
    calls.push([from, to]);
    return { data: pageOf(rows, from, to), error: null };
  });

  assert.equal(result.error, null);
  assert.equal(result.data.length, total);
  assert.deepEqual(calls, [
    [0, POSTGREST_PAGE_SIZE - 1],
    [POSTGREST_PAGE_SIZE, POSTGREST_PAGE_SIZE * 2 - 1],
  ]);
  assert.equal(result.data[1000].id, NOBLESOFT_RESUME);
  assert.equal(result.data[1044].id, EXPERIAN_RESUME);

  const indexed = indexDocuments(result.data);
  const noblesoft = resolveApplicationDocuments(
    {
      id: NOBLESOFT_APP,
      resume_document_id: NOBLESOFT_RESUME,
      cover_letter_document_id: NOBLESOFT_COVER,
    },
    indexed.docsByApp,
    indexed.docsById
  );
  assert.equal(noblesoft.resumeUrl, `/api/documents/${NOBLESOFT_RESUME}`);
  assert.equal(noblesoft.coverLetterUrl, `/api/documents/${NOBLESOFT_COVER}`);
  assert.equal(noblesoft.resumeFileName, "Govardhan_Narala_Resume_Noblesoft_DotNetDeveloper.pdf");
  assert.deepEqual(
    noblesoft.documents.map((doc) => doc.id),
    [NOBLESOFT_RESUME, NOBLESOFT_COVER]
  );

  const experian = resolveApplicationDocuments(
    {
      id: EXPERIAN_APP,
      resume_document_id: EXPERIAN_RESUME,
      cover_letter_document_id: null,
    },
    indexed.docsByApp,
    indexed.docsById
  );
  assert.equal(experian.resumeUrl, `/api/documents/${EXPERIAN_RESUME}`);
  assert.equal(experian.coverLetterUrl, undefined);
  assert.equal(experian.resumeFileName, "Govardhan_Narala_Resume_Experian_SoftwareEngineer.pdf");
});

test("an exact page still requests the next page and stops when it is empty", async () => {
  const rows = Array.from({ length: POSTGREST_PAGE_SIZE }, (_, index) => ({ id: `row-${index}` }));
  let calls = 0;
  const result = await fetchAllRows(async (from, to) => {
    calls += 1;
    return { data: pageOf(rows, from, to), error: null };
  });
  assert.equal(result.error, null);
  assert.equal(result.data.length, POSTGREST_PAGE_SIZE);
  assert.equal(calls, 2);
});

test("a later page error discards the partial read instead of hiding the rest", async () => {
  const result = await fetchAllRows(
    async (from) => {
      if (from === 0) return { data: [{ id: "a" }, { id: "b" }], error: null };
      return { data: null, error: { message: "permission denied by policy", code: "42501" } };
    },
    { pageSize: 2 }
  );
  assert.equal(result.data.length, 0);
  assert.equal(result.error?.code, "42501");
});

test("a repeated page is reported instead of looping", async () => {
  const page = [{ id: "same" }, { id: "other" }];
  const result = await fetchAllRows(async () => ({ data: page, error: null }), {
    pageSize: 2,
    maxPages: 5,
  });
  assert.equal(result.data.length, 0);
  assert.match(result.error?.message ?? "", /stalled/);
});

test("paging stops with an error when the page budget is exhausted", async () => {
  let n = 0;
  const result = await fetchAllRows(
    async () => ({
      data: [{ id: `row-${n++}` }, { id: `row-${n++}` }],
      error: null,
    }),
    { pageSize: 2, maxPages: 3 }
  );
  assert.equal(result.data.length, 0);
  assert.match(result.error?.message ?? "", /exceeded 3 pages/);
});

test("Resume and Cover letter links fall back to the application foreign keys", () => {
  const indexed = indexDocuments([]);
  const noblesoft = resolveApplicationDocuments(
    {
      id: NOBLESOFT_APP,
      resume_document_id: NOBLESOFT_RESUME,
      cover_letter_document_id: NOBLESOFT_COVER,
    },
    indexed.docsByApp,
    indexed.docsById
  );
  assert.equal(noblesoft.resumeUrl, `/api/documents/${NOBLESOFT_RESUME}`);
  assert.equal(noblesoft.coverLetterUrl, `/api/documents/${NOBLESOFT_COVER}`);
  assert.equal(noblesoft.resumeFileName, "Tailored Resume (PDF)");
  assert.deepEqual(
    noblesoft.documents.map((doc) => ({ id: doc.id, type: doc.type, url: doc.url })),
    [
      { id: NOBLESOFT_RESUME, type: "resume", url: `/api/documents/${NOBLESOFT_RESUME}` },
      { id: NOBLESOFT_COVER, type: "cover_letter", url: `/api/documents/${NOBLESOFT_COVER}` },
    ]
  );

  const experian = resolveApplicationDocuments(
    {
      id: EXPERIAN_APP,
      resume_document_id: `  ${EXPERIAN_RESUME}  `,
      cover_letter_document_id: "   ",
    },
    indexed.docsByApp,
    indexed.docsById
  );
  assert.equal(experian.resumeUrl, `/api/documents/${EXPERIAN_RESUME}`);
  assert.equal(experian.coverLetterUrl, undefined);
  assert.equal(experian.documents.length, 1);
});

test("a loaded document is not duplicated when the foreign key points at it", () => {
  const indexed = indexDocuments([
    {
      id: NOBLESOFT_RESUME,
      application_id: NOBLESOFT_APP,
      doc_type: "resume",
      original_filename: "Govardhan_Narala_Resume_Noblesoft_DotNetDeveloper.pdf",
    },
  ]);
  const resolved = resolveApplicationDocuments(
    {
      id: NOBLESOFT_APP,
      resume_document_id: NOBLESOFT_RESUME,
      cover_letter_document_id: null,
    },
    indexed.docsByApp,
    indexed.docsById
  );
  assert.equal(resolved.documents.length, 1);
  assert.equal(resolved.resumeUrl, `/api/documents/${NOBLESOFT_RESUME}`);
  assert.equal(resolved.coverLetterUrl, undefined);
});

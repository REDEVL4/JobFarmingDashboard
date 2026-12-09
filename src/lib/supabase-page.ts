/**
 * PostgREST returns at most `db-max-rows` per response (1,000 on this project).
 * A select without `.range()` silently drops every row past that cap.
 * Page with a stable unique order until a short page comes back.
 */
export const POSTGREST_PAGE_SIZE = 1000;

const DEFAULT_MAX_PAGES = 100;

export type PagedQueryError = {
  message: string;
  code?: string;
};

export type PagedQueryResult<T> = {
  data: T[] | null;
  error: PagedQueryError | null;
};

export type FetchAllRowsOptions = {
  pageSize?: number;
  maxPages?: number;
};

/**
 * `fetchPage` must apply `.range(from, to)` on a fresh query each call.
 * `from`/`to` are inclusive, matching PostgREST. Order the query by a unique
 * key before ranging so pages do not skip or repeat rows.
 */
export async function fetchAllRows<T extends { id?: string | null }>(
  fetchPage: (from: number, to: number) => PromiseLike<PagedQueryResult<T>>,
  options: FetchAllRowsOptions = {}
): Promise<{ data: T[]; error: PagedQueryError | null }> {
  const pageSize = options.pageSize ?? POSTGREST_PAGE_SIZE;
  const maxPages = options.maxPages ?? DEFAULT_MAX_PAGES;

  if (!Number.isInteger(pageSize) || pageSize < 1) {
    return { data: [], error: { message: "pageSize must be a positive integer" } };
  }
  if (!Number.isInteger(maxPages) || maxPages < 1) {
    return { data: [], error: { message: "maxPages must be a positive integer" } };
  }

  const rows: T[] = [];
  const seenPageStarts = new Set<string>();

  for (let pageIndex = 0; pageIndex < maxPages; pageIndex++) {
    const from = pageIndex * pageSize;
    const to = from + pageSize - 1;
    const { data, error } = await fetchPage(from, to);
    if (error) {
      return { data: [], error };
    }

    const page = data ?? [];
    if (page.length === 0) {
      return { data: rows, error: null };
    }

    const startId = page[0]?.id;
    if (typeof startId === "string" && startId.length > 0) {
      if (seenPageStarts.has(startId)) {
        return {
          data: [],
          error: {
            message:
              "Paged read stalled on a repeated page. The query needs a stable unique order before range().",
          },
        };
      }
      seenPageStarts.add(startId);
    }

    rows.push(...page);
    if (page.length < pageSize) {
      return { data: rows, error: null };
    }
  }

  return {
    data: [],
    error: {
      message: `Paged read exceeded ${maxPages} pages of ${pageSize} rows.`,
    },
  };
}

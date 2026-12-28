import type { PostgrestError } from "@supabase/supabase-js";

const PAGE = 1000; // Supabase returns at most 1000 rows per request (max_rows)

const TOGETHER = 4;

/** Reads every page of a query: the first alone, then a few at a time. The query must have a unique sort order. */
export async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: PostgrestError | null }>
): Promise<{ data: T[]; error: PostgrestError | null }> {
  const all: T[] = [];
  for (let next = 0, n = 1; ; next += n, n = TOGETHER) {
    const pages = await Promise.all(Array.from({ length: n }, (_, i) => page((next + i) * PAGE, (next + i + 1) * PAGE - 1)));
    for (const { data, error } of pages) {
      if (error) return { data: [], error };
      all.push(...(data as T[]));
      if (data!.length < PAGE) return { data: all, error: null };
    }
  }
}

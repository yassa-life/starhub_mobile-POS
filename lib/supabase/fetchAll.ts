import type { PostgrestError } from "@supabase/supabase-js";

const PAGE = 1000; // Supabase returns at most 1000 rows per request (max_rows)

/** Reads every page of a query. The query must have a unique sort order. */
export async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: PostgrestError | null }>
): Promise<{ data: T[]; error: PostgrestError | null }> {
  const all: T[] = [];
  for (;;) {
    const { data, error } = await page(all.length, all.length + PAGE - 1);
    if (error) return { data: [], error };
    all.push(...(data as T[]));
    if (data!.length < PAGE) return { data: all, error: null };
  }
}

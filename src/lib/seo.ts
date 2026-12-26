// ─── SEO tab data: Google Search Console reports for the website ───
// Written by the weekly Claude task (supabase/migrations/20261223120000_seo_snapshots.sql);
// the app only reads, and never calls OpenSEO itself.

import { supabase } from '@/lib/supabase';
import { dbError } from '@/lib/db-error';
import type { SeoSnapshot } from '@/utils/seo';

/** The latest reports, newest first: enough of each kind to compare with the one before. */
export async function getSeoSnapshots(): Promise<SeoSnapshot[]> {
  const read = (kind: SeoSnapshot['kind']) => supabase
    .from('seo_snapshots')
    .select('property, kind, period_start, period_end, payload, fetched_at')
    .eq('kind', kind)
    .order('period_end', { ascending: false })
    .limit(2);
  const results = await Promise.all([read('index'), read('search')]);
  for (const { error } of results) if (error) throw dbError(error);
  return results.flatMap(({ data }) => (data ?? []) as SeoSnapshot[]);
}

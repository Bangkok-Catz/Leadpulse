# SEO tab: the weekly Google Search Console pull

Growth → SEO shows two things about vgsaveur.com: which pages Google has, and what people search. Both come from Google Search Console, read through the OpenSEO connector.

LeadPulse never calls OpenSEO and holds no key, and no address in the app can spend research credits. Every Monday morning (Bangkok), a Claude scheduled task (`seo-weekly-pull` in the Claude desktop app) reads the numbers and saves them to `seo_snapshots` (Supabase project `mkyhikarlxuwvprjabbi`). The app only reads that table.

The task runs while the Claude app is open; if the app is closed on Monday, it runs on the next launch.

## What the task does

1. **Pages to check:** every English page in the sitemap except `agents.md`, plus four Thai ones (home, shop, unsalted and salted butter). That was 36 pages on 2026-12-23.
2. **Index check:** `inspect_urls`, 10 addresses at a time. One row is saved with `kind = 'index'`; both period dates are the day of the check.
3. **Search numbers:** `get_search_console_performance` for the last 28 days, by date, by query (top 10) and by page (top 10). One row is saved with `kind = 'search'`; the period dates are the ones Google returns.

Both tools are free. The task may not use any other OpenSEO tool, because the research tools spend credits.

The key is `(property, kind, period_end)`, so a rerun on the same day overwrites rather than duplicates.

## Rules the page follows

- **No numbers is not zero.** With no days in the `search` row, the card shows dashes and says it is waiting for Google.
- **A failed read saves nothing.** The last good row stays, and the page always shows its date. After more than 10 days it says the Monday check hasn't run.
- **Google's wording is stored as it came** (`verdict`, `coverage`) and put in plain words by `coverageReason` in `src/utils/seo.ts`. Only the verdict `PASS` counts as "in Google".
- **Totals are added up in the app** from the daily rows. The average place is weighted by how often the site was shown each day.
- **Fix first** lists the home page, products and recipes Google doesn't have. Other missing pages are only named.
- **Links** go to `search.google.com` only, whatever the row says.

## Privacy

The app has no login, so anyone with its address can read this table, as with the social numbers. It holds website numbers only. The task leaves out any search query containing a person's name, phone number, email or home address, and never sends CRM data to OpenSEO.

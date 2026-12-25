# Laya: more business types in the prospect fit set (2026-12-24)

Question: Laya knew three business types (plant-based, grocery, bakery), so a hotel or an
importer had to be forced into one of them or into "no fit". Does asking about more types,
with the same model, name more prospects correctly?

Labels were written by hand from each account's name, industry and tags; the fresh set's before
Laya ran on it. Counts only here; the accounts stay out of this public repo. Nothing was saved to the CRM.

- **Tryout (59) and held back (60)**: used while choosing the new questions.
- **Fresh (87)**: never used before. Prospects with no industry or tags, or that could not be
  labelled, were left out.

"Right" means the right type, or no type when none applies; an account that is honestly two things
has two accepted labels. "Buyers found" are accounts whose main label is plant-based, grocery,
bakery, hotel or fine dining and that were called a fit. "Non-buyers let in" are accounts with no
such label that were called a fit.

| Version | Tryout right | Held back right | Fresh right | Fresh buyers found | Fresh non-buyers let in |
|---|---|---|---|---|---|
| Before: 3 questions | 36/59 | 35/60 | 53/87 | 47/60 | 7/18 |
| 8 questions, highest wins | 45/59 | 48/60 | 55/87 | 44/60 | 5/18 |
| 8 questions, a factory that also reads as a bakery is a bakery | 46/59 | 49/60 | 62/87 | 52/60 | 6/18 |
| 7 questions, no factory question | 47/59 | 50/60 | 63/87 | 52/60 | 5/18 |
| **Shipped: 7 questions, fine dining and school from 0.50** | 49/59 | 51/60 | 68/87 | 52/60 | 4/18 |

What was decided when:

- The factory rule was fixed before the fresh run: keep "gives way to bakery" if it was no worse
  than plain eight on right type and found at least as many buyers. It passed (62 against 55, 52
  against 44).
- Leaving the factory question out was on the list before the run too, and did as well with one
  question and one rule less, so it shipped instead. The cost: a factory is no longer named. It
  shows as no fit, or as a buyer type if it reads like one.
- The 0.50 cut-off for fine dining and for school was chosen **after** seeing the fresh answers.
  The honest blind result is therefore the row above it, 63/87. The last row describes the shipped
  rule on accounts it was tuned on, and will flatter it.

## Importers count as buyers (Pat, 2026-12-24, after the runs above)

The table above treats an importer as a non-buyer. Pat then decided importers are a fit, so
`importer_distributor` joined `buyer_types`. Questions, cut-offs and the type picked for each account
are unchanged; only who counts as a buyer moved. The same answers, recounted:

| Version | Fresh right | Fresh buyers found | Fresh non-buyers let in |
|---|---|---|---|
| Before: 3 questions | 53/87 | 51/67 | 4/13 |
| 7 questions, 0.30 for all (blind) | 63/87 | 62/67 | 5/13 |
| **Shipped: fine dining and school from 0.50** | 68/87 | 62/67 | 4/13 |

All 7 importers in the fresh set were named as importers. A cooking school is now the only type that
is named but is not a fit.

## A school that also bakes counts as a buyer (Pat, 2026-12-24, after going live)

Judging the 208 live prospects again turned four pastry and baking schools from "bakery" into "cooking
school", so they stopped being a fit. Pat decided a school that also reads as a bakery is a fit:
`fit_if_also` in `laya-cutoffs.json`. It keeps the name "Cooking school" and is ordered by its bakery
score. On the live prospects this brings back those four and changes nothing else (179 to 183 fits). The
other three named schools, two of them really caterers, score under 0.30 on bakery and stay out.
Chosen after seeing the answers, so not blind-tested; the table above does not include it.

Still wrong on the fresh set: 10 of 21 grocers, mostly organic and vegan shops, and some caterers. Laya sees
only name, industry and tags, so an account with thin tags stays a guess.

Running it: seven questions instead of three per account. The server peaked at 307 MB of memory
in a test run with the new questions (329 MB was the highest seen for the old set). Same 809 MB
model on disk, nothing new installed.

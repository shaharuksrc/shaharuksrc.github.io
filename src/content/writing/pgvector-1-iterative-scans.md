---
title: "pgvector 1.0 turns on iterative scans for HNSW: what your filtered queries do now"
label: pgvector 1.0 filters
summary: "pgvector 1.0 makes strict_order iterative scans the default for HNSW. On 200,000 synthetic 128-dimension rows with LIMIT 10 and default settings, every query at 0.5% selectivity returned 10 rows, but recall was 0.643 on clustered data (0.870 with no filter) and 0.994 on unclustered data (0.975 with no filter)."
category: databases
tags: [pgvector, hnsw, vector, query-planning, postgresql]
date: 2026-12-31
---

pgvector 1.0 turns on iterative scans for HNSW by default, so a filtered query on that index now fills its `LIMIT` unless the filter is very selective or tied to distance. On 200,000 synthetic rows of 128 dimensions, with `ef_search` 40, `LIMIT 10`, the HNSW plan forced and a filter unrelated to distance, every query returned 10 rows down to 0.2% selectivity. Recall and cost need their own check. At 0.5%, recall was 0.643 on clustered data (0.870 with no filter) and 0.994 on unclustered data (0.975 with no filter).

## Key points

- pgvector 1.0.0 changes `hnsw.iterative_scan` from `off` to `strict_order`, for HNSW only. With `LIMIT 10` at 0.5% selectivity on 200,000 synthetic rows, that raised recall from 0.019 to 0.643 (clustered) and from 0.029 to 0.994 (unclustered), for about 20 times the buffer accesses.
- For a filter unrelated to distance, about half of queries return fewer than `LIMIT` rows at a selectivity near `LIMIT / 20,000` (0.05% for `LIMIT 10` at default settings).
- On the clustered data, a filter on the cluster farthest from the query (a deliberate worst case, about 0.5% of rows) returned 3.89 of 10 rows on average, at 0.017 recall.
- At the default `work_mem` of 4 MB, raising `hnsw.max_scan_tuples` fourfold on its own moved the stopping point by 6% or less.
- The planner's HNSW cost ignores the scan mode. At 0.5% selectivity it chose HNSW, which made about 20 times the buffer accesses of exact search through a B-tree on the filter column.

## What changed in 1.0

An HNSW scan collects `ef_search` candidates, and Postgres applies the `WHERE` clause afterwards. With iterative scans off, a filter that keeps a share `s` of the rows leaves about `ef_search x s` of them, as [ji_ai's post](https://dev.to/ji_ai/pgvector-hnsw-filtering-returned-0-rows-for-52-of-my-400-queries-ghp) also works out. At the default of 40 and 1% selectivity, that is 0.4 rows on average.

The [1.0.0 changelog](https://raw.githubusercontent.com/pgvector/pgvector/master/CHANGELOG.md) enables iterative scans for HNSW, and the [source](https://raw.githubusercontent.com/pgvector/pgvector/v1.0.0/src/hnsw.c) sets the mode to `strict_order`.

## How the scan continues, and what stops it

The logic is in [`hnswscan.c`](https://raw.githubusercontent.com/pgvector/pgvector/v1.0.0/src/hnswscan.c). The first pass searches layer 0 and keeps the rejected candidates in a heap. When the batch is used up, the scan takes up to `ef_search` of the nearest rejected candidates as new entry points and searches again, with the same visited set.

It checks two limits, and only when a batch runs out:

- the tuples visited, against `hnsw.max_scan_tuples` (default 20,000)
- the memory allocated, against `work_mem` times `hnsw.scan_mem_multiplier` (default 1), as the [README](https://raw.githubusercontent.com/pgvector/pgvector/v1.0.0/README.md) describes

Reaching a limit ends exploration, not output. The scan still hands back the candidates left in the heap, nearest first.

In `strict_order`, a candidate closer than the last one the index scan handed to the executor is skipped, even if the filter rejected that last one. This keeps the output sorted and loses the row. The skip happens before the filter, so "Rows Removed by Filter" doesn't count it.

## Rows returned follow selectivity times tuples visited

I ran PostgreSQL 19.0 and pgvector 1.0.0 in a container with 4 CPUs and 2 GB on a laptop, with default HNSW build options and L2 distance. `shared_buffers` was 512 MB, parallel query and JIT were off, and `work_mem` and `random_page_cost` were at their defaults. Both datasets have the same shape:

- **Clustered:** 200 Gaussian clusters of about 1,000 rows, with independent noise in all 128 dimensions.
- **Unclustered:** 16 latent dimensions mapped to 128, plus a little noise.

The filter column `u` is a random permutation with a B-tree on it, so `u < 1000` matches exactly 1,000 rows. "Exact search" means `ORDER BY distance + 0`, which the vector index can't serve. At 10% selectivity and below it ran as a bitmap scan on `u`.

This table has the HNSW plan forced and covers 100 held-out queries. "Off" is the mode switched off on 1.0.0, not a run of 0.8. A short result has fewer than 10 rows. Paired values are clustered / unclustered throughout.

| Selectivity | Off: mean rows | Default: mean rows | Default: short results |
|---|---|---|---|
| 10% | 4.15 / 4.33 | 10.00 / 10.00 | 0 / 0 |
| 1% | 0.35 / 0.54 | 10.00 / 10.00 | 0 / 0 |
| 0.2% | 0.08 / 0.11 | 10.00 / 10.00 | 0 / 0 |
| 0.1% | 0.07 / 0.07 | 9.97 / 10.00 | 1 / 0 |
| 0.05% | 0.05 / 0.02 | 8.40 / 8.98 | 53 / 39 |
| 0.02% | 0.01 / 0.01 | 2.75 / 3.80 | 100 / 100 |

These queries share the same matching rows. With separate rows for each query, 46 and 56 results were short at 0.05%, so don't read the difference between the datasets as real. Unforced, the planner chose exact search at 0.3% and below, and every result was full.

If the scan visits `T` tuples before it stops, an independent filter should leave about `s x T` matches. [pgvector's own test](https://raw.githubusercontent.com/pgvector/pgvector/v1.0.0/test/t/043_hnsw_iterative_scan.pl) uses this scaling, and ji_ai worked out the 0.05% case. With separate matching rows and `LIMIT 100`, my counts agreed to within about 11%.

## At 4 MB of work_mem, raising one limit does almost nothing

To find `T`, I used a filter that matches nothing, so the scan runs until a limit stops it. "Rows Removed by Filter" in relaxed mode then approximates the tuples visited. These are means over 20 queries.

| `max_scan_tuples` | `scan_mem_multiplier` | Clustered | Unclustered |
|---|---|---|---|
| 20,000 | 1 | 20,257 | 20,142 |
| 20,000 | 4 | 20,257 | 20,142 |
| 80,000 | 1 | 21,461 | 20,651 |
| 80,000 | 4 | 80,075 | 80,054 |

In 2024 Andrew Kane [proposed 20,000](https://github.com/pgvector/pgvector/issues/678) as clearer than no limit, and noted that it was "right around where search will end with the default `work_mem`". Omkar Palika's [benchmark](https://github.com/OmkarPalika/pgvector-filtered-recall) found the same interaction in recall, on pgvector 0.8.6.

Raising both limits fourfold filled every result at 0.05% selectivity, and recall rose from 0.446 to 0.774 (clustered) and from 0.731 to 0.998 (unclustered). It took about 112,000 buffer accesses per query, against 103 for exact search.

## Recall at the new default depends on the data

Recall here is the share of the true top 10 that came back, with HNSW forced.

| Selectivity | Clustered: off | Strict | Relaxed | Unclustered: off | Strict | Relaxed |
|---|---|---|---|---|---|---|
| 100% | 0.870 | 0.870 | 0.870 | 0.975 | 0.975 | 0.975 |
| 10% | 0.380 | 0.873 | 0.931 | 0.433 | 0.948 | 0.985 |
| 1% | 0.031 | 0.835 | 0.939 | 0.054 | 0.991 | 1.000 |
| 0.5% | 0.019 | 0.643 | 0.831 | 0.029 | 0.994 | 0.997 |
| 0.1% | 0.007 | 0.513 | 0.579 | 0.007 | 0.902 | 0.903 |

With `LIMIT 100` at 1% selectivity every query returned 100 rows, but strict recall was only 0.527 (clustered) and 0.930 (unclustered).

For 9 of the 100 clustered queries, the unfiltered search found no true neighbour at all. At 1% selectivity those 9 averaged 0.011 recall with strict and 0.867 with relaxed. A likely cause, which I didn't trace, is a first batch from the wrong region, after which strict skips the closer rows. They don't explain the whole drop: at 0.5% the other 91 still averaged 0.691 with strict.

[Ahsan Farooq](https://dev.to/ahsanfarooq210/hybrid-search-and-reranking-for-rag-find-the-half-that-does-nothing-4dpj) and [Jaesol Shin](https://jaesolshin.com/posts/pgvector-1-0-pg-vectorsearch-0-3/) also measured strict below relaxed at 1% selectivity on 1.0.0, on different data.

## The planner doesn't price the extra work

The HNSW cost function reads `ef_search`, `m` and the tuple count, but not the scan mode or the limits. [Issue #1071](https://github.com/pgvector/pgvector/issues/1071) had already reported equal estimates across modes. I found zero difference over 1,100 query and filter pairs on each dataset.

This is what the planner chose with no plan type forced. Costs are from the clustered data, and the unclustered choices were the same.

| Selectivity | HNSW cost | Exact cost | Chosen | HNSW buffers, default mode | Exact buffers |
|---|---|---|---|---|---|
| 2% | 665 | 8,907 | HNSW | 3,822 / 8,763 | 3,520 |
| 1% | 989 | 5,701 | HNSW | 7,499 / 14,626 | 1,877 |
| 0.5% | 1,672 | 3,267 | HNSW | 19,074 / 21,888 | 974 |
| 0.3% | 2,589 | 2,093 | Bitmap | 24,651 / 24,990 (forced) | 595 |

Buffers are mean accesses per query and count repeat visits to a page. A clustered scan that ran to the limit averaged about 42,600, more than the 34,609 pages of the index and table together. The ratios therefore don't predict disk reads.

At 0.5% the default made 19.6 and 22.5 times the accesses of exact search, and 20.7 and 18.5 times those of the same scan with the mode off. By mean, exact search became cheaper between 3% and 2% on clustered data (between 2% and 1% by median) and between 5% and 3% on unclustered data. The planner switched later, with cached data and `random_page_cost` at 4. [Amanbayev et al.](https://arxiv.org/html/2602.11443v1) report the same tendency to favour approximate index scans.

Time agreed on direction. At 0.5% the default took 27 times as long as exact search on clustered data (range 25 to 29) and 38 times on unclustered (36 to 43). These are medians over 20 queries, then over 5 rounds, with a warm cache in the same container.

`EXPLAIN (SETTINGS)` prints `hnsw.iterative_scan` only when it differs from the default, so a plan from 1.0.0 doesn't show that strict mode is on.

## Filters tied to distance break the arithmetic

On the clustered data I also filtered by cluster, which matches about 0.5% of rows. An independent filter of that size returned 10.00 rows at 0.643 recall.

| Filter | Mode | Rows | Recall | Buffers, mean (median) |
|---|---|---|---|---|
| Query's own cluster | off | 9.35 | 0.870 | 895 (796) |
| Query's own cluster | default | 9.45 | 0.870 | 3,882 (796.5) |
| Farthest cluster | off | 0.00 | 0.000 | 923 (826) |
| Farthest cluster | default | 3.89 | 0.017 | 42,606 (42,719) |

Exact search averaged 974 and 988 buffers, yet the planner chose HNSW for both filters despite a B-tree on the cluster column. These short results needed no forced plan.

Palika's [benchmark](https://github.com/OmkarPalika/pgvector-filtered-recall) reported this failure earlier, on 0.8.6: with a correlated filter and a query far from the matching rows, the planner picked HNSW at 0.2% selectivity and got no rows. [Lu et al.](https://arxiv.org/html/2603.23710) found throughput 89% lower with negatively than with positively correlated filters, at 1% selectivity on 5 million OpenAI embeddings and pgvector 0.8.0.

## A partial index did the least work at 10% and 1%

I built partial HNSW indexes on the same predicates. The planner chose them unforced, and every query returned 10 rows.

| Selectivity | Partial: buffers | Partial: recall | Default: buffers | Default: recall | Exact: buffers |
|---|---|---|---|---|---|
| 10% | 394 / 959 | 1.000 / 0.988 | 1,964 / 2,837 | 0.873 / 0.948 | 11,147 |
| 1% | 788 / 645 | 0.999 / 0.997 | 7,499 / 14,626 | 0.835 / 0.991 | 1,877 |

Each predicate needs its own index: 16 MB at 10% and about 1.6 MB at 1%, next to 159 MB for the full one.

## What these tests don't show

- **Why recall differs.** The datasets differ in both clustering and intrinsic dimension, so I can't say which one causes the gap. Real embeddings may behave like neither.
- **How far off the wrong rows are.** Recall counts a near-tie as a full miss. Near-ties are likely in the clustered data, but I didn't measure them.
- **Disk reads.** Buffer counts include repeats, and the cache was warm.
- **Other sizes and settings.** The 20,000 limit is 10% of this table. I didn't vary dimensions, `m`, `ef_search` or `random_page_cost`, or test cosine distance, IVFFlat or concurrency.

## Checklist for the upgrade

1. Check whether `hnsw.iterative_scan` is already overridden. To get the old behaviour back while you test, set it to `off` for the session or with `ALTER DATABASE ... SET`, and expect short results again.
2. For filters unrelated to distance, check row counts from about twice `LIMIT / 20,000` down (0.1% for `LIMIT 10`), assuming default limits and `work_mem`. Check recall well above that.
3. If the filter may correlate with the embedding (category, tenant, language), ignore that threshold and test real pairs of query and filter.
4. For selective filters, index the filter column and compare the two plans below. Keep the `+ 0` form only where exact search wins.
5. For a few fixed filter values, try partial HNSW indexes.
6. If strict recall is too low, test `relaxed_order`. Its output can be slightly out of order, and on Postgres 17 and later a materialized CTE needs [`ORDER BY distance + 0`](https://github.com/pgvector/pgvector/issues/862) outside it to force the sort.
7. Raise `hnsw.max_scan_tuples` and `hnsw.scan_mem_multiplier` together.
8. Test queries that filter on a distance threshold. The README warns that these can regress, and I didn't measure them.

For step 4, put in your own table, filter and query vector:

```sql
-- The planner's choice
explain (analyze, buffers, timing off)
select id from items where u < 1000
order by v <-> '[...]' limit 10;

-- Exact search
explain (analyze, buffers, timing off)
select id from items where u < 1000
order by (v <-> '[...]') + 0 limit 10;
```

Then run both without `explain`. The share of the exact ids that the first query also returns is its recall.

## References

1. [pgvector changelog](https://raw.githubusercontent.com/pgvector/pgvector/master/CHANGELOG.md). pgvector, section 1.0.0, 2026-12-08.
2. [pgvector README](https://raw.githubusercontent.com/pgvector/pgvector/v1.0.0/README.md). pgvector, v1.0.0.
3. [`src/hnsw.c`](https://raw.githubusercontent.com/pgvector/pgvector/v1.0.0/src/hnsw.c). pgvector, v1.0.0.
4. [`src/hnswscan.c`](https://raw.githubusercontent.com/pgvector/pgvector/v1.0.0/src/hnswscan.c). pgvector, v1.0.0.
5. [`test/t/043_hnsw_iterative_scan.pl`](https://raw.githubusercontent.com/pgvector/pgvector/v1.0.0/test/t/043_hnsw_iterative_scan.pl). pgvector, v1.0.0.
6. [Issue #678, on the design of iterative scans](https://github.com/pgvector/pgvector/issues/678). pgvector on GitHub, 2024.
7. [Issue #1071, on cost estimates and scan mode](https://github.com/pgvector/pgvector/issues/1071). pgvector on GitHub, 2026.
8. [Issue #862, on relaxed order and sorting](https://github.com/pgvector/pgvector/issues/862). pgvector on GitHub, opened on pgvector 0.8.0.
9. [arXiv 2603.23710, on filtered vector search](https://arxiv.org/html/2603.23710). Lu et al., Proc. ACM Manag. Data 4(3), v1, 2026.
10. [Filtered Approximate Nearest Neighbor Search in Vector Databases: System Design and Performance Analysis](https://arxiv.org/html/2602.11443v1). Amanbayev et al., arXiv 2602.11443, v1, 2026.
11. [pgvector-filtered-recall](https://github.com/OmkarPalika/pgvector-filtered-recall). Omkar Palika, benchmark on pgvector 0.8.6 and PostgreSQL 17.
12. [Measurements of pgvector 1.0](https://jaesolshin.com/posts/pgvector-1-0-pg-vectorsearch-0-3/). Jaesol Shin, 2026-12-17.
13. [Article on hybrid search and reranking, with pgvector 1.0 recall tests](https://dev.to/ahsanfarooq210/hybrid-search-and-reranking-for-rag-find-the-half-that-does-nothing-4dpj). Ahsan Farooq, DEV, 2026-12-31.
14. [Post on pgvector HNSW filtering that returns no rows](https://dev.to/ji_ai/pgvector-hnsw-filtering-returned-0-rows-for-52-of-my-400-queries-ghp). ji_ai, DEV, 2026-10-29.

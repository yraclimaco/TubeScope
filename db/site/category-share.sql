-- title: Who owns the chart, day by day
-- views: analytics.daily_category_share, analytics.category_benchmarks
-- Top four categories by volume; everything else folds into "Other".
WITH top_categories AS (
  SELECT category
  FROM analytics.category_benchmarks
  WHERE region = 'US' AND chart_size = 200
  ORDER BY videos DESC
  LIMIT 4
)
SELECT
  snapshot_date::text AS day,
  CASE WHEN category IN (SELECT category FROM top_categories)
       THEN category ELSE 'Other' END AS category,
  SUM(share)::float8 AS share
FROM analytics.daily_category_share
WHERE region = 'US' AND chart_size = 200
GROUP BY 1, 2
ORDER BY 1, 2

-- title: Does length matter within a category?
-- views: analytics.duration_by_category
SELECT
  category,
  duration_bucket            AS bucket,
  duration_bucket_order      AS bucket_order,
  labeled_videos::int        AS labelled,
  multiday_rate::float8      AS rate,
  lift_within_category::float8 AS lift
FROM analytics.duration_by_category
WHERE region = 'US' AND chart_size = 200
  AND category IN ('Gaming', 'Music', 'Entertainment', 'People & Blogs')
  AND duration_bucket <> 'Unknown'
ORDER BY category, duration_bucket_order

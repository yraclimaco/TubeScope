-- title: Share of chart vs. staying power
-- views: analytics.category_benchmarks, analytics.wilson_bound
SELECT
  category,
  videos::int,
  share_of_chart_videos::float8  AS share,
  labeled_videos::int            AS labelled,
  multiday_rate::float8          AS rate,
  multiday_rate_ci_low::float8   AS rate_low,
  multiday_rate_ci_high::float8  AS rate_high,
  multiday_lift::float8          AS lift,
  overall_multiday_rate::float8  AS overall_rate,
  duration_median_minutes::float8 AS median_minutes,
  engagement_median::float8      AS engagement_median
FROM analytics.category_benchmarks
WHERE region = 'US' AND chart_size = 200 AND labeled_videos >= 30
ORDER BY multiday_rate DESC

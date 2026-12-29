-- title: Day by day on the chart
-- views: analytics.video_daily_deltas
SELECT
  video_id,
  snapshot_date::text AS day,
  chart_position::int AS position,
  views::float8       AS views
FROM analytics.video_daily_deltas
WHERE region = 'US'
ORDER BY video_id, snapshot_date

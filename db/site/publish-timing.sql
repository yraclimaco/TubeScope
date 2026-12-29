-- title: When were staying videos published? (Pacific time)
-- views: analytics.publish_timing
SELECT
  publish_isodow_pt AS dow,
  publish_hour_pt   AS hour,
  labeled_videos::int AS labelled,
  multiday_rate::float8 AS rate
FROM analytics.publish_timing
WHERE region = 'US' AND chart_size = 200
ORDER BY dow, hour

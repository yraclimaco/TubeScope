-- title: Channel summary
-- views: analytics.channel_performance
-- One row per channel, from the chart size it appears on most.
SELECT DISTINCT ON (channel_id)
  channel_id,
  COALESCE(channel_title, 'Unknown channel') AS channel_title,
  primary_category,
  charted_videos::int            AS charted_videos,
  labeled_videos::int            AS labelled,
  multiday_videos::int           AS multiday_videos,
  smoothed_multiday_rate::float8 AS smoothed_rate,
  avg_days_on_chart::float8      AS avg_days,
  subscribers_max_seen::float8   AS subscribers,
  staying_power_rank::int        AS rank
FROM analytics.channel_performance
WHERE region = 'US'
ORDER BY channel_id, charted_videos DESC, chart_size DESC

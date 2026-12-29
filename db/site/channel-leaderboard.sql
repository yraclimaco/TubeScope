-- title: Channel leaderboard
-- views: analytics.channel_performance
-- Ranked on a smoothed rate: (multi-day videos + 10 x overall rate) / (labelled + 10),
-- so a channel with one lucky video can't top the board.
SELECT
  channel_id,
  COALESCE(channel_title, 'Unknown channel') AS channel_title,
  primary_category,
  charted_videos::int,
  labeled_videos::int        AS labelled,
  multiday_videos::int,
  multiday_rate::float8      AS raw_rate,
  smoothed_multiday_rate::float8 AS smoothed_rate,
  avg_days_on_chart::float8  AS avg_days,
  subscribers_max_seen::float8 AS subscribers,
  staying_power_rank::int    AS rank,
  volume_rank::int
FROM analytics.channel_performance
WHERE region = 'US' AND chart_size = 200 AND labeled_videos >= 3
ORDER BY staying_power_rank, channel_id
LIMIT 150

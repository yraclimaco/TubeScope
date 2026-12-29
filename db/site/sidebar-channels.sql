-- title: Top channels
-- views: analytics.channel_performance
SELECT channel_id, COALESCE(channel_title, 'Unknown channel') AS channel_title, primary_category, labeled_videos::int AS labelled
FROM analytics.channel_performance
WHERE region = 'US' AND chart_size = 200 AND labeled_videos >= 5
ORDER BY staying_power_rank, channel_id
LIMIT 8

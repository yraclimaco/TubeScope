-- title: Every charted video: the feed, search and video pages
-- views: analytics.video_lifecycle
SELECT
  l.video_id,
  v.title,
  ch.channel_id,
  COALESCE(ch.title, 'Unknown channel') AS channel_title,
  c.name                            AS category,
  v.published_at::text              AS published_at,
  v.duration_sec::int               AS duration_sec,
  l.first_chart_date::text          AS first_chart_date,
  l.last_chart_date::text           AS last_chart_date,
  l.first_streak_days::int          AS first_streak_days,
  l.total_days_on_chart::int        AS days,
  l.n_streaks::int                  AS n_streaks,
  l.label_observable,
  l.is_multiday,
  l.left_truncated,
  l.first_day_views::float8         AS first_day_views,
  l.peak_views::float8              AS peak_views,
  l.first_day_engagement_rate::float8 AS engagement
FROM analytics.video_lifecycle AS l
JOIN core.video   AS v  USING (video_id)
JOIN core.channel AS ch ON ch.channel_id = v.channel_id
LEFT JOIN core.category AS c ON c.category_id = v.category_id
WHERE l.region = 'US'
ORDER BY l.total_days_on_chart DESC, l.peak_views DESC NULLS LAST, l.video_id

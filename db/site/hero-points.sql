-- title: Every labelled video, by first chart day
-- views: analytics.video_lifecycle
SELECT
  (l.first_chart_date - MIN(l.first_chart_date) OVER ())::int AS day,
  COALESCE(c.name, 'Other') AS category,
  l.total_days_on_chart::int AS days,
  l.is_multiday AS stayed
FROM analytics.video_lifecycle AS l
LEFT JOIN core.category AS c USING (category_id)
WHERE l.region = 'US' AND l.first_chart_size = 200 AND l.label_observable
ORDER BY day, l.video_id

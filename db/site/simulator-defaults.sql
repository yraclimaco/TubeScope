-- title: Typical charting channel (medians)
-- views: analytics.video_features
SELECT
  percentile_cont(0.5) WITHIN GROUP (ORDER BY channel_subscribers)::float8  AS subscribers,
  percentile_cont(0.5) WITHIN GROUP (ORDER BY channel_total_views)::float8  AS total_views,
  percentile_cont(0.5) WITHIN GROUP (ORDER BY channel_video_count)::float8  AS video_count,
  percentile_cont(0.5) WITHIN GROUP (ORDER BY channel_age_days)::float8     AS age_days,
  percentile_cont(0.5) WITHIN GROUP (ORDER BY title_char_count)::float8     AS title_chars,
  percentile_cont(0.5) WITHIN GROUP (ORDER BY description_word_count)::float8 AS description_words,
  percentile_cont(0.5) WITHIN GROUP (ORDER BY tags_count)::float8           AS tags
FROM analytics.video_features
WHERE region = 'US' AND first_chart_size = 200

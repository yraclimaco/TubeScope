-- title: Headline numbers
-- views: analytics.video_lifecycle, analytics.snapshot_coverage, analytics.wilson_bound
SELECT
  (SELECT COUNT(*) FROM core.video)::int                              AS videos,
  (SELECT COUNT(*) FROM core.channel)::int                            AS channels,
  (SELECT COUNT(*) FROM analytics.snapshot_coverage
     WHERE is_complete)::int                                          AS chart_days,
  COUNT(*) FILTER (WHERE label_observable)::int                       AS labelled,
  AVG(is_multiday::int) FILTER (WHERE label_observable)::float8       AS multiday_rate,
  analytics.wilson_bound(
    COUNT(*) FILTER (WHERE label_observable AND is_multiday),
    COUNT(*) FILTER (WHERE label_observable), false)::float8          AS rate_low,
  analytics.wilson_bound(
    COUNT(*) FILTER (WHERE label_observable AND is_multiday),
    COUNT(*) FILTER (WHERE label_observable), true)::float8           AS rate_high
FROM analytics.video_lifecycle
WHERE region = 'US' AND first_chart_size = 200

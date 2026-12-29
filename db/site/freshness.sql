-- title: Data freshness
-- views: analytics.data_freshness, analytics.snapshot_coverage
SELECT latest_snapshot_date::text, latest_captured_at::text, live_days_total::int,
       (SELECT MAX(snapshot_date)::text FROM analytics.snapshot_coverage
          WHERE region = 'US' AND is_complete) AS data_through
FROM analytics.data_freshness
WHERE region = 'US'

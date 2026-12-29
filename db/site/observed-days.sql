-- title: Which chart days were captured
-- views: analytics.snapshot_coverage
SELECT snapshot_date::text AS day
FROM analytics.snapshot_coverage
WHERE region = 'US' AND is_complete
ORDER BY snapshot_date

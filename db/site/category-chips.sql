-- title: Topics
-- views: analytics.video_lifecycle
SELECT c.name AS category, COUNT(*)::int AS videos
FROM analytics.video_lifecycle AS l
JOIN core.video    AS v USING (video_id)
JOIN core.category AS c ON c.category_id = v.category_id
WHERE l.region = 'US'
GROUP BY c.name
HAVING COUNT(*) >= 20
ORDER BY videos DESC, category

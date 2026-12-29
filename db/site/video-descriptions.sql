-- title: Video descriptions
-- views: 
SELECT video_id, description
FROM core.video
WHERE description <> ''
ORDER BY video_id

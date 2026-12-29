-- title: What the model said on day one
-- views: 
-- Latest chartday model's prediction for each video.
SELECT DISTINCT ON (p.video_id)
  p.video_id,
  p.probability::float8 AS probability,
  p.in_sample
FROM ml.prediction AS p
JOIN ml.model_version AS m USING (model_version_id)
WHERE p.region = 'US' AND m.feature_set = 'chartday'
ORDER BY p.video_id, m.trained_at DESC

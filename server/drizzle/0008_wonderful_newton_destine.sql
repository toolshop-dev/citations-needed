-- Merge duplicate spans before the unique index. Each range keeps its lowest-id span. The links of the
-- other spans move to it; ON CONFLICT DO NOTHING drops a link the kept span already has. Then the duplicates go.
WITH ranked AS (
	SELECT id, first_value(id) OVER (PARTITION BY argument_id, start_offset, end_offset ORDER BY id) AS keep_id
	FROM "span"
)
INSERT INTO "span_link" ("owner_id", "span_id", "claim_id", "bookmark_id")
SELECT l.owner_id, r.keep_id, l.claim_id, l.bookmark_id
FROM "span_link" l
JOIN ranked r ON r.id = l.span_id
WHERE r.id <> r.keep_id
ON CONFLICT DO NOTHING;--> statement-breakpoint
WITH ranked AS (
	SELECT id, first_value(id) OVER (PARTITION BY argument_id, start_offset, end_offset ORDER BY id) AS keep_id
	FROM "span"
)
DELETE FROM "span" WHERE "id" IN (SELECT id FROM ranked WHERE id <> keep_id);--> statement-breakpoint
CREATE UNIQUE INDEX "span_argument_range" ON "span" USING btree ("argument_id","start_offset","end_offset");
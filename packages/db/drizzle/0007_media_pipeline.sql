ALTER TABLE "media_assets" ADD COLUMN "status" text DEFAULT 'ready' NOT NULL;--> statement-breakpoint
ALTER TABLE "media_assets" ADD COLUMN "source_key" text;--> statement-breakpoint
ALTER TABLE "media_assets" ADD COLUMN "low_url" text;--> statement-breakpoint
ALTER TABLE "media_assets" ADD COLUMN "low_storage_key" text;--> statement-breakpoint
ALTER TABLE "media_assets" ADD COLUMN "processing" jsonb;--> statement-breakpoint
ALTER TABLE "media_assets" ADD COLUMN "processing_error" text;--> statement-breakpoint
ALTER TABLE "media_assets" ADD CONSTRAINT "media_status_valid" CHECK ("media_assets"."status" in ('processing','ready','failed'));--> statement-breakpoint
-- ADR-0031: every uploaded 3D model is optimised by the worker. Existing uploads (not the
-- generated placeholders) get a media.model_uploaded event; they stay served as they are until
-- the optimised variants replace them.
INSERT INTO "outbox_events" ("type", "aggregate_id", "payload")
SELECT 'media.model_uploaded', m."id"::text, jsonb_build_object('mediaId', m."id")
FROM "media_assets" m
WHERE m."kind" = 'glb' AND m."is_placeholder" = false AND m."storage_key" IS NOT NULL;

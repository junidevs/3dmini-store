CREATE TABLE "product_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"customer_id" uuid,
	"order_line_id" uuid NOT NULL,
	"rating" integer NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"body" text NOT NULL,
	"display_name" text NOT NULL,
	"locale" text DEFAULT 'pl' NOT NULL,
	"variant_label" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"reply" text,
	"moderation_note" text,
	"moderated_by" text,
	"moderated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_reviews_rating" CHECK ("product_reviews"."rating" between 1 and 5),
	CONSTRAINT "product_reviews_status" CHECK ("product_reviews"."status" in ('pending','published','rejected'))
);
--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "atmosphere_preset" text;--> statement-breakpoint
ALTER TABLE "media_assets" ADD COLUMN "dominant_color" text;--> statement-breakpoint
ALTER TABLE "product_translations" ADD COLUMN "series" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "atmosphere" jsonb;--> statement-breakpoint
ALTER TABLE "product_reviews" ADD CONSTRAINT "product_reviews_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_reviews" ADD CONSTRAINT "product_reviews_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "product_reviews_customer_product_uq" ON "product_reviews" USING btree ("customer_id","product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "product_reviews_order_line_uq" ON "product_reviews" USING btree ("order_line_id");--> statement-breakpoint
CREATE INDEX "product_reviews_product_status_idx" ON "product_reviews" USING btree ("product_id","status","created_at");--> statement-breakpoint
-- Default atmospheres for the seeded categories (ADR-0029); the owner changes them in admin.
UPDATE "categories" SET "atmosphere_preset" = CASE "slug"
  WHEN 'medieval' THEN 'medieval-fire'
  WHEN 'fantasy' THEN 'arcane-magic'
  WHEN 'limited-drops' THEN 'dark-fantasy-mist'
  ELSE 'neutral-studio' END
WHERE "atmosphere_preset" IS NULL;

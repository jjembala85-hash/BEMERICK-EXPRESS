CREATE TYPE "public"."lead_status" AS ENUM('new', 'taken', 'dismissed');--> statement-breakpoint
CREATE TABLE "news_lead" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"url" text NOT NULL,
	"source" text NOT NULL,
	"summary" text,
	"section_slug" text NOT NULL,
	"kind" text DEFAULT 'news' NOT NULL,
	"youtube_video_id" text,
	"sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"score" integer DEFAULT 0 NOT NULL,
	"breaking" boolean DEFAULT false NOT NULL,
	"status" "lead_status" DEFAULT 'new' NOT NULL,
	"reported_at" timestamp with time zone NOT NULL,
	"taken_by" text,
	"article_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "news_lead" ADD CONSTRAINT "news_lead_taken_by_user_id_fk" FOREIGN KEY ("taken_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "news_lead" ADD CONSTRAINT "news_lead_article_id_article_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."article"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "news_lead_url_idx" ON "news_lead" USING btree ("url");--> statement-breakpoint
CREATE INDEX "news_lead_status_idx" ON "news_lead" USING btree ("status","created_at");
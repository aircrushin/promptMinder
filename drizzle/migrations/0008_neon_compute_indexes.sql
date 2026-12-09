CREATE INDEX IF NOT EXISTS "idx_prompts_user_id_created_at" ON "prompts" USING btree ("user_id", "created_at" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_prompts_team_id_created_at" ON "prompts" USING btree ("team_id", "created_at" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_prompts_public_updated_at" ON "prompts" USING btree ("updated_at" DESC) WHERE "is_public" = true;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_prompts_lineage_public_created_at" ON "prompts" USING btree ("lineage_id", "created_at" DESC) WHERE "is_public" = true;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_public_prompts_lang_cat_created_at" ON "public_prompts" USING btree ("language", "category", "created_at" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_public_prompts_lang_likes" ON "public_prompts" USING btree ("language", "likes" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_in_app_notifications_user_created_at" ON "in_app_notifications" USING btree ("user_id", "created_at" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_in_app_notifications_user_unread" ON "in_app_notifications" USING btree ("user_id", "created_at" DESC) WHERE "is_read" = false;

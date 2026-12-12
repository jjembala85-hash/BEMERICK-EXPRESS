-- News bot drafts (D-061, owner chose option (a) on 12 Dec 2026): the bot turns each new
-- lead into a DRAFT story for an editor to check, rewrite and publish. It never publishes.
-- The bot's limited login (bx_leads) gets no rights on story tables: it may only call
-- these two functions, which do exactly one job each.

-- Makes a draft from one new lead. Returns the new story's id, or null when the lead
-- is gone, already handled or already has a draft. Byline: BX News Desk.
CREATE OR REPLACE FUNCTION public.bx_lead_to_draft(p_lead uuid, p_body jsonb, p_slug text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  desk constant text := '4IFlh9zFWSvxQ4Uy3X8DJhqQ4IBPprqE'; -- the BX News Desk account
  l news_lead%ROWTYPE;
  sec uuid;
  aid uuid := gen_random_uuid();
  s text;
BEGIN
  SELECT * INTO l FROM news_lead WHERE id = p_lead FOR UPDATE;
  IF NOT FOUND OR l.status <> 'new' OR l.article_id IS NOT NULL THEN
    RETURN NULL;
  END IF;
  IF jsonb_typeof(p_body) IS DISTINCT FROM 'object' OR p_body->>'type' IS DISTINCT FROM 'doc' OR length(p_body::text) > 20000 THEN
    RAISE EXCEPTION 'draft body must be a short editor document';
  END IF;
  SELECT id INTO sec FROM section WHERE slug = l.section_slug;
  IF sec IS NULL THEN
    SELECT id INTO sec FROM section WHERE slug = 'uganda';
  END IF;
  s := trim(both '-' from left(regexp_replace(lower(coalesce(p_slug, '')), '[^a-z0-9]+', '-', 'g'), 70));
  IF s = '' THEN
    s := 'news-lead';
  END IF;
  IF EXISTS (SELECT 1 FROM article_translation WHERE lang = 'en' AND slug = s) THEN
    s := s || '-' || left(aid::text, 6);
  END IF;

  INSERT INTO article (id, type, status, primary_section_id, youtube_video_id, created_by)
  VALUES (
    aid,
    CASE WHEN l.kind = 'video' AND l.youtube_video_id IS NOT NULL THEN 'bulletin'::article_type ELSE 'news'::article_type END,
    'draft',
    sec,
    CASE WHEN l.kind = 'video' THEN l.youtube_video_id END,
    desk
  );
  INSERT INTO article_translation (article_id, lang, headline, body, slug) VALUES (aid, 'en', left(l.title, 160), p_body, s);
  INSERT INTO article_author (article_id, staff_id, position) VALUES (aid, desk, 0);
  UPDATE news_lead SET article_id = aid WHERE id = l.id;
  INSERT INTO audit_log (actor_id, action, entity, entity_id, details)
  VALUES (NULL, 'lead.draft', 'article', aid::text, jsonb_build_object('leadId', l.id, 'by', 'news bot'));
  RETURN aid;
END
$$;
--> statement-breakpoint

-- Deletes bot drafts nobody opened and saved within 7 days. Returns how many.
CREATE OR REPLACE FUNCTION public.bx_clear_stale_lead_drafts()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  desk constant text := '4IFlh9zFWSvxQ4Uy3X8DJhqQ4IBPprqE';
  n integer;
BEGIN
  DELETE FROM article a
  USING article_translation t
  WHERE t.article_id = a.id
    AND a.status = 'draft'
    AND a.created_by = desk
    AND a.created_at < now() - interval '7 days'
    AND a.updated_at <= a.created_at + interval '1 minute'
    AND t.updated_at <= t.created_at + interval '1 minute'
    AND EXISTS (SELECT 1 FROM audit_log g WHERE g.action = 'lead.draft' AND g.entity_id = a.id::text)
    AND NOT EXISTS (SELECT 1 FROM audit_log g WHERE g.entity_id = a.id::text AND g.action <> 'lead.draft');
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.bx_lead_to_draft(uuid, jsonb, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.bx_clear_stale_lead_drafts() FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bx_leads') THEN
    GRANT EXECUTE ON FUNCTION public.bx_lead_to_draft(uuid, jsonb, text) TO bx_leads;
    GRANT EXECUTE ON FUNCTION public.bx_clear_stale_lead_drafts() TO bx_leads;
  END IF;
END
$$;

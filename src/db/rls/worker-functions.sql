-- ============================================================================
-- RestaurantOS — Hardened SECURITY DEFINER Internal Functions
-- ============================================================================
-- Temporarily grants CREATE on internal_* schemas to restaurantos_internal_fn
-- so restaurantos_migrator can transfer ownership, then revokes CREATE immediately.

GRANT USAGE, CREATE ON SCHEMA internal_worker, internal_directory, internal_platform TO restaurantos_internal_fn;

-- Minimal column-level grants on public tables for restaurantos_internal_fn (granted by migrator)
GRANT SELECT (id, restaurant_id, aggregate_type, aggregate_id, event_type, payload, status, attempts, next_attempt_at, created_at),
      UPDATE (status, attempts, last_error, next_attempt_at, published_at)
  ON public.outbox_events TO restaurantos_internal_fn;

GRANT SELECT (id, slug, name, country_code, currency, timezone, is_active, created_at),
      INSERT (slug, name, country_code, currency, timezone, is_active),
      UPDATE (is_active, updated_at)
  ON public.restaurants TO restaurantos_internal_fn;

GRANT SELECT (restaurant_id, domain, is_primary, verified_at)
  ON public.restaurant_domains TO restaurantos_internal_fn;

GRANT INSERT (
  restaurant_id, tax_rate_bps, tax_inclusive, service_charge_bps,
  delivery_fee_minor, min_delivery_order_minor, estimated_prep_minutes,
  accepting_orders, enabled_order_types, auto_accept_orders, allow_guest_checkout
) ON public.restaurant_settings TO restaurantos_internal_fn;

GRANT INSERT (restaurant_id, day_of_week, open_time, close_time, is_closed, sort_order)
  ON public.operating_hours TO restaurantos_internal_fn;

GRANT INSERT (restaurant_id, user_id, role, is_active)
  ON public.restaurant_members TO restaurantos_internal_fn;

GRANT SELECT (id) ON public."user" TO restaurantos_internal_fn;
GRANT SELECT (id, restaurant_id, created_at) ON public.orders TO restaurantos_internal_fn;
GRANT INSERT (restaurant_id, actor_user_id, actor_role, action, resource_type, resource_id, metadata, ip_address, user_agent)
  ON public.audit_logs TO restaurantos_internal_fn;

-- Switch to internal function owner for idempotent CREATE OR REPLACE ownership
SET LOCAL ROLE restaurantos_internal_fn;

-- ============================================================================
-- 1. internal_directory.* (Active tenant routing lookup)
-- ============================================================================
CREATE OR REPLACE FUNCTION internal_directory.resolve_active_tenant_by_id(p_restaurant_id pg_catalog.uuid)
RETURNS TABLE (
  id           pg_catalog.uuid,
  slug         pg_catalog.varchar,
  timezone     pg_catalog.varchar,
  currency     pg_catalog.bpchar,
  country_code pg_catalog.bpchar
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT r.id, r.slug, r.timezone, r.currency, r.country_code
  FROM public.restaurants r
  WHERE p_restaurant_id IS NOT NULL
    AND r.id = p_restaurant_id
    AND r.is_active = true
  LIMIT 1;
$$;

ALTER FUNCTION internal_directory.resolve_active_tenant_by_id(pg_catalog.uuid) OWNER TO restaurantos_internal_fn;
REVOKE ALL ON FUNCTION internal_directory.resolve_active_tenant_by_id(pg_catalog.uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION internal_directory.resolve_active_tenant_by_id(pg_catalog.uuid)
  TO restaurantos_app, restaurantos_worker, restaurantos_platform;

CREATE OR REPLACE FUNCTION internal_directory.resolve_active_tenant_by_slug(p_slug pg_catalog.text)
RETURNS TABLE (
  id           pg_catalog.uuid,
  slug         pg_catalog.varchar,
  timezone     pg_catalog.varchar,
  currency     pg_catalog.bpchar,
  country_code pg_catalog.bpchar
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT r.id, r.slug, r.timezone, r.currency, r.country_code
  FROM public.restaurants r
  WHERE p_slug IS NOT NULL
    AND r.slug = pg_catalog.left(pg_catalog.btrim(p_slug), 80)
    AND r.is_active = true
  LIMIT 1;
$$;

ALTER FUNCTION internal_directory.resolve_active_tenant_by_slug(pg_catalog.text) OWNER TO restaurantos_internal_fn;
REVOKE ALL ON FUNCTION internal_directory.resolve_active_tenant_by_slug(pg_catalog.text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION internal_directory.resolve_active_tenant_by_slug(pg_catalog.text)
  TO restaurantos_app, restaurantos_worker, restaurantos_platform;

CREATE OR REPLACE FUNCTION internal_directory.resolve_active_tenant_by_domain(p_domain pg_catalog.text)
RETURNS TABLE (
  id           pg_catalog.uuid,
  slug         pg_catalog.varchar,
  timezone     pg_catalog.varchar,
  currency     pg_catalog.bpchar,
  country_code pg_catalog.bpchar
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT r.id, r.slug, r.timezone, r.currency, r.country_code
  FROM public.restaurant_domains d
  JOIN public.restaurants r ON r.id = d.restaurant_id
  WHERE p_domain IS NOT NULL
    AND d.domain = pg_catalog.lower(pg_catalog.left(pg_catalog.btrim(p_domain), 255))
    AND d.verified_at IS NOT NULL
    AND r.is_active = true
  LIMIT 1;
$$;

ALTER FUNCTION internal_directory.resolve_active_tenant_by_domain(pg_catalog.text) OWNER TO restaurantos_internal_fn;
REVOKE ALL ON FUNCTION internal_directory.resolve_active_tenant_by_domain(pg_catalog.text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION internal_directory.resolve_active_tenant_by_domain(pg_catalog.text)
  TO restaurantos_app, restaurantos_worker, restaurantos_platform;

-- ============================================================================
-- 2. internal_worker.* (Worker-only outbox claiming & tenant ID list)
-- ============================================================================
CREATE OR REPLACE FUNCTION internal_worker.claim_outbox_batch(p_limit pg_catalog.int4 DEFAULT 25)
RETURNS TABLE (
  id             pg_catalog.int8,
  restaurant_id  pg_catalog.uuid,
  aggregate_type pg_catalog.varchar,
  aggregate_id   pg_catalog.uuid,
  event_type     pg_catalog.varchar,
  payload        pg_catalog.jsonb,
  attempts       pg_catalog.int4
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_limit pg_catalog.int4 := LEAST(GREATEST(COALESCE(p_limit, 25), 1), 100);
BEGIN
  RETURN QUERY
  WITH cte AS (
    SELECT oe.id
    FROM public.outbox_events oe
    WHERE (
      oe.status = 'pending'::public.outbox_status_enum
      AND oe.next_attempt_at <= pg_catalog.now()
    ) OR (
      oe.status = 'processing'::public.outbox_status_enum
      AND oe.next_attempt_at <= pg_catalog.now() - pg_catalog.make_interval(secs => 30)
    )
    ORDER BY oe.id ASC
    LIMIT v_limit
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.outbox_events oe
  SET status          = 'processing'::public.outbox_status_enum,
      attempts        = oe.attempts + 1,
      next_attempt_at = pg_catalog.now() + pg_catalog.make_interval(secs => 30)
  FROM cte
  WHERE oe.id = cte.id
  RETURNING oe.id, oe.restaurant_id, oe.aggregate_type, oe.aggregate_id, oe.event_type, oe.payload, oe.attempts;
END;
$$;

ALTER FUNCTION internal_worker.claim_outbox_batch(pg_catalog.int4) OWNER TO restaurantos_internal_fn;
REVOKE ALL ON FUNCTION internal_worker.claim_outbox_batch(pg_catalog.int4) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION internal_worker.claim_outbox_batch(pg_catalog.int4) TO restaurantos_worker;

CREATE OR REPLACE FUNCTION internal_worker.mark_outbox_published(p_id pg_catalog.int8)
RETURNS pg_catalog.void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  UPDATE public.outbox_events oe
  SET status       = 'published'::public.outbox_status_enum,
      published_at = pg_catalog.now(),
      last_error   = NULL
  WHERE oe.id = p_id
    AND oe.status = 'processing'::public.outbox_status_enum;
END;
$$;

ALTER FUNCTION internal_worker.mark_outbox_published(pg_catalog.int8) OWNER TO restaurantos_internal_fn;
REVOKE ALL ON FUNCTION internal_worker.mark_outbox_published(pg_catalog.int8) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION internal_worker.mark_outbox_published(pg_catalog.int8) TO restaurantos_worker;

CREATE OR REPLACE FUNCTION internal_worker.mark_outbox_retry(
  p_id           pg_catalog.int8,
  p_error        pg_catalog.text,
  p_next_attempt pg_catalog.timestamptz
)
RETURNS pg_catalog.void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  UPDATE public.outbox_events oe
  SET status = CASE
        WHEN oe.attempts >= 5 THEN 'failed'::public.outbox_status_enum
        ELSE 'pending'::public.outbox_status_enum
      END,
      last_error      = pg_catalog.left(COALESCE(p_error, ''), 1000),
      next_attempt_at = COALESCE(p_next_attempt, pg_catalog.now() + pg_catalog.make_interval(secs => 60))
  WHERE oe.id = p_id;
END;
$$;

ALTER FUNCTION internal_worker.mark_outbox_retry(pg_catalog.int8, pg_catalog.text, pg_catalog.timestamptz) OWNER TO restaurantos_internal_fn;
REVOKE ALL ON FUNCTION internal_worker.mark_outbox_retry(pg_catalog.int8, pg_catalog.text, pg_catalog.timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION internal_worker.mark_outbox_retry(pg_catalog.int8, pg_catalog.text, pg_catalog.timestamptz) TO restaurantos_worker;

CREATE OR REPLACE FUNCTION internal_worker.list_active_tenant_ids()
RETURNS TABLE (id pg_catalog.uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT r.id
  FROM public.restaurants r
  WHERE r.is_active = true;
$$;

ALTER FUNCTION internal_worker.list_active_tenant_ids() OWNER TO restaurantos_internal_fn;
REVOKE ALL ON FUNCTION internal_worker.list_active_tenant_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION internal_worker.list_active_tenant_ids() TO restaurantos_worker;

-- ============================================================================
-- 3. internal_platform.* (Platform-admin directory & audited actions)
-- ============================================================================
CREATE OR REPLACE FUNCTION internal_platform.list_tenants(
  p_limit  pg_catalog.int4 DEFAULT 50,
  p_offset pg_catalog.int4 DEFAULT 0
)
RETURNS TABLE (
  id           pg_catalog.uuid,
  slug         pg_catalog.varchar,
  name         pg_catalog.varchar,
  country_code pg_catalog.bpchar,
  currency     pg_catalog.bpchar,
  timezone     pg_catalog.varchar,
  is_active    pg_catalog.bool,
  created_at   pg_catalog.timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT r.id, r.slug, r.name, r.country_code, r.currency, r.timezone, r.is_active, r.created_at
  FROM public.restaurants r
  ORDER BY r.created_at DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100)
  OFFSET GREATEST(COALESCE(p_offset, 0), 0);
$$;

ALTER FUNCTION internal_platform.list_tenants(pg_catalog.int4, pg_catalog.int4) OWNER TO restaurantos_internal_fn;
REVOKE ALL ON FUNCTION internal_platform.list_tenants(pg_catalog.int4, pg_catalog.int4) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION internal_platform.list_tenants(pg_catalog.int4, pg_catalog.int4) TO restaurantos_platform;

CREATE OR REPLACE FUNCTION internal_platform.get_platform_summary()
RETURNS TABLE (
  total_tenants  pg_catalog.int8,
  active_tenants pg_catalog.int8,
  orders_24h     pg_catalog.int8
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT
    (SELECT pg_catalog.count(*) FROM public.restaurants),
    (SELECT pg_catalog.count(*) FROM public.restaurants r WHERE r.is_active = true),
    (SELECT pg_catalog.count(*) FROM public.orders o WHERE o.created_at >= pg_catalog.now() - pg_catalog.make_interval(hours => 24));
$$;

ALTER FUNCTION internal_platform.get_platform_summary() OWNER TO restaurantos_internal_fn;
REVOKE ALL ON FUNCTION internal_platform.get_platform_summary() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION internal_platform.get_platform_summary() TO restaurantos_platform;

CREATE OR REPLACE FUNCTION internal_platform.set_tenant_active(
  p_restaurant_id pg_catalog.uuid,
  p_is_active     pg_catalog.bool,
  p_actor_user_id pg_catalog.uuid,
  p_reason        pg_catalog.text
)
RETURNS pg_catalog.void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_clean_reason pg_catalog.text := pg_catalog.btrim(COALESCE(p_reason, ''));
BEGIN
  IF pg_catalog.length(v_clean_reason) < 5 THEN
    RAISE EXCEPTION 'Audit reason of at least 5 characters is required';
  END IF;

  UPDATE public.restaurants r
  SET is_active  = p_is_active,
      updated_at = pg_catalog.now()
  WHERE r.id = p_restaurant_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Restaurant % not found', p_restaurant_id;
  END IF;

  INSERT INTO public.audit_logs (
    restaurant_id, actor_user_id, actor_role, action, resource_type, resource_id, metadata
  ) VALUES (
    p_restaurant_id,
    p_actor_user_id,
    'platform_admin',
    CASE WHEN p_is_active THEN 'platform.tenant_activated' ELSE 'platform.tenant_suspended' END,
    'restaurant',
    p_restaurant_id,
    pg_catalog.jsonb_build_object('reason', v_clean_reason, 'is_active', p_is_active)
  );
END;
$$;

ALTER FUNCTION internal_platform.set_tenant_active(pg_catalog.uuid, pg_catalog.bool, pg_catalog.uuid, pg_catalog.text) OWNER TO restaurantos_internal_fn;
REVOKE ALL ON FUNCTION internal_platform.set_tenant_active(pg_catalog.uuid, pg_catalog.bool, pg_catalog.uuid, pg_catalog.text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION internal_platform.set_tenant_active(pg_catalog.uuid, pg_catalog.bool, pg_catalog.uuid, pg_catalog.text) TO restaurantos_platform;

-- ============================================================================
-- 4. Reset to migrator and immediately revoke all CREATE privileges
-- ============================================================================
RESET ROLE;

REVOKE CREATE ON SCHEMA public, drizzle, internal_worker, internal_directory, internal_platform
  FROM PUBLIC, restaurantos_internal_fn, restaurantos_app, restaurantos_worker, restaurantos_platform;

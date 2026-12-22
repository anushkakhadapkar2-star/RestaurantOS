-- ============================================================================
-- RestaurantOS — Tenant RLS Policies & Runtime Table Grants (34 Tenant Tables)
-- ============================================================================

REVOKE ALL ON ALL TABLES IN SCHEMA public
  FROM PUBLIC, restaurantos_internal_fn, restaurantos_app, restaurantos_worker, restaurantos_platform;

-- 1. Runtime application role (web): full DML on public tables (still bounded by FORCE RLS)
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO restaurantos_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO restaurantos_app;
REVOKE UPDATE, DELETE ON public.audit_logs FROM restaurantos_app;

-- 2. Worker runtime role: narrow tenant-scoped tables only (cross-tenant outbox via internal_worker.*)
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.push_subscriptions,
  public.notification_logs,
  public.carts,
  public.cart_items,
  public.cart_item_modifiers,
  public.dining_tables,
  public.table_sessions,
  public.orders,
  public.order_status_events,
  public.delivery_assignments,
  public.delivery_locations,
  public.dish_inventory,
  public.inventory_movements,
  public.coupons,
  public.coupon_redemptions
TO restaurantos_worker;

-- 3. Platform runtime role: read-only support inspection (RLS enforced) + append-only audit_logs
GRANT SELECT ON
  public.restaurants,
  public.restaurant_domains,
  public.restaurant_settings,
  public.restaurant_members,
  public.dining_tables,
  public.table_sessions,
  public.orders,
  public.order_items,
  public.payments,
  public.payment_refunds,
  public.payment_webhook_events,
  public.delivery_assignments,
  public.outbox_events
TO restaurantos_platform;
GRANT INSERT, SELECT ON public.audit_logs TO restaurantos_platform;
REVOKE UPDATE, DELETE ON public.audit_logs FROM restaurantos_platform;

-- 4. Enable + Force RLS and apply uniform fail-closed tenant_isolation_policy to all 42 tenant tables
DO $$
DECLARE
  v_table text;
  v_tables text[] := ARRAY[
    'restaurant_domains',
    'restaurant_settings',
    'operating_hours',
    'operating_hour_overrides',
    'restaurant_members',
    'staff_invitations',
    'staff_profiles',
    'staff_attendance',
    'holidays',
    'leave_records',
    'payroll_records',
    'customer_profiles',
    'customer_addresses',
    'dining_tables',
    'table_sessions',
    'categories',
    'dishes',
    'dish_variants',
    'modifier_groups',
    'modifier_options',
    'dish_modifier_groups',
    'dish_inventory',
    'inventory_movements',
    'carts',
    'cart_items',
    'cart_item_modifiers',
    'coupons',
    'coupon_redemptions',
    'orders',
    'order_items',
    'order_item_modifiers',
    'order_status_events',
    'delivery_assignments',
    'delivery_locations',
    'restaurant_payment_configs',
    'payments',
    'payment_refunds',
    'payment_webhook_events',
    'outbox_events',
    'push_subscriptions',
    'notification_logs',
    'audit_logs'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_tables LOOP
    EXECUTE pg_catalog.format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_table);
    EXECUTE pg_catalog.format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', v_table);
    EXECUTE pg_catalog.format('DROP POLICY IF EXISTS tenant_isolation_policy ON public.%I', v_table);
    EXECUTE pg_catalog.format(
      'CREATE POLICY tenant_isolation_policy ON public.%I
         AS PERMISSIVE
         FOR ALL
         TO restaurantos_app, restaurantos_worker, restaurantos_platform
         USING (
           restaurant_id = NULLIF(pg_catalog.current_setting(''app.current_restaurant_id'', true), '''')::pg_catalog.uuid
         )
         WITH CHECK (
           restaurant_id = NULLIF(pg_catalog.current_setting(''app.current_restaurant_id'', true), '''')::pg_catalog.uuid
         )',
      v_table
    );
  END LOOP;
END $$;

-- ============================================================================
-- RestaurantOS — Clean Schema Rollback Script (Development / Migration Test)
-- ============================================================================
-- Drops internal functions, triggers, public tables, enums, and Drizzle history.

DROP TRIGGER IF EXISTS trg_dishes_nullify_order_items ON public.dishes;
DROP TRIGGER IF EXISTS trg_modifier_groups_nullify_order_mods ON public.modifier_groups;
DROP FUNCTION IF EXISTS public.trg_nullify_order_item_dish_refs();
DROP FUNCTION IF EXISTS public.trg_nullify_order_mod_group_refs();

DROP FUNCTION IF EXISTS internal_directory.resolve_active_tenant_by_id(pg_catalog.uuid);
DROP FUNCTION IF EXISTS internal_directory.resolve_active_tenant_by_slug(pg_catalog.text);
DROP FUNCTION IF EXISTS internal_directory.resolve_active_tenant_by_domain(pg_catalog.text);

DROP FUNCTION IF EXISTS internal_worker.claim_outbox_batch(pg_catalog.int4);
DROP FUNCTION IF EXISTS internal_worker.mark_outbox_published(pg_catalog.int8);
DROP FUNCTION IF EXISTS internal_worker.mark_outbox_retry(pg_catalog.int8, pg_catalog.text, pg_catalog.timestamptz);
DROP FUNCTION IF EXISTS internal_worker.list_active_tenant_ids();

DROP FUNCTION IF EXISTS internal_platform.list_tenants(pg_catalog.int4, pg_catalog.int4);
DROP FUNCTION IF EXISTS internal_platform.get_platform_summary();
DROP FUNCTION IF EXISTS internal_platform.set_tenant_active(pg_catalog.uuid, pg_catalog.bool, pg_catalog.uuid, pg_catalog.text);

DROP TABLE IF EXISTS
  public.audit_logs,
  public.notification_logs,
  public.outbox_events,
  public.push_subscriptions,
  public.payment_webhook_events,
  public.payment_refunds,
  public.payments,
  public.restaurant_payment_configs,
  public.delivery_locations,
  public.delivery_assignments,
  public.payroll_records,
  public.leave_records,
  public.holidays,
  public.staff_attendance,
  public.staff_profiles,
  public.order_status_events,
  public.order_item_modifiers,
  public.order_items,
  public.orders,
  public.table_sessions,
  public.coupon_redemptions,
  public.coupons,
  public.cart_item_modifiers,
  public.cart_items,
  public.carts,
  public.inventory_movements,
  public.dish_inventory,
  public.dish_modifier_groups,
  public.modifier_options,
  public.modifier_groups,
  public.dish_variants,
  public.dishes,
  public.categories,
  public.dining_tables,
  public.customer_addresses,
  public.customer_profiles,
  public.staff_invitations,
  public.restaurant_members,
  public.operating_hour_overrides,
  public.operating_hours,
  public.restaurant_settings,
  public.restaurant_domains,
  public.restaurants,
  public.verification,
  public.account,
  public.session,
  public."user"
  CASCADE;

DROP TYPE IF EXISTS
  public.payroll_status_enum,
  public.leave_status_enum,
  public.attendance_status_enum,
  public.delivery_assignment_status_enum,
  public.table_operational_status_enum,
  public.table_session_status_enum,
  public.refund_status_enum,
  public.webhook_processing_status_enum,
  public.device_type_enum,
  public.notification_status_enum,
  public.notification_channel_enum,
  public.outbox_status_enum,
  public.inventory_reason_enum,
  public.discount_type_enum,
  public.item_prep_status_enum,
  public.payment_method_enum,
  public.payment_status_enum,
  public.order_status_enum,
  public.order_type_enum,
  public.staff_role_enum,
  public.platform_role_enum;

DROP TABLE IF EXISTS drizzle.__drizzle_migrations;

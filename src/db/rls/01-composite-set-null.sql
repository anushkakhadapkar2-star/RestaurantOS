-- ============================================================================
-- PostgreSQL 17 Column-Targeted ON DELETE SET NULL for Composite Tenant FKs
-- ============================================================================
-- Keeps restaurant_id NOT NULL while nulling only the referenced nullable FK column.

ALTER TABLE public.inventory_movements
  DROP CONSTRAINT IF EXISTS fk_inv_movements_order,
  ADD CONSTRAINT fk_inv_movements_order
    FOREIGN KEY (restaurant_id, reference_order_id)
    REFERENCES public.orders (restaurant_id, id)
    ON DELETE SET NULL (reference_order_id)
    ON UPDATE NO ACTION;

ALTER TABLE public.cart_items
  DROP CONSTRAINT IF EXISTS fk_cart_items_variant,
  ADD CONSTRAINT fk_cart_items_variant
    FOREIGN KEY (restaurant_id, dish_id, variant_id)
    REFERENCES public.dish_variants (restaurant_id, dish_id, id)
    ON DELETE SET NULL (variant_id)
    ON UPDATE NO ACTION;

ALTER TABLE public.carts
  DROP CONSTRAINT IF EXISTS fk_carts_table,
  ADD CONSTRAINT fk_carts_table
    FOREIGN KEY (restaurant_id, dining_table_id)
    REFERENCES public.dining_tables (restaurant_id, id)
    ON DELETE SET NULL (dining_table_id)
    ON UPDATE NO ACTION;

ALTER TABLE public.order_item_modifiers
  DROP CONSTRAINT IF EXISTS fk_order_item_mods_group,
  ADD CONSTRAINT fk_order_item_mods_group
    FOREIGN KEY (restaurant_id, modifier_group_id)
    REFERENCES public.modifier_groups (restaurant_id, id)
    ON DELETE SET NULL (modifier_group_id)
    ON UPDATE NO ACTION;

ALTER TABLE public.order_item_modifiers
  DROP CONSTRAINT IF EXISTS fk_order_item_mods_option,
  ADD CONSTRAINT fk_order_item_mods_option
    FOREIGN KEY (restaurant_id, modifier_group_id, modifier_option_id)
    REFERENCES public.modifier_options (restaurant_id, group_id, id)
    ON DELETE SET NULL (modifier_option_id)
    ON UPDATE NO ACTION;

ALTER TABLE public.order_items
  DROP CONSTRAINT IF EXISTS fk_order_items_dish,
  ADD CONSTRAINT fk_order_items_dish
    FOREIGN KEY (restaurant_id, dish_id)
    REFERENCES public.dishes (restaurant_id, id)
    ON DELETE SET NULL (dish_id)
    ON UPDATE NO ACTION;

ALTER TABLE public.order_items
  DROP CONSTRAINT IF EXISTS fk_order_items_variant,
  ADD CONSTRAINT fk_order_items_variant
    FOREIGN KEY (restaurant_id, dish_id, variant_id)
    REFERENCES public.dish_variants (restaurant_id, dish_id, id)
    ON DELETE SET NULL (variant_id)
    ON UPDATE NO ACTION;

ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS fk_orders_customer_profile,
  ADD CONSTRAINT fk_orders_customer_profile
    FOREIGN KEY (restaurant_id, customer_profile_id)
    REFERENCES public.customer_profiles (restaurant_id, id)
    ON DELETE SET NULL (customer_profile_id)
    ON UPDATE NO ACTION;

ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS fk_orders_table,
  ADD CONSTRAINT fk_orders_table
    FOREIGN KEY (restaurant_id, dining_table_id)
    REFERENCES public.dining_tables (restaurant_id, id)
    ON DELETE SET NULL (dining_table_id)
    ON UPDATE NO ACTION;

ALTER TABLE public.payment_webhook_events
  DROP CONSTRAINT IF EXISTS fk_webhook_payment,
  ADD CONSTRAINT fk_webhook_payment
    FOREIGN KEY (restaurant_id, payment_id)
    REFERENCES public.payments (restaurant_id, id)
    ON DELETE SET NULL (payment_id)
    ON UPDATE NO ACTION;

ALTER TABLE public.payment_webhook_events
  DROP CONSTRAINT IF EXISTS fk_webhook_order,
  ADD CONSTRAINT fk_webhook_order
    FOREIGN KEY (restaurant_id, order_id)
    REFERENCES public.orders (restaurant_id, id)
    ON DELETE SET NULL (order_id)
    ON UPDATE NO ACTION;

ALTER TABLE public.notification_logs
  DROP CONSTRAINT IF EXISTS fk_notif_logs_order,
  ADD CONSTRAINT fk_notif_logs_order
    FOREIGN KEY (restaurant_id, order_id)
    REFERENCES public.orders (restaurant_id, id)
    ON DELETE SET NULL (order_id)
    ON UPDATE NO ACTION;

-- Atomic snapshot nullification when a dish or modifier_group is hard-deleted
-- Ensures variant_id/dish_id (and modifier_option_id/modifier_group_id) null together
-- so CHECK constraints remain satisfied regardless of RI trigger execution order.
CREATE OR REPLACE FUNCTION public.trg_nullify_order_item_dish_refs()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  UPDATE public.order_items
  SET dish_id = NULL,
      variant_id = NULL
  WHERE restaurant_id = OLD.restaurant_id
    AND dish_id = OLD.id;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_dishes_nullify_order_items ON public.dishes;
CREATE TRIGGER trg_dishes_nullify_order_items
  BEFORE DELETE ON public.dishes
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_nullify_order_item_dish_refs();

CREATE OR REPLACE FUNCTION public.trg_nullify_order_mod_group_refs()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  UPDATE public.order_item_modifiers
  SET modifier_group_id = NULL,
      modifier_option_id = NULL
  WHERE restaurant_id = OLD.restaurant_id
    AND modifier_group_id = OLD.id;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_modifier_groups_nullify_order_mods ON public.modifier_groups;
CREATE TRIGGER trg_modifier_groups_nullify_order_mods
  BEFORE DELETE ON public.modifier_groups
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_nullify_order_mod_group_refs();

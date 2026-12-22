-- ============================================================================
-- RestaurantOS — Deployment-Time Security, RLS & Privilege Verification
-- ============================================================================
-- Fails deployment (RAISE EXCEPTION) if any privilege, role-graph, schema,
-- SECURITY DEFINER, or tenant RLS invariant is violated.

DO $$
DECLARE
  v_count          pg_catalog.int4;
  v_missing        pg_catalog.text;
  v_bad_tables     pg_catalog.text;
  v_paths          pg_catalog.text;
  v_expected_qual  pg_catalog.text;
  v_expected_check pg_catalog.text;
  v_expected_roles pg_catalog.oid[];
BEGIN
  -- 1. Role attribute checks
  SELECT pg_catalog.count(*) INTO v_count
  FROM pg_catalog.pg_roles
  WHERE rolname = 'restaurantos_internal_fn'
    AND (rolcanlogin OR rolinherit OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR NOT rolbypassrls);
  IF v_count > 0 THEN
    RAISE EXCEPTION 'SECURITY VIOLATION: restaurantos_internal_fn attributes drifted';
  END IF;

  IF NOT pg_catalog.has_schema_privilege('restaurantos_internal_fn', 'public', 'USAGE') THEN
    RAISE EXCEPTION 'CONFIGURATION ERROR: restaurantos_internal_fn lacks USAGE on schema public';
  END IF;

  SELECT pg_catalog.count(*) INTO v_count
  FROM pg_catalog.pg_roles
  WHERE rolname IN ('restaurantos_app', 'restaurantos_worker', 'restaurantos_platform')
    AND (rolbypassrls OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication);
  IF v_count > 0 THEN
    RAISE EXCEPTION 'SECURITY VIOLATION: Runtime role holds BYPASSRLS or elevated cluster attribute';
  END IF;

  -- 2. Transitive pg_auth_members role graph (every edge AND'd for SET and INHERIT)
  WITH RECURSIVE role_graph AS (
    SELECT m.member,
           m.roleid,
           m.inherit_option,
           m.set_option,
           ARRAY[m.member, m.roleid] AS oid_path
    FROM pg_catalog.pg_auth_members m
    UNION ALL
    SELECT rg.member,
           m.roleid,
           (rg.inherit_option AND m.inherit_option) AS inherit_option,
           (rg.set_option AND m.set_option)         AS set_option,
           rg.oid_path || m.roleid
    FROM pg_catalog.pg_auth_members m
    JOIN role_graph rg ON m.member = rg.roleid
    WHERE NOT (m.roleid = ANY(rg.oid_path))
  ),
  effective_paths AS (
    SELECT rg.member,
           rg.roleid,
           pg_catalog.bool_or(rg.inherit_option) AS can_inherit,
           pg_catalog.bool_or(rg.set_option)     AS can_set_role
    FROM role_graph rg
    GROUP BY rg.member, rg.roleid
  )
  SELECT pg_catalog.string_agg(
           COALESCE(rm.rolname, 'PUBLIC(0)') || ' -> ' || rt.rolname ||
           ' (can_inherit=' || ep.can_inherit::pg_catalog.text ||
           ', can_set_role=' || ep.can_set_role::pg_catalog.text || ')',
           '; '
         )
  INTO v_paths
  FROM effective_paths ep
  LEFT JOIN pg_catalog.pg_roles rm ON rm.oid = ep.member
  JOIN pg_catalog.pg_roles rt ON rt.oid = ep.roleid
  WHERE rt.rolname IN ('restaurantos_internal_fn', 'restaurantos_migrator')
    AND (
      ep.member = 0::pg_catalog.oid
      OR rm.rolname IN ('restaurantos_app', 'restaurantos_worker', 'restaurantos_platform')
    );
  IF v_paths IS NOT NULL THEN
    RAISE EXCEPTION 'PRIVILEGE ESCALATION VIOLATION: Transitive membership path to privileged role: %', v_paths;
  END IF;

  -- 3. Native PostgreSQL MEMBER / USAGE / SET checks
  SELECT pg_catalog.count(*) INTO v_count
  FROM pg_catalog.pg_roles r_src
  CROSS JOIN pg_catalog.pg_roles r_dst
  WHERE r_src.rolname IN ('restaurantos_app', 'restaurantos_worker', 'restaurantos_platform')
    AND r_dst.rolname IN ('restaurantos_internal_fn', 'restaurantos_migrator')
    AND (
      pg_catalog.pg_has_role(r_src.oid, r_dst.oid, 'MEMBER')
      OR pg_catalog.pg_has_role(r_src.oid, r_dst.oid, 'USAGE')
      OR pg_catalog.pg_has_role(r_src.oid, r_dst.oid, 'SET')
    );
  IF v_count > 0 THEN
    RAISE EXCEPTION 'PRIVILEGE ESCALATION VIOLATION: Runtime role can MEMBER/USAGE/SET ROLE into privileged role';
  END IF;

  -- Verify migrator -> internal_fn never passively inherits BYPASSRLS
  SELECT pg_catalog.count(*) INTO v_count
  FROM pg_catalog.pg_auth_members m
  JOIN pg_catalog.pg_roles rm ON rm.oid = m.member
  JOIN pg_catalog.pg_roles rt ON rt.oid = m.roleid
  WHERE rm.rolname = 'restaurantos_migrator'
    AND rt.rolname = 'restaurantos_internal_fn'
    AND m.inherit_option = true;
  IF v_count > 0 THEN
    RAISE EXCEPTION 'SECURITY VIOLATION: restaurantos_migrator has INHERIT=true on restaurantos_internal_fn';
  END IF;

  -- 4. Zero residual CREATE privileges on public, drizzle, or internal_* schemas
  SELECT pg_catalog.count(*) INTO v_count
  FROM pg_catalog.pg_namespace n
  WHERE n.nspname IN ('public', 'drizzle', 'internal_worker', 'internal_directory', 'internal_platform')
    AND (
      pg_catalog.has_schema_privilege('public', n.oid, 'CREATE')
      OR EXISTS (
        SELECT 1
        FROM pg_catalog.pg_roles r
        WHERE r.rolname IN ('restaurantos_internal_fn', 'restaurantos_app', 'restaurantos_worker', 'restaurantos_platform')
          AND pg_catalog.has_schema_privilege(r.oid, n.oid, 'CREATE')
      )
    );
  IF v_count > 0 THEN
    RAISE EXCEPTION 'SECURITY VIOLATION: Unexpected schema CREATE privilege remains after setup';
  END IF;

  -- 5. SECURITY DEFINER hardening on all internal_* functions (pg_temp strictly last)
  SELECT pg_catalog.count(*) INTO v_count
  FROM pg_catalog.pg_proc p
  JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
  JOIN pg_catalog.pg_roles o ON o.oid = p.proowner
  WHERE n.nspname IN ('internal_worker', 'internal_directory', 'internal_platform')
    AND (
      NOT p.prosecdef
      OR o.rolname <> 'restaurantos_internal_fn'
      OR p.proconfig IS NULL
      OR NOT EXISTS (
        SELECT 1 FROM pg_catalog.unnest(p.proconfig) AS cfg
        WHERE pg_catalog.replace(cfg, ' ', '') = 'search_path=pg_catalog,public,pg_temp'
      )
      OR pg_catalog.has_function_privilege('public', p.oid, 'EXECUTE')
    );
  IF v_count > 0 THEN
    RAISE EXCEPTION 'SECURITY VIOLATION: Misconfigured SECURITY DEFINER function in internal_* schema';
  END IF;

  -- 6. Compile exact reference RLS policy via PostgreSQL parser/deparser
  DROP TABLE IF EXISTS _rls_reference_check;
  CREATE TEMP TABLE _rls_reference_check (restaurant_id pg_catalog.uuid) ON COMMIT DROP;
  CREATE POLICY _ref_tenant_policy ON _rls_reference_check
    AS PERMISSIVE FOR ALL
    TO restaurantos_app, restaurantos_worker, restaurantos_platform
    USING (
      restaurant_id = NULLIF(pg_catalog.current_setting('app.current_restaurant_id', true), '')::pg_catalog.uuid
    )
    WITH CHECK (
      restaurant_id = NULLIF(pg_catalog.current_setting('app.current_restaurant_id', true), '')::pg_catalog.uuid
    );

  SELECT pg_catalog.pg_get_expr(p.polqual, p.polrelid),
         pg_catalog.pg_get_expr(p.polwithcheck, p.polrelid)
  INTO v_expected_qual, v_expected_check
  FROM pg_catalog.pg_policy p
  WHERE p.polrelid = '_rls_reference_check'::pg_catalog.regclass
    AND p.polname  = '_ref_tenant_policy';

  SELECT pg_catalog.array_agg(r.oid ORDER BY r.oid)
  INTO v_expected_roles
  FROM pg_catalog.pg_roles r
  WHERE r.rolname IN ('restaurantos_app', 'restaurantos_worker', 'restaurantos_platform');

  -- 7. Every table in public with restaurant_id MUST have ENABLE + FORCE RLS
  SELECT pg_catalog.string_agg(c.relname, ', ' ORDER BY c.relname) INTO v_missing
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid
  WHERE n.nspname = 'public'
    AND c.relkind IN ('r', 'p')
    AND a.attname = 'restaurant_id'
    AND NOT a.attisdropped
    AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity);
  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'RLS VIOLATION: Missing ENABLE/FORCE ROW LEVEL SECURITY on: %', v_missing;
  END IF;

  -- 8. Exact single-policy AST, command, permissive, and role-coverage verification
  SELECT pg_catalog.string_agg(t.relname, ', ' ORDER BY t.relname) INTO v_bad_tables
  FROM (
    SELECT c.oid, c.relname
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND a.attname = 'restaurant_id'
      AND NOT a.attisdropped
  ) t
  WHERE (
    (SELECT pg_catalog.count(*) FROM pg_catalog.pg_policy p WHERE p.polrelid = t.oid) <> 1
  ) OR NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_policy p
    WHERE p.polrelid      = t.oid
      AND p.polname       = 'tenant_isolation_policy'
      AND p.polpermissive = true
      AND p.polcmd        = '*'
      AND NOT (0::pg_catalog.oid = ANY(p.polroles))
      AND (SELECT pg_catalog.array_agg(x ORDER BY x) FROM pg_catalog.unnest(p.polroles) AS x) = v_expected_roles
      AND pg_catalog.pg_get_expr(p.polqual, p.polrelid) IS NOT DISTINCT FROM v_expected_qual
      AND pg_catalog.pg_get_expr(p.polwithcheck, p.polrelid) IS NOT DISTINCT FROM v_expected_check
      AND NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_roles r
        WHERE r.rolname IN ('restaurantos_app', 'restaurantos_worker', 'restaurantos_platform')
          AND (
            pg_catalog.has_table_privilege(r.oid, t.oid, 'SELECT')
            OR pg_catalog.has_table_privilege(r.oid, t.oid, 'INSERT')
            OR pg_catalog.has_table_privilege(r.oid, t.oid, 'UPDATE')
            OR pg_catalog.has_table_privilege(r.oid, t.oid, 'DELETE')
          )
          AND NOT (r.oid = ANY(p.polroles))
      )
  );
  IF v_bad_tables IS NOT NULL THEN
    RAISE EXCEPTION 'RLS POLICY VIOLATION: Missing, extra, weakened, or mis-scoped policy on: %', v_bad_tables;
  END IF;

  DROP TABLE _rls_reference_check;

  -- 9. Guard against unallowlisted non-tenant tables in public
  SELECT pg_catalog.string_agg(c.relname, ', ' ORDER BY c.relname) INTO v_missing
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind IN ('r', 'p')
    AND c.relname NOT IN ('restaurants', 'user', 'session', 'account', 'verification', '__drizzle_migrations')
    AND NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_attribute a
      WHERE a.attrelid = c.oid AND a.attname = 'restaurant_id' AND NOT a.attisdropped
    );
  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'SCHEMA VIOLATION: Non-allowlisted public table missing restaurant_id: %', v_missing;
  END IF;
END $$;

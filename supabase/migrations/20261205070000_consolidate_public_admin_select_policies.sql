-- Consolidate overlapping public/admin SELECT policies without widening access.
-- Preserve the existing active-admin and company-scope checks for write operations.

DROP POLICY IF EXISTS "admins can manage categories in scope" ON public.categories;
DROP POLICY IF EXISTS "public can read active categories" ON public.categories;
CREATE POLICY "read categories in public or admin scope"
ON public.categories FOR SELECT TO anon, authenticated
USING (
  (is_active = true AND EXISTS (
    SELECT 1 FROM public.companies c
    WHERE c.id = categories.company_id AND c.is_active = true
  ))
  OR EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = (SELECT auth.uid()) AND p.is_active = true
      AND (p.role = 'group_admin' OR p.company_id = categories.company_id)
  )
);
CREATE POLICY "admins insert categories in scope"
ON public.categories FOR INSERT TO authenticated
WITH CHECK (EXISTS (
  SELECT 1 FROM public.profiles p
  WHERE p.id = (SELECT auth.uid()) AND p.is_active = true
    AND (p.role = 'group_admin' OR p.company_id = categories.company_id)
));
CREATE POLICY "admins update categories in scope"
ON public.categories FOR UPDATE TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.profiles p
  WHERE p.id = (SELECT auth.uid()) AND p.is_active = true
    AND (p.role = 'group_admin' OR p.company_id = categories.company_id)
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.profiles p
  WHERE p.id = (SELECT auth.uid()) AND p.is_active = true
    AND (p.role = 'group_admin' OR p.company_id = categories.company_id)
));
CREATE POLICY "admins delete categories in scope"
ON public.categories FOR DELETE TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.profiles p
  WHERE p.id = (SELECT auth.uid()) AND p.is_active = true
    AND (p.role = 'group_admin' OR p.company_id = categories.company_id)
));

DROP POLICY IF EXISTS "admins can manage companies" ON public.companies;
DROP POLICY IF EXISTS "public can read active companies" ON public.companies;
CREATE POLICY "read companies in public or admin scope"
ON public.companies FOR SELECT TO anon, authenticated
USING (
  is_active = true
  OR EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = (SELECT auth.uid()) AND p.is_active = true
      AND p.role = 'group_admin'
  )
);
CREATE POLICY "group admins insert companies"
ON public.companies FOR INSERT TO authenticated
WITH CHECK (EXISTS (
  SELECT 1 FROM public.profiles p
  WHERE p.id = (SELECT auth.uid()) AND p.is_active = true
    AND p.role = 'group_admin'
));
CREATE POLICY "group admins update companies"
ON public.companies FOR UPDATE TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.profiles p
  WHERE p.id = (SELECT auth.uid()) AND p.is_active = true
    AND p.role = 'group_admin'
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.profiles p
  WHERE p.id = (SELECT auth.uid()) AND p.is_active = true
    AND p.role = 'group_admin'
));
CREATE POLICY "group admins delete companies"
ON public.companies FOR DELETE TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.profiles p
  WHERE p.id = (SELECT auth.uid()) AND p.is_active = true
    AND p.role = 'group_admin'
));

DROP POLICY IF EXISTS "admins can manage products in scope" ON public.products;
DROP POLICY IF EXISTS "public can read published products" ON public.products;
CREATE POLICY "read products in public or admin scope"
ON public.products FOR SELECT TO anon, authenticated
USING (
  (status = 'published' AND EXISTS (
    SELECT 1 FROM public.companies c
    WHERE c.id = products.company_id AND c.is_active = true
  ))
  OR EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = (SELECT auth.uid()) AND p.is_active = true
      AND (p.role = 'group_admin' OR p.company_id = products.company_id)
  )
);
CREATE POLICY "admins insert products in scope"
ON public.products FOR INSERT TO authenticated
WITH CHECK (EXISTS (
  SELECT 1 FROM public.profiles p
  WHERE p.id = (SELECT auth.uid()) AND p.is_active = true
    AND (p.role = 'group_admin' OR p.company_id = products.company_id)
));
CREATE POLICY "admins update products in scope"
ON public.products FOR UPDATE TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.profiles p
  WHERE p.id = (SELECT auth.uid()) AND p.is_active = true
    AND (p.role = 'group_admin' OR p.company_id = products.company_id)
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.profiles p
  WHERE p.id = (SELECT auth.uid()) AND p.is_active = true
    AND (p.role = 'group_admin' OR p.company_id = products.company_id)
));
CREATE POLICY "admins delete products in scope"
ON public.products FOR DELETE TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.profiles p
  WHERE p.id = (SELECT auth.uid()) AND p.is_active = true
    AND (p.role = 'group_admin' OR p.company_id = products.company_id)
));

DROP POLICY IF EXISTS "admins can manage site content in scope" ON public.site_content;
DROP POLICY IF EXISTS "public can read published site content" ON public.site_content;
CREATE POLICY "read site content in public or admin scope"
ON public.site_content FOR SELECT TO anon, authenticated
USING (
  is_published = true
  OR EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = (SELECT auth.uid()) AND p.is_active = true
      AND (p.role = 'group_admin'
        OR (p.company_id = site_content.company_id AND site_content.company_id IS NOT NULL))
  )
);
CREATE POLICY "admins insert site content in scope"
ON public.site_content FOR INSERT TO authenticated
WITH CHECK (EXISTS (
  SELECT 1 FROM public.profiles p
  WHERE p.id = (SELECT auth.uid()) AND p.is_active = true
    AND (p.role = 'group_admin'
      OR (p.company_id = site_content.company_id AND site_content.company_id IS NOT NULL))
));
CREATE POLICY "admins update site content in scope"
ON public.site_content FOR UPDATE TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.profiles p
  WHERE p.id = (SELECT auth.uid()) AND p.is_active = true
    AND (p.role = 'group_admin'
      OR (p.company_id = site_content.company_id AND site_content.company_id IS NOT NULL))
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.profiles p
  WHERE p.id = (SELECT auth.uid()) AND p.is_active = true
    AND (p.role = 'group_admin'
      OR (p.company_id = site_content.company_id AND site_content.company_id IS NOT NULL))
));
CREATE POLICY "admins delete site content in scope"
ON public.site_content FOR DELETE TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.profiles p
  WHERE p.id = (SELECT auth.uid()) AND p.is_active = true
    AND (p.role = 'group_admin'
      OR (p.company_id = site_content.company_id AND site_content.company_id IS NOT NULL))
));

-- Index the FK used to associate an investor transaction with its creator.
CREATE INDEX IF NOT EXISTS partnership_investor_transactions_created_by_idx
ON public.partnership_investor_transactions (created_by)
WHERE created_by IS NOT NULL;

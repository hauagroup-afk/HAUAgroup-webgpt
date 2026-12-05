-- Create the order and all line items as one database transaction.
-- This RPC is callable only by the server-side service_role key.
create or replace function public.create_public_cod_order(
  p_order jsonb,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_order public.orders%rowtype;
  v_item_count integer;
begin
  if p_order is null or jsonb_typeof(p_order) <> 'object' then
    raise exception 'Invalid order payload' using errcode = '22023';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Invalid order items payload' using errcode = '22023';
  end if;

  v_item_count := jsonb_array_length(p_items);
  if v_item_count < 1 or v_item_count > 30 then
    raise exception 'Order must contain 1 to 30 items' using errcode = '22023';
  end if;

  insert into public.orders (
    order_number, company_id, customer_id, customer_name, customer_email,
    customer_phone, shipping_address, customer_note, order_status,
    payment_method, payment_status, subtotal, delivery_fee, discount, total
  ) values (
    p_order->>'order_number',
    (p_order->>'company_id')::uuid,
    nullif(p_order->>'customer_id', '')::uuid,
    p_order->>'customer_name',
    nullif(p_order->>'customer_email', ''),
    p_order->>'customer_phone',
    coalesce(p_order->'shipping_address', '{}'::jsonb),
    nullif(p_order->>'customer_note', ''),
    coalesce(p_order->>'order_status', 'pending_confirmation'),
    coalesce(p_order->>'payment_method', 'cod'),
    coalesce(p_order->>'payment_status', 'pending'),
    (p_order->>'subtotal')::numeric,
    (p_order->>'delivery_fee')::numeric,
    (p_order->>'discount')::numeric,
    (p_order->>'total')::numeric
  )
  returning * into v_order;

  insert into public.order_items (
    order_id, product_id, product_name, sku, quantity, unit_price, line_total
  )
  select
    v_order.id,
    item.product_id,
    item.product_name,
    item.sku,
    item.quantity,
    item.unit_price,
    item.line_total
  from jsonb_to_recordset(p_items) as item(
    product_id uuid,
    product_name jsonb,
    sku text,
    quantity integer,
    unit_price numeric,
    line_total numeric
  );

  return jsonb_build_object(
    'id', v_order.id,
    'order_number', v_order.order_number,
    'order_status', v_order.order_status,
    'payment_method', v_order.payment_method,
    'payment_status', v_order.payment_status,
    'total', v_order.total
  );
end;
$function$;

revoke all on function public.create_public_cod_order(jsonb, jsonb) from public;
revoke all on function public.create_public_cod_order(jsonb, jsonb) from anon;
revoke all on function public.create_public_cod_order(jsonb, jsonb) from authenticated;
grant execute on function public.create_public_cod_order(jsonb, jsonb) to service_role;

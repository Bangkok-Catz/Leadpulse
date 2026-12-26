-- Consignment: a won deal whose goods sit at the shop until the shop reports what sold.
--
-- ADDITIVE. One nullable column; existing deals stay null (not consignment).
--
-- deals.consignment_out: baht of goods still at the shop.
--   null = an ordinary win (invoiced), or not won.
--   > 0  = out on consignment.
--   0    = consignment, and everything has been reported.
-- Goods that sold are recorded in account_events (source 'app_consignment', order id
-- 'deal_<deal id>_sold_<uuid>'), so Sales counts them on the day they sold and not before.
-- deals.value stays what was won: sold so far + still out.

alter table public.deals
  add column if not exists consignment_out numeric
    constraint deals_consignment_out_not_negative check (consignment_out >= 0);

comment on column public.deals.consignment_out is
  'Baht still out on consignment. null = not consignment; 0 = all reported. Sold amounts are account_events with source app_consignment.';

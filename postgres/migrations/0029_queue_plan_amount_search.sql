-- Rebuild only orders whose allocation adds a new searchable currency/amount pair.
-- This uses the existing asynchronous queue and never rewrites ledger rows.
SELECT enqueue_search('order', affected.order_id)
FROM (
  SELECT DISTINCT order_id
  FROM order_cash_entries
  WHERE plan_currency IS NOT NULL AND plan_amount_minor IS NOT NULL
    AND (plan_currency <> currency OR plan_amount_minor <> amount_minor)
    AND (plan_currency <> 'USD' OR plan_amount_minor <> base_amount_minor)
) AS affected
ORDER BY affected.order_id;

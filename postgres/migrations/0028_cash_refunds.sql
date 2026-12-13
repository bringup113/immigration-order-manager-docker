-- Refunds retain the original direction. Signed amounts reverse every existing
-- aggregate, including plan allocations and the month of the refund.
ALTER TABLE order_cash_entries
  ADD COLUMN refund_of_id TEXT REFERENCES order_cash_entries(id),
  DROP CONSTRAINT order_cash_entries_amount_minor_check,
  DROP CONSTRAINT order_cash_entries_base_amount_minor_check,
  DROP CONSTRAINT order_cash_entries_plan_amount_minor_check,
  ADD CONSTRAINT order_cash_entry_signs CHECK (
    (refund_of_id IS NULL AND amount_minor > 0 AND base_amount_minor > 0
      AND (plan_amount_minor IS NULL OR plan_amount_minor > 0))
    OR
    (refund_of_id IS NOT NULL AND refund_of_id <> id AND amount_minor < 0
      AND base_amount_minor <= 0 AND (plan_amount_minor IS NULL OR plan_amount_minor <= 0))
  );

CREATE INDEX order_cash_refund_original_idx ON order_cash_entries(refund_of_id)
  WHERE refund_of_id IS NOT NULL;

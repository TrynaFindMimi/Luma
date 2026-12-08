ALTER TABLE cards ADD COLUMN customer_phone_hash char(64);
ALTER TABLE cards ADD COLUMN customer_phone_last4 char(4);
CREATE UNIQUE INDEX cards_business_customer_phone_uq
  ON cards (business_id, customer_phone_hash)
  WHERE customer_phone_hash IS NOT NULL;

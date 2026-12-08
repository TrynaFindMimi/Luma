import test from "node:test";
import assert from "node:assert/strict";
import { normalizeCustomerPhone } from "../lib/customer-phone";

process.env.CUSTOMER_PHONE_HASH_SECRET = "unit-test-phone-hash-secret-long-enough";

test("phone normalization is stable and stores only an HMAC hash plus last four digits", () => {
  const first = normalizeCustomerPhone("+34 600 000 000");
  const second = normalizeCustomerPhone("+34600000000");
  assert.equal(first.phoneHash, second.phoneHash);
  assert.equal(first.phoneHash.length, 64);
  assert.equal(first.last4, "0000");
  assert.equal("phone" in first, false);
});

test("phone dedupe requires international E.164 prefix", () => {
  assert.throws(() => normalizeCustomerPhone("600 000 000"), /prefijo de país/);
  assert.throws(() => normalizeCustomerPhone("+34 123"), /prefijo de país/);
});

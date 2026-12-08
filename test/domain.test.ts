import test from "node:test";
import assert from "node:assert/strict";
import { assertCanIssue, assertQuotaCanBeReduced, availableQuota } from "../lib/domain";

test("available quota includes returned stock and subtracts reservations", () => {
  assert.equal(availableQuota({ assigned: 100, issued: 40, reserved: 10, returned: 5 }), 55);
});

test("issue allows an exact fit but rejects oversubscription and invalid batch sizes", () => {
  const quota = { assigned: 100, issued: 40, reserved: 10, returned: 5 };
  assert.doesNotThrow(() => assertCanIssue(quota, 55));
  assert.throws(() => assertCanIssue(quota, 56), /Cupo insuficiente/);
  assert.throws(() => assertCanIssue({ assigned: 1, issued: 1, reserved: 0, returned: 0 }, 1), /No quedan/);
  assert.throws(() => assertCanIssue(quota, 0), /entre 1 y 500/);
  assert.throws(() => assertCanIssue(quota, 501), /entre 1 y 500/);
});

test("quota reduction cannot undercut issued and reserved commitments", () => {
  const quota = { assigned: 100, issued: 70, reserved: 15, returned: 5 };
  assert.doesNotThrow(() => assertQuotaCanBeReduced(quota, 80));
  assert.throws(() => assertQuotaCanBeReduced(quota, 79), /mínimo permitido es 80/);
  assert.throws(() => assertQuotaCanBeReduced(quota, -1), /entero no negativo/);
});

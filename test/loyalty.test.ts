import test from "node:test";
import assert from "node:assert/strict";
import { calculateDiscount, calculateVisitProgress } from "../lib/loyalty";

test("fifth visit earns a reward and starts the next stamp cycle", () => {
  let stamps = 0;
  let earned = 0;
  for (let visit = 0; visit < 5; visit += 1) {
    const result = calculateVisitProgress(stamps, 5);
    stamps = result.stampsAfter;
    earned += result.rewardsEarned;
  }
  assert.equal(stamps, 0);
  assert.equal(earned, 1);
});

test("ten-visit rule carries excess stamps and can bank multiple rewards", () => {
  assert.deepEqual(calculateVisitProgress(9, 10), { stampsAfter: 0, rewardsEarned: 1 });
  assert.deepEqual(calculateVisitProgress(9, 5), { stampsAfter: 0, rewardsEarned: 2 });
  assert.deepEqual(calculateVisitProgress(10, 5), { stampsAfter: 1, rewardsEarned: 2 });
});

test("reward percentage applies to a future purchase in minor currency units", () => {
  assert.equal(calculateDiscount(4_500, 10), 450);
  assert.equal(calculateDiscount(1_999, 15), 299);
  assert.throws(() => calculateDiscount(0, 10), /positivo/);
  assert.throws(() => calculateDiscount(1_000, 101), /entre 0 y 100/);
  assert.throws(() => calculateVisitProgress(0, 7), /5 o 10/);
});

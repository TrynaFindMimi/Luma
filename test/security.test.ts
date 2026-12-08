import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { issueRegistrationToken, makeClaimUrl, verifyRegistrationToken } from "../lib/security";
import { verifyTotp } from "../lib/password";

process.env.REGISTRATION_SIGNING_SECRET = "a".repeat(48);

test("registration token is signed, expires, and contains no personal data", () => {
  const registration = issueRegistrationToken("f95c3b9e-950e-4d86-b9ba-1cb71f38bb21", 1_800_000_000);
  const verified = verifyRegistrationToken(registration.signedValue, 1_800_000_001);
  assert.ok(verified);
  assert.equal(verified.cardId, "f95c3b9e-950e-4d86-b9ba-1cb71f38bb21");
  assert.equal(verified.tokenHash, registration.tokenHash);
  assert.equal(verifyRegistrationToken(registration.signedValue, 1_800_000_000 + 60 * 60 * 24 * 4), null);
  assert.equal(registration.signedValue.includes("@"), false);
  assert.match(makeClaimUrl(registration.signedValue), /^http:\/\/localhost:3000\/claim\?token=/);
});

test("registration token rejects tampering", () => {
  const registration = issueRegistrationToken("f95c3b9e-950e-4d86-b9ba-1cb71f38bb21", 1_800_000_000);
  const tampered = `${registration.signedValue.slice(0, -1)}x`;
  assert.equal(verifyRegistrationToken(tampered, 1_800_000_001), null);
});

test("TOTP accepts current 6 digit code and rejects a wrong code", () => {
  const secret = "JBSWY3DPEHPK3PXP";
  const now = 1_800_000_000_000;
  const counter = Math.floor(now / 30_000);
  const bytes = Buffer.alloc(8);
  bytes.writeBigUInt64BE(BigInt(counter));
  // Generate the code with the same base32 test secret, independent of verifyTotp.
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const decode = (value: string) => {
    let bits = "";
    for (const char of value) bits += alphabet.indexOf(char).toString(2).padStart(5, "0");
    const values = [];
    for (let i = 0; i + 8 <= bits.length; i += 8) values.push(parseInt(bits.slice(i, i + 8), 2));
    return Buffer.from(values);
  };
  const key = decode(secret);
  const correctDigest = createHmac("sha1", key).update(bytes).digest();
  const offset = correctDigest[correctDigest.length - 1] & 15;
  const binary = ((correctDigest[offset] & 127) << 24) | (correctDigest[offset + 1] << 16) | (correctDigest[offset + 2] << 8) | correctDigest[offset + 3];
  const code = String(binary % 1_000_000).padStart(6, "0");
  assert.equal(verifyTotp(secret, code, now), true);
  const wrongCode = code === "000001" ? "000002" : "000001";
  assert.equal(verifyTotp(secret, wrongCode, now), false);
});

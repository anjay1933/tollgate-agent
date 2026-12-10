import { test } from "node:test";
import assert from "node:assert/strict";
import { createPolicy } from "../src/policy.js";

const base = { maxAmountPerTxUsd: 0.5, maxTotalUsd: 2, ttlSeconds: 3600 };

test("allows a call inside all limits and tracks spend", () => {
  const p = createPolicy(base);
  const r = p.record({ url: "https://api.example.com/x", amountUsd: 0.25 });
  assert.equal(r.allowed, true);
  assert.equal(r.remainingUsd, 1.75);
  assert.equal(p.summary().calls, 1);
});

test("denies over per-transaction cap", () => {
  const p = createPolicy(base);
  const r = p.evaluate({ url: "https://api.example.com/x", amountUsd: 0.51 });
  assert.deepEqual([r.allowed, r.reason], [false, "per_tx_limit_exceeded"]);
});

test("denies when total cap would be exceeded, exact cap is allowed", () => {
  const p = createPolicy(base);
  for (let i = 0; i < 4; i++) p.record({ url: "https://api.example.com/x", amountUsd: 0.5 });
  assert.equal(p.summary().remainingUsd, 0);
  const r = p.evaluate({ url: "https://api.example.com/x", amountUsd: 0.01 });
  assert.equal(r.reason, "total_limit_exceeded");
});

test("denies non-allowlisted host and bad input", () => {
  const p = createPolicy({ ...base, allowedHosts: ["api.example.com"] });
  assert.equal(p.evaluate({ url: "https://evil.example.net/", amountUsd: 0.1 }).reason,
    "endpoint_forbidden");
  assert.equal(p.evaluate({ url: "not a url", amountUsd: 0.1 }).reason, "invalid_url");
  assert.equal(p.evaluate({ url: "https://api.example.com/", amountUsd: -1 }).reason,
    "invalid_amount");
});

test("denies after session expiry", () => {
  let t = 1_000_000;
  const p = createPolicy({ ...base, now: () => t });
  t += 3601 * 1000;
  assert.equal(p.evaluate({ url: "https://api.example.com/", amountUsd: 0.1 }).reason,
    "session_expired");
});

test("rejects invalid policy config", () => {
  assert.throws(() => createPolicy({ ...base, maxTotalUsd: 0 }), TypeError);
});

test("passport command carries the same limits", () => {
  const p = createPolicy(base);
  const cmd = p.passportSessionCommand("demo task");
  assert.match(cmd, /kpass session create/);
  assert.match(cmd, /--max-amount-per-tx 0\.5/);
  assert.match(cmd, /--max-total-amount 2/);
  assert.match(cmd, /--ttl 1h/);
});

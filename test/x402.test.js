import { test } from "node:test";
import assert from "node:assert/strict";
import { paymentTerms, parsePaymentHeader, checkAuthorization } from "../src/x402.js";
import { graph, validateGraph } from "../graph/workflow.js";

const PAY_TO = "0x1111111111111111111111111111111111111111";

test("payment terms follow the Kite x402 seller shape", () => {
  const terms = paymentTerms({ priceUsd: 0.01, payTo: PAY_TO, resource: "https://x.test/api" });
  const accept = terms.accepts[0];
  assert.equal(accept.scheme, "exact");
  assert.equal(accept.network, "base");
  assert.equal(accept.maxAmountRequired, "10000"); // 0.01 USDC, 6 decimals
  assert.equal(accept.asset, "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913");
  assert.equal(accept.payTo, PAY_TO);
});

test("payment terms reject bad payee, price, network", () => {
  assert.throws(() => paymentTerms({ priceUsd: 1, payTo: "nope" }), TypeError);
  assert.throws(() => paymentTerms({ priceUsd: 0, payTo: PAY_TO }), TypeError);
  assert.throws(
    () => paymentTerms({ priceUsd: 1, payTo: PAY_TO, network: "doge" }), TypeError);
});

function header(auth) {
  return Buffer.from(JSON.stringify({
    x402Version: 1, scheme: "exact", network: "base",
    payload: { signature: "0x", authorization: auth },
  })).toString("base64");
}

const auth = {
  from: "0x2222222222222222222222222222222222222222",
  to: PAY_TO, value: "10000",
  validAfter: "100", validBefore: "9999999999", nonce: "0xabc",
};

test("parses a well-formed X-Payment header", () => {
  const parsed = parsePaymentHeader(header(auth));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.authorization.value, "10000");
});

test("rejects missing and malformed headers", () => {
  assert.equal(parsePaymentHeader(undefined).reason, "missing");
  assert.equal(parsePaymentHeader("!!!").reason, "not_base64_json");
  const { nonce, ...noNonce } = auth;
  assert.equal(parsePaymentHeader(header(noNonce)).reason, "missing_nonce");
});

test("authorization checks: payee, amount, validity window", () => {
  const opts = { payTo: PAY_TO, priceUsd: 0.01, nowSeconds: 1000 };
  assert.equal(checkAuthorization(auth, opts).ok, true);
  assert.equal(checkAuthorization({ ...auth, to: auth.from }, opts).reason, "wrong_payee");
  assert.equal(checkAuthorization({ ...auth, value: "9999" }, opts).reason, "underpaid");
  assert.equal(checkAuthorization(auth, { ...opts, nowSeconds: 50 }).reason, "not_yet_valid");
  assert.equal(
    checkAuthorization(auth, { ...opts, nowSeconds: 99999999999 }).reason, "expired");
});

test("SERV graph is wired: every task reachable, dependencies have edges", () => {
  assert.deepEqual(validateGraph(graph), []);
});

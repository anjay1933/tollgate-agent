// x402 payment terms, following the Kite service-provider guide
// (docs.gokite.ai/passport/seller): an unpaid request gets HTTP 402 with
// scheme/network/maxAmountRequired/asset/payTo; the agent retries with an
// X-Payment header carrying a base64 authorization; settlement happens via
// a facilitator calling transferWithAuthorization.

export const NETWORKS = {
  base: { caip2: "eip155:8453", usdc: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" },
  polygon: { caip2: "eip155:137", usdc: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359" },
  avalanche: { caip2: "eip155:43114", usdc: "0xB97EF9Ef8734C687aD398351170Cef1776aD4e4F" },
};

export function paymentTerms({ priceUsd, payTo, network = "base", resource, description = "" }) {
  const net = NETWORKS[network];
  if (!net) throw new TypeError(`unsupported network: ${network}`);
  if (!/^0x[0-9a-fA-F]{40}$/.test(payTo ?? "")) {
    throw new TypeError("payTo must be an EVM address");
  }
  if (!Number.isFinite(priceUsd) || priceUsd <= 0) {
    throw new TypeError("priceUsd must be a positive number");
  }
  return {
    x402Version: 1,
    error: "X-PAYMENT header is required",
    accepts: [
      {
        scheme: "exact",
        network,
        maxAmountRequired: String(Math.round(priceUsd * 1e6)), // USDC, 6 decimals
        resource,
        description,
        mimeType: "application/json",
        payTo,
        maxTimeoutSeconds: 60,
        asset: net.usdc,
        extra: { name: "USD Coin", version: "2" },
      },
    ],
  };
}

// Parse an X-Payment header without trusting it: shape checks only.
// Real verification/settlement is delegated to a facilitator (see README).
export function parsePaymentHeader(header) {
  if (!header || typeof header !== "string") return { ok: false, reason: "missing" };
  let decoded;
  try {
    decoded = JSON.parse(Buffer.from(header, "base64").toString("utf8"));
  } catch {
    return { ok: false, reason: "not_base64_json" };
  }
  const auth = decoded?.payload?.authorization;
  if (decoded?.scheme !== "exact" || !auth) return { ok: false, reason: "bad_shape" };
  for (const field of ["from", "to", "value", "validAfter", "validBefore", "nonce"]) {
    if (auth[field] === undefined) return { ok: false, reason: `missing_${field}` };
  }
  return { ok: true, authorization: auth, network: decoded.network ?? null };
}

export function checkAuthorization(auth, { payTo, priceUsd, nowSeconds }) {
  if (auth.to.toLowerCase() !== payTo.toLowerCase()) {
    return { ok: false, reason: "wrong_payee" };
  }
  if (BigInt(auth.value) < BigInt(Math.round(priceUsd * 1e6))) {
    return { ok: false, reason: "underpaid" };
  }
  if (nowSeconds < Number(auth.validAfter)) return { ok: false, reason: "not_yet_valid" };
  if (nowSeconds > Number(auth.validBefore)) return { ok: false, reason: "expired" };
  return { ok: true };
}

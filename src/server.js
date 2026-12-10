// Tollgate seller endpoint: a tiny paid API that speaks x402 the way Kite
// Agent Passport expects, plus a free budget-check endpoint agents can call
// before spending. Settlement verification is intentionally pluggable:
// set FACILITATOR_URL to delegate /verify + /settle; without it, payments
// are shape-checked only and responses are marked "unsettled" (demo mode).
import { createServer } from "node:http";
import { createPolicy } from "./policy.js";
import { paymentTerms, parsePaymentHeader, checkAuthorization } from "./x402.js";

const PORT = Number(process.env.PORT ?? 4021);
const PAY_TO = process.env.PAY_TO ?? "0x0000000000000000000000000000000000000000";
const PRICE_USD = Number(process.env.PRICE_USD ?? 0.01);
const FACILITATOR_URL = process.env.FACILITATOR_URL ?? "";

const policy = createPolicy({
  maxAmountPerTxUsd: Number(process.env.MAX_PER_TX_USD ?? 1),
  maxTotalUsd: Number(process.env.MAX_TOTAL_USD ?? 5),
  ttlSeconds: Number(process.env.SESSION_TTL_SECONDS ?? 86400),
});

function send(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body, null, 2));
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  try {
    if (req.method === "GET" && url.pathname === "/health") {
      return send(res, 200, { ok: true, service: "tollgate", priceUsd: PRICE_USD });
    }
    if (req.method === "POST" && url.pathname === "/budget/check") {
      const { url: target, amountUsd } = await readJson(req);
      return send(res, 200, policy.evaluate({ url: target, amountUsd }));
    }
    if (req.method === "GET" && url.pathname === "/budget/summary") {
      return send(res, 200, policy.summary());
    }
    if (req.method === "GET" && url.pathname === "/api/insight") {
      const header = req.headers["x-payment"];
      if (!header) {
        return send(res, 402, paymentTerms({
          priceUsd: PRICE_USD, payTo: PAY_TO, resource: url.href,
          description: "One budget insight from Tollgate",
        }));
      }
      const parsed = parsePaymentHeader(header);
      if (!parsed.ok) return send(res, 400, { error: `bad X-Payment: ${parsed.reason}` });
      const checked = checkAuthorization(parsed.authorization, {
        payTo: PAY_TO, priceUsd: PRICE_USD,
        nowSeconds: Math.floor(Date.now() / 1000),
      });
      if (!checked.ok) return send(res, 402, { error: checked.reason });
      let settlement = "unsettled-demo";
      if (FACILITATOR_URL) {
        const settleRes = await fetch(`${FACILITATOR_URL}/settle`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ paymentPayload: header }),
        });
        if (!settleRes.ok) return send(res, 402, { error: "settlement_failed" });
        settlement = "settled";
      }
      policy.record({ url: url.href, amountUsd: PRICE_USD, note: settlement });
      return send(res, 200, {
        insight: "Agents overspend on retries, not on first calls. Cap per-tx and total separately.",
        settlement,
        budget: policy.summary(),
      });
    }
    return send(res, 404, { error: "not_found" });
  } catch (err) {
    return send(res, 500, { error: String(err?.message ?? err) });
  }
});

if (import.meta.url === `file://${process.argv[1]}`) {
  server.listen(PORT, () => console.log(`tollgate listening on :${PORT}`));
}

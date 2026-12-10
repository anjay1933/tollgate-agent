// Local demo: plan a spending session, check calls against the policy, and
// print the kpass command a human would approve. No network, no money.
import { createPolicy } from "./policy.js";

const policy = createPolicy({
  maxAmountPerTxUsd: 0.5,
  maxTotalUsd: 2,
  ttlSeconds: 7200,
  allowedHosts: ["x402.dev.gokite.ai", "api.example.com"],
});

const calls = [
  { url: "https://x402.dev.gokite.ai/api/weather?location=Jakarta", amountUsd: 0.05 },
  { url: "https://api.example.com/research", amountUsd: 0.4 },
  { url: "https://api.example.com/research", amountUsd: 0.9 }, // over per-tx cap
  { url: "https://unknown.example.net/scrape", amountUsd: 0.1 }, // host not allowed
  { url: "https://api.example.com/research", amountUsd: 0.5 },
  { url: "https://api.example.com/research", amountUsd: 0.5 },
  { url: "https://api.example.com/research", amountUsd: 0.5 },
];

for (const call of calls) {
  const result = policy.record(call);
  console.log(
    result.allowed
      ? `ALLOW $${call.amountUsd} ${call.url} (remaining $${result.remainingUsd})`
      : `DENY  $${call.amountUsd} ${call.url} (${result.reason})`,
  );
}

console.log("\nSummary:", JSON.stringify(policy.summary(), null, 2));
console.log("\nApprove this plan in Kite Passport with:\n" +
  policy.passportSessionCommand("Tollgate demo: paid API calls under budget"));

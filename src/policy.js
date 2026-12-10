// Budget policy engine: decides whether an agent may pay for an API call.
// Mirrors Kite Agent Passport spending-session semantics (per-tx cap, total
// cap, time window, endpoint allowlist) so a plan can be checked locally
// before a real Passport session is requested.

export function createPolicy({
  maxAmountPerTxUsd,
  maxTotalUsd,
  ttlSeconds,
  allowedHosts = [],
  now = () => Date.now(),
} = {}) {
  for (const [name, value] of Object.entries({ maxAmountPerTxUsd, maxTotalUsd, ttlSeconds })) {
    if (!Number.isFinite(value) || value <= 0) {
      throw new TypeError(`${name} must be a positive number`);
    }
  }
  const startedAt = now();
  const expiresAt = startedAt + ttlSeconds * 1000;
  let spentUsd = 0;
  const ledger = [];

  function evaluate({ url, amountUsd }) {
    if (!Number.isFinite(amountUsd) || amountUsd < 0) {
      return { allowed: false, reason: "invalid_amount" };
    }
    let host;
    try {
      host = new URL(url).hostname;
    } catch {
      return { allowed: false, reason: "invalid_url" };
    }
    if (now() > expiresAt) return { allowed: false, reason: "session_expired" };
    if (allowedHosts.length > 0 && !allowedHosts.includes(host)) {
      return { allowed: false, reason: "endpoint_forbidden", host };
    }
    if (amountUsd > maxAmountPerTxUsd) {
      return { allowed: false, reason: "per_tx_limit_exceeded", limitUsd: maxAmountPerTxUsd };
    }
    if (spentUsd + amountUsd > maxTotalUsd) {
      return {
        allowed: false,
        reason: "total_limit_exceeded",
        remainingUsd: round6(maxTotalUsd - spentUsd),
      };
    }
    return { allowed: true, remainingUsd: round6(maxTotalUsd - spentUsd - amountUsd) };
  }

  function record({ url, amountUsd, note = "" }) {
    const verdict = evaluate({ url, amountUsd });
    if (!verdict.allowed) return verdict;
    spentUsd = round6(spentUsd + amountUsd);
    const entry = { url, amountUsd, note, at: new Date(now()).toISOString() };
    ledger.push(entry);
    return { allowed: true, entry, spentUsd, remainingUsd: round6(maxTotalUsd - spentUsd) };
  }

  function summary() {
    return {
      maxAmountPerTxUsd,
      maxTotalUsd,
      spentUsd,
      remainingUsd: round6(maxTotalUsd - spentUsd),
      expiresAt: new Date(expiresAt).toISOString(),
      calls: ledger.length,
      ledger: [...ledger],
    };
  }

  // The exact kpass command a human approves with their passkey to turn this
  // local plan into a real Kite Passport spending session.
  function passportSessionCommand(taskSummary) {
    const ttl = ttlSeconds % 3600 === 0 ? `${ttlSeconds / 3600}h` : `${ttlSeconds}s`;
    return [
      "kpass session create",
      `--task-summary ${JSON.stringify(taskSummary)}`,
      `--max-amount-per-tx ${maxAmountPerTxUsd}`,
      `--max-total-amount ${maxTotalUsd}`,
      `--ttl ${ttl}`,
      "--assets USDC",
      "--output json",
    ].join(" ");
  }

  return { evaluate, record, summary, passportSessionCommand };
}

function round6(n) {
  return Math.round(n * 1e6) / 1e6;
}

// SERV Graph definition for Tollgate, as declarative data.
//
// The graph is a sequential pipeline (OpenServ workflows need explicit edges
// between trigger and tasks, not just dependencies):
//
//   cron trigger ──> budget-check ──> paid-call ──> report
//
// `provision.mjs` turns this definition into a live OpenServ workflow via
// @openserv-labs/client. Keeping the graph as data means it is reviewable in
// git and diffable month to month, which is the point of the builder program.

export const graph = {
  name: "Tollgate",
  goal:
    "Guard an AI agent's paid-API spending: check every planned x402 call " +
    "against a budget policy (per-transaction cap, total cap, endpoint " +
    "allowlist, session expiry) before Kite Agent Passport pays for it, " +
    "then report what was allowed, denied, and spent.",
  trigger: { type: "cron", schedule: "0 9 * * *", description: "Daily budget review" },
  tasks: [
    {
      id: "budget-check",
      description:
        "Evaluate planned paid API calls against the Tollgate policy " +
        "(POST /budget/check) and list allowed vs denied with reasons.",
    },
    {
      id: "paid-call",
      description:
        "For allowed calls only, execute the x402 payment through Kite " +
        "Agent Passport within the approved spending session limits.",
      dependsOn: ["budget-check"],
    },
    {
      id: "report",
      description:
        "Summarize spend, remaining budget, and denials from " +
        "GET /budget/summary into a short progress report.",
      dependsOn: ["paid-call"],
    },
  ],
  edges: [
    { from: "trigger", to: "budget-check" },
    { from: "budget-check", to: "paid-call" },
    { from: "paid-call", to: "report" },
  ],
};

export function validateGraph(g) {
  const ids = new Set(["trigger", ...g.tasks.map((t) => t.id)]);
  const problems = [];
  for (const edge of g.edges) {
    if (!ids.has(edge.from)) problems.push(`edge from unknown node: ${edge.from}`);
    if (!ids.has(edge.to)) problems.push(`edge to unknown node: ${edge.to}`);
  }
  for (const task of g.tasks) {
    if (!g.edges.some((e) => e.to === task.id)) {
      problems.push(`task has no incoming edge: ${task.id}`);
    }
    for (const dep of task.dependsOn ?? []) {
      if (!g.edges.some((e) => e.from === dep && e.to === task.id)) {
        problems.push(`dependency ${dep} -> ${task.id} has no edge`);
      }
    }
  }
  return problems;
}

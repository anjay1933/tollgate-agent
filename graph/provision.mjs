// Create/update the live SERV Graph on OpenServ from graph/workflow.js.
//
// Requires: npm install @openserv-labs/client
// First run creates an OpenServ account from a locally generated wallet
// (no email) and persists state to .openserv.json — that file contains
// credentials, it is gitignored, never commit it.
//
// This script is NOT run automatically: provisioning registers a public
// agent identity, so a human runs it deliberately once.
import { graph, validateGraph } from "./workflow.js";

const problems = validateGraph(graph);
if (problems.length > 0) {
  console.error("Graph is invalid:\n" + problems.join("\n"));
  process.exit(1);
}

let client;
try {
  client = await import("@openserv-labs/client");
} catch {
  console.error("Missing dependency. Run: npm install @openserv-labs/client");
  process.exit(1);
}

const { provision, triggers } = client;
const result = await provision({
  workflow: {
    name: graph.name,
    goal: graph.goal,
    trigger: triggers.cron({ schedule: graph.trigger.schedule }),
    task: { description: graph.tasks.map((t) => `${t.id}: ${t.description}`).join("\n") },
  },
});
console.log("Provisioned Tollgate workflow:", JSON.stringify(result, null, 2));
console.log("Screenshot the workflow graph in the OpenServ UI for the progress post.");

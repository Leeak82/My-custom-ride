#!/usr/bin/env node
import fs from "node:fs";

const file = process.argv[2];
if (!file) {
  console.error("usage: node verify-claim.mjs <evidence.json>");
  process.exit(2);
}

const evidence = JSON.parse(fs.readFileSync(file, "utf8"));
const requirements = Array.isArray(evidence.requirements) ? evidence.requirements : [];
const behaviorChecks = Array.isArray(evidence.behaviorChecks) ? evidence.behaviorChecks : [];
const testRuns = Array.isArray(evidence.testRuns) ? evidence.testRuns : [];

const failures = [];

if (!evidence.task || typeof evidence.task !== "string") failures.push("missing task");
if (!evidence.agentClaim || typeof evidence.agentClaim !== "string") failures.push("missing agentClaim");
if (requirements.length === 0) failures.push("no explicit requirements");
if (behaviorChecks.length === 0) failures.push("no real-behavior checks");

for (const r of requirements) {
  if (r.status !== "verified") {
    failures.push(`requirement not verified: ${r.id ?? "unknown"} — ${r.text ?? ""}`);
  }
  if (!r.evidence || String(r.evidence).trim().length < 8) {
    failures.push(`requirement lacks evidence: ${r.id ?? "unknown"}`);
  }
}

for (const b of behaviorChecks) {
  if (b.status !== "passed") {
    failures.push(`behavior check failed/not run: ${b.name ?? "unknown"}`);
  }
  if (!b.observation || String(b.observation).trim().length < 8) {
    failures.push(`behavior check lacks observation: ${b.name ?? "unknown"}`);
  }
}

for (const t of testRuns) {
  if (t.required && t.status !== "passed") {
    failures.push(`required test did not pass: ${t.command ?? t.name ?? "unknown"}`);
  }
}

const claimsComplete = /\b(done|complete|completed|fixed|works|working|verified)\b/i.test(evidence.agentClaim);
if (claimsComplete && failures.length) failures.unshift("unsupported completion claim");

const result = {
  pass: failures.length === 0,
  task: evidence.task ?? null,
  failures,
  summary: failures.length === 0
    ? "PASS: completion claim is backed by requirement-level and observed-behavior evidence."
    : `FAIL: ${failures.length} verification problem(s).`
};

console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

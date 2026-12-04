#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const baselinePath = resolve(root, "security/pnpm-audit-baseline.json");
const baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
const known = new Set((baseline.advisories ?? []).map((item) => item.id));

const command = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const audit = spawnSync(command, ["audit", "--json"], {
  cwd: root,
  encoding: "utf8",
  shell: process.platform === "win32",
  maxBuffer: 32 * 1024 * 1024,
});

if (audit.error) {
  console.error("Unable to execute pnpm audit:", audit.error.message);
  process.exit(2);
}

const output = (audit.stdout ?? "").trim();
const start = output.indexOf("{");
const end = output.lastIndexOf("}");
if (start < 0 || end < start) {
  console.error("pnpm audit did not return parseable JSON; failing closed.");
  console.error((audit.stderr ?? "").slice(-4000));
  process.exit(2);
}

let report;
try {
  report = JSON.parse(output.slice(start, end + 1));
} catch (error) {
  console.error("Unable to parse pnpm audit JSON:", error.message);
  process.exit(2);
}

const current = new Map();
const ghsa = (value) => {
  if (typeof value !== "string") return undefined;
  return value.match(/GHSA-[a-z0-9-]+/i)?.[0]?.toUpperCase();
};

for (const [key, advisory] of Object.entries(report.advisories ?? {})) {
  const id = ghsa(advisory.url) ?? ghsa(advisory.github_advisory_id) ?? ghsa(key);
  if (id) current.set(id, {
    package: advisory.module_name ?? advisory.name ?? "unknown",
    severity: advisory.severity ?? "unknown",
    title: advisory.title ?? "Untitled advisory",
  });
}

for (const [packageName, vulnerability] of Object.entries(report.vulnerabilities ?? {})) {
  for (const via of vulnerability.via ?? []) {
    if (!via || typeof via !== "object") continue;
    const id = ghsa(via.url) ?? ghsa(via.github_advisory_id) ?? ghsa(via.source);
    if (id) current.set(id, {
      package: packageName,
      severity: via.severity ?? vulnerability.severity ?? "unknown",
      title: via.title ?? "Untitled advisory",
    });
  }
}

const reportedTotal = report.metadata?.vulnerabilities?.total ?? 0;
if (reportedTotal > 0 && current.size === 0) {
  console.error("pnpm reported vulnerabilities but no GHSA identifiers could be extracted; failing closed.");
  process.exit(2);
}

const newFindings = [...current.entries()].filter(([id]) => !known.has(id));
const unresolvedBaseline = [...current.entries()].filter(([id]) => known.has(id));
const resolvedBaseline = [...known].filter((id) => !current.has(id));

console.log(`pnpm audit: ${current.size} unique GHSA advisories currently present.`);
console.log(`Temporary baseline: ${known.size} advisories; still present: ${unresolvedBaseline.length}; resolved: ${resolvedBaseline.length}.`);

if (newFindings.length > 0) {
  console.error("New advisories not present in the approved remediation baseline:");
  for (const [id, item] of newFindings) {
    console.error(`- ${id} [${item.severity}] ${item.package}: ${item.title}`);
  }
  process.exit(1);
}

if (known.size === 0 && current.size > 0) {
  console.error("The remediation baseline is empty but pnpm audit still reports vulnerabilities.");
  process.exit(1);
}

if (unresolvedBaseline.length > 0) {
  console.warn("Existing baseline findings remain. Remove each resolved GHSA from security/pnpm-audit-baseline.json as dependency fixes land.");
}
console.log("No new dependency advisories detected.");

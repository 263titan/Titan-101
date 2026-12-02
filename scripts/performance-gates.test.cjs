const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { BASELINE_METRICS } = require("./parse-benchmarks.js");

const parserPath = path.join(__dirname, "parse-benchmarks.js");
const checkerPath = path.join(__dirname, "check-performance-regression.js");

function withTempDir(run) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "titan-perf-gate-"));
  try { run(dir); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

function writeBenchmark(dir, overrides = {}) {
  const output = Object.fromEntries(
    Object.entries(BASELINE_METRICS).map(([name, baseline]) => [
      name,
      { opsPerSecond: overrides[name] ?? baseline },
    ])
  );
  fs.writeFileSync(path.join(dir, "benchmark-output.json"), JSON.stringify(output));
}

test("parser accepts a complete, finite benchmark set", () => {
  withTempDir((dir) => {
    writeBenchmark(dir);
    const result = spawnSync(process.execPath, [parserPath], { cwd: dir, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    const parsed = JSON.parse(result.stdout);
    assert.equal(parsed.summary.total, Object.keys(BASELINE_METRICS).length);
    assert.equal(parsed.summary.failed, 0);
  });
});

test("parser rejects missing operations and invalid measurements", () => {
  withTempDir((dir) => {
    fs.writeFileSync(path.join(dir, "benchmark-output.json"), JSON.stringify({
      flatten_bezier: { opsPerSecond: 100 },
    }));
    const missing = spawnSync(process.execPath, [parserPath], { cwd: dir, encoding: "utf8" });
    assert.notEqual(missing.status, 0);

    writeBenchmark(dir, { flatten_bezier: 0 });
    const invalid = spawnSync(process.execPath, [parserPath], { cwd: dir, encoding: "utf8" });
    assert.notEqual(invalid.status, 0);
  });
});

test("regression checker fails and writes an explicit failing output", () => {
  withTempDir((dir) => {
    writeBenchmark(dir, { flatten_bezier: BASELINE_METRICS.flatten_bezier * 0.5 });
    const parsed = spawnSync(process.execPath, [parserPath], { cwd: dir, encoding: "utf8" });
    assert.equal(parsed.status, 0, parsed.stderr);
    fs.writeFileSync(path.join(dir, "benchmark-results.json"), parsed.stdout);
    const outputPath = path.join(dir, "github-output.txt");
    const checked = spawnSync(process.execPath, [checkerPath], {
      cwd: dir,
      encoding: "utf8",
      env: { ...process.env, GITHUB_OUTPUT: outputPath },
    });
    assert.equal(checked.status, 1);
    assert.match(fs.readFileSync(outputPath, "utf8"), /has_regression=true/);
  });
});

test("regression checker fails closed on missing results", () => {
  withTempDir((dir) => {
    const checked = spawnSync(process.execPath, [checkerPath], { cwd: dir, encoding: "utf8" });
    assert.equal(checked.status, 1);
  });
});

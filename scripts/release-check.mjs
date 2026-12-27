import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EVIDENCE_PATH = path.join(ROOT, "docs", "GO-V1-EVIDENCE.json");

const range = (prefix, count) => Array.from({ length: count }, (_, index) => `${prefix}-${String(index + 1).padStart(2, "0")}`);
export const V1_IDS = [...range("G0", 16), ...range("G1", 13), ...range("G2", 12), ...range("GB", 5)];
export const POST_IDS = ["G3-06", "G3-07"];
export const NON_GOAL_IDS = [...range("G3", 5), "G3-08", ...range("G4", 4)];

import { createHash } from "node:crypto";
import { verifyOwnerEvidence } from "./verify-owner-evidence.mjs";
import { checkDesktop } from "./desktop-preflight.mjs";

const asPosix = (value) => String(value).replaceAll("\\", "/").replace(/^\.\//, "");

/** Return every concrete, non-wildcard export target and compare it to npm pack output. */
export function inspectPackageExports(packageJson, packFiles) {
  const packed = new Set((packFiles || []).map(asPosix));
  const targets = [];
  const visit = (value) => {
    if (typeof value === "string") {
      if (!value.includes("*")) targets.push(asPosix(value));
      else {
        const [prefix, suffix] = asPosix(value).split("*");
        if (![...packed].some(file => file.startsWith(prefix) && file.endsWith(suffix))) targets.push(asPosix(value));
      }
      return;
    }
    if (value && typeof value === "object") Object.values(value).forEach(visit);
  };
  visit(packageJson?.exports);
  visit(packageJson?.main);
  visit(packageJson?.dsh?.bundle?.patch);
  const unique = [...new Set(targets)];
  const missing = unique.filter((target) => !packed.has(target));
  return { ok: missing.length === 0, targets: unique, missing };
}

const nonEmpty = (value) => typeof value === "string" && value.trim().length > 0;
const sameCandidate = (receipt, candidateId) => nonEmpty(candidateId) && receipt?.candidate === candidateId;

const validTime = (value) => nonEmpty(value) && Number.isFinite(Date.parse(value)) && Date.parse(value) <= Date.now();
function localRef(ref) {
  if (!nonEmpty(ref) || path.isAbsolute(ref)) return false;
  try {
    const target = fs.realpathSync(path.resolve(ROOT, ref));
    return target.startsWith(ROOT + path.sep) && fs.statSync(target).isFile() && fs.statSync(target).size > 0;
  } catch { return false; }
}

function validateReceipt(receipt, kind, candidateId, allowSynthetic, errors) {
  const label = kind === "host" ? "Host compatibility" : "human visual";
  if (!receipt || receipt.status !== "pass") errors.push(`${label} receipt must have status=pass`);
  if (receipt?.explicit !== true) errors.push(`${label} receipt must be explicit`);
  if (!sameCandidate(receipt, candidateId)) errors.push(`${label} receipt must identify the current candidate`);
  if (!nonEmpty(receipt?.receiptRef)) errors.push(`${label} receipt needs a receiptRef`);
  if (!nonEmpty(receipt?.observedAt || receipt?.checkedAt)) errors.push(`${label} receipt needs a timestamp`);
  const synthetic = receipt?.synthetic === true;
  if (!allowSynthetic && receipt?.status === "pass") {
    if (!validTime(receipt.observedAt || receipt.checkedAt) || !localRef(receipt.receiptRef)) errors.push(`${label} invalid receipt file or timestamp`);
    if (kind === "visual" && (!Array.isArray(receipt.screenshots) || !receipt.screenshots.every(localRef))) errors.push("human visual screenshots are missing");
    if (kind === "host" && !["load", "session", "execution", "approval", "image", "singleAgent", "ownerReview"].every(name => localRef(receipt.evidence?.[name]))) errors.push("Host compatibility needs per-action evidence");
  }
  if (synthetic && !allowSynthetic) errors.push(`${label} receipt is synthetic; real evidence is required`);
  if (!synthetic && kind === "host" && receipt?.realHost !== true) errors.push("Host compatibility receipt must declare realHost=true");
  if (!synthetic && kind === "visual" && receipt?.realHuman !== true) errors.push("human visual receipt must declare realHuman=true");
  if (kind === "host" && !nonEmpty(receipt?.hostVersion)) errors.push("Host compatibility receipt needs hostVersion");
  if (kind === "host" && receipt?.current !== true) errors.push("Host compatibility receipt must be current");
  if (kind === "visual") {
    if (!nonEmpty(receipt?.operator)) errors.push("human visual receipt needs operator");
    if (!Array.isArray(receipt?.screenshots) || receipt.screenshots.length === 0) errors.push("human visual receipt needs screenshots");
    if (!Array.isArray(receipt?.interactions) || receipt.interactions.length === 0) errors.push("human visual receipt needs interaction notes");
    if (!Array.isArray(receipt?.views) || receipt.views.length === 0) errors.push("human visual receipt needs checked views");
  }
}

function validateCheck(check, name, errors) {
  if (!check || check.status !== "pass" || check.explicit !== true || check.exitCode !== 0 || !nonEmpty(check.command) || !nonEmpty(check.outputRef)) {
    errors.push(`${name} output is required (explicit pass, exitCode=0, command, outputRef)`);
  }
}

/** Validate evidence without ever upgrading missing or synthetic receipts implicitly. */
function frozenV1Titles() {
  const titles = new Map();
  try {
    const lines = fs.readFileSync(path.join(ROOT,"docs/GO-GREENFIELD-SPEC.md"),"utf8").split("\n");
    for (const line of lines) {
      const hit = /^- [*][*](G[012B]-[0-9]{2}) ([^*]+)[*][*]/.exec(line);
      if (!hit) continue;
      if (titles.has(hit[1])) return new Map();
      titles.set(hit[1], hit[2]);
    }
  } catch { return new Map(); }
  return titles;
}

export function validateEvidence(evidence, options = {}) {
  const errors = [];
  const candidateId = evidence?.candidate?.id;
  if (evidence?.schema !== "go-v1-evidence/1") errors.push("evidence schema must be go-v1-evidence/1");
  if (evidence?.scope !== "v1") errors.push("evidence scope must be v1");
  if (!nonEmpty(candidateId) || ["working-tree", "unsealed"].includes(candidateId)) errors.push("current candidate id is required");
  const matrix = Array.isArray(evidence?.matrix) ? evidence.matrix : [];
  const titles = options.allowSynthetic ? undefined : frozenV1Titles();
  if (titles && (titles.size !== V1_IDS.length || V1_IDS.some(id=>!titles.has(id)))) errors.push("frozen scope title definitions are incomplete");
  if (matrix.length !== V1_IDS.length) errors.push(`v1 evidence matrix must contain ${V1_IDS.length} rows; got ${matrix.length}`);
  const seen = new Set();
  for (const row of matrix) {
    if (!V1_IDS.includes(row?.id)) errors.push(`unknown v1 matrix id: ${row?.id ?? "<missing>"}`);
    if (seen.has(row?.id)) errors.push(`duplicate v1 matrix id: ${row?.id ?? "<missing>"}`);
    if (titles && V1_IDS.includes(row?.id) && row.title !== titles.get(row.id)) errors.push(`scope title mismatch: ${row.id}`);
    seen.add(row?.id);
    if (row?.status === "pass" && !options.allowSynthetic && (!nonEmpty(row.owner) || !validTime(row.recordedAt) || row.hostVersion !== evidence.candidate?.hostVersion || row.candidate !== candidateId || !Array.isArray(row.evidence) || !row.evidence.some(item => item?.explicit === true && item.kind === "acceptance" && localRef(item.ref)))) errors.push(`invalid acceptance record for ${row.id}`);
    if (row?.status !== "pass") errors.push(`v1 matrix ${row?.id ?? "<missing>"} must have status=pass`);
    if (!Array.isArray(row?.evidence) || !row.evidence.some((item) => item?.explicit === true && nonEmpty(item.ref))) errors.push(`v1 matrix ${row?.id ?? "<missing>"} needs explicit evidence`);
  }
  for (const id of V1_IDS) if (!seen.has(id)) errors.push(`v1 matrix is missing ${id}`);
  if (!options.allowSynthetic) verifyOwnerEvidence(evidence, ROOT, errors);
  const post = Array.isArray(evidence?.boundaries?.post) ? evidence.boundaries.post : [];
  const nonGoal = Array.isArray(evidence?.boundaries?.nonGoal) ? evidence.boundaries.nonGoal : [];
  const checkBoundary = (rows, ids, label, expectedStatus) => {
    const idsSeen = new Set();
    if (rows.length !== ids.length) errors.push(`${label} boundary must contain ${ids.length} rows; got ${rows.length}`);
    for (const row of rows) {
      if (!ids.includes(row?.id)) errors.push(`unknown ${label} boundary id: ${row?.id ?? "<missing>"}`);
      idsSeen.add(row?.id);
      if (row?.status !== expectedStatus) errors.push(`${label} ${row?.id ?? "<missing>"} must have status=${expectedStatus}`);
      if (row?.entry !== false) errors.push(`${label} ${row?.id ?? "<missing>"} must declare entry=false`);
    }
    for (const id of ids) if (!idsSeen.has(id)) errors.push(`${label} boundary is missing ${id}`);
  };
  checkBoundary(post, POST_IDS, "post", "post");
  checkBoundary(nonGoal, NON_GOAL_IDS, "non-goal", "non-goal");
  validateReceipt(evidence?.receipts?.hostCompatibility, "host", candidateId, options.allowSynthetic === true, errors);
  validateReceipt(evidence?.receipts?.humanVisual, "visual", candidateId, options.allowSynthetic === true, errors);
  if (!options.allowSynthetic && evidence?.receipts?.hostCompatibility?.hostVersion !== evidence?.candidate?.hostVersion) errors.push("Host compatibility version does not match candidate");
  // A stored check or arbitrary outputRef must never stand in for a failed/new run.
  const checks = options.runtimeChecks ?? evidence?.checks ?? {};
  for (const name of ["typecheck", "test", "build", "pack"]) validateCheck(checks[name], name, errors);
  if (options.packageJson && options.packFiles !== undefined) {
    const exportReport = inspectPackageExports(options.packageJson, options.packFiles || []);
    if (!exportReport.ok) errors.push(`package exports missing from pack: ${exportReport.missing.join(", ")}`);
  }
  return { ok: errors.length === 0, errors };
}

function runCommand(name, command) {
  const result = spawnSync(command, { cwd: ROOT, shell: true, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  const exitCode = typeof result.status === "number" ? result.status : 1;
  const output = (result.stdout || "").trim();
  return { status: exitCode === 0 ? "pass" : "fail", explicit: true, command, exitCode, outputRef: `runtime://${name}`, output, diagnostics: result.stderr || "" };
}

/** Fingerprint the actual published byte set and paths, not a source tree label. */
export function fingerprintPack(packFiles, root = ROOT) {
  if (!Array.isArray(packFiles) || !packFiles.length || new Set(packFiles).size !== packFiles.length) throw new Error("invalid pack manifest");
  const hash = createHash("sha256");
  for (const file of [...packFiles].sort()) {
    if (!nonEmpty(file) || file.includes("\\") || path.isAbsolute(file) || file.split("/").some(s=>!s || s==="." || s==="..")) throw new Error("invalid pack file name");
    const target = path.resolve(root, file);
    if (fs.realpathSync(target) !== fs.realpathSync(root) + path.sep + file.split("/").join(path.sep) || !fs.lstatSync(target).isFile()) throw new Error("untrusted pack file");
    const bytes = fs.readFileSync(target);
    hash.update(JSON.stringify([file, bytes.length])).update(bytes);
  }
  return hash.digest("hex");
}

export function parsePackFiles(output) {
  try {
    const parsed = JSON.parse(output);
    if (!Array.isArray(parsed) || parsed.length !== 1) return [];
    return parsed.flatMap((item) => Array.isArray(item?.files) ? item.files.map((file) => typeof file === "string" ? file : file.path).filter(Boolean) : []);
  } catch {
    return [];
  }
}

export function runGate({ runCommands = true, evidencePath = EVIDENCE_PATH } = {}) {
  const packageJson = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  let evidence;
  try { evidence = JSON.parse(fs.readFileSync(evidencePath, "utf8")); }
  catch { return { ok:false, errors:["unreadable or invalid v1 evidence JSON"], runtimeChecks:{}, packFiles:[] }; }
  const runtimeChecks = {};
  let packFiles;
  if (runCommands) {
    runtimeChecks.typecheck = runCommand("typecheck", "pnpm -s typecheck");
    runtimeChecks.build = runCommand("build", "pnpm -s build");
    runtimeChecks.test = runCommand("test", "pnpm -s test");
    const pack = runCommand("pack", "npm pack --dry-run --json --ignore-scripts");
    runtimeChecks.pack = pack;
    packFiles = parsePackFiles(pack.output);
    if (!packFiles.length) pack.status = "fail";
  }
  const result = validateEvidence(evidence, { packageJson, packFiles, runtimeChecks });
  if (runCommands) {
    const probe = checkDesktop(evidence?.candidate?.hostVersion);
    result.desktopPreflight = probe;
    if (!probe.ok) result.errors.push(`target Desktop preflight failed: ${probe.code}`);
  }
  if (!runCommands) result.errors.push("evidence-only: runtime checks and pack not run; release not verified");
  if (runCommands) {
    if (Number(process.versions.node.split(".")[0]) < 24) result.errors.push("Node >=24 required");
    if (packFiles.length) {
      let digest;
      try { digest = fingerprintPack(packFiles); }
      catch { result.errors.push("invalid or changed pack manifest"); }
      result.fingerprint = digest;
      if (digest && digest !== evidence?.candidate?.id) result.errors.push(`candidate fingerprint mismatch: ${digest}`);
      if (evidence?.candidate?.version !== packageJson.version) result.errors.push("candidate package version mismatch");
    }
  }
  return { ok: !result.errors.length, errors: result.errors, runtimeChecks, packFiles, fingerprint: result.fingerprint, desktopPreflight: result.desktopPreflight };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const runCommands = !process.argv.includes("--evidence-only");
  const result = runGate({ runCommands });
  if (result.fingerprint) console.log(`candidate: ${result.fingerprint}`);
  if (result.desktopPreflight) console.log(`Desktop preflight: ${result.desktopPreflight.ok ? "pass (not live acceptance)" : result.desktopPreflight.code}`);
  for (const [name, check] of Object.entries(result.runtimeChecks)) {
    console.log(`${name}: ${check.status} (exit ${check.exitCode})`);
    if (check.status !== "pass") console.error(check.output.slice(-1800),check.diagnostics.slice(-1800));
  }
  if (result.ok && runCommands) {
    console.log("release-check: PASS");
  } else {
    console.error("release-check: BLOCKED");
    for (const error of result.errors) console.error(`- ${error}`);
    process.exitCode = 1;
  }
}

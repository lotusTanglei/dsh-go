import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { V1_IDS, parsePackFiles, fingerprintPack } from "./release-check.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sha = data => createHash("sha256").update(data).digest("hex");
export function packedId() {
  const files = parsePackFiles(execFileSync("npm",["pack","--dry-run","--json","--ignore-scripts"],{ cwd:root, encoding:"utf8", maxBuffer:16*1024*1024 }));
  if (!files.length) throw new Error("No pack manifest");
  return fingerprintPack(files, root);
}

/** Index only named suites actually executed, not related scenarios or owner claims. */
export function mapResults(matrix, suites, candidate, cwd = root) {
  if (!Array.isArray(matrix) || matrix.length !== V1_IDS.length || V1_IDS.some(id=>matrix.filter(row=>row?.id===id).length!==1)) throw new Error("Missing or duplicate v1 case");
  if (!Array.isArray(suites) || !suites.length || !/^[a-f0-9]{64}$/.test(candidate)) throw new Error("Missing candidate or tests");
  const sources = new Map();
  const cases = new Map();
  for (const suite of suites) {
    if (typeof suite?.name !== "string" || !Array.isArray(suite.assertionResults)) throw new Error("Invalid test run data");
    const source = path.relative(cwd, path.resolve(cwd,suite.name)).split(path.sep).join("/");
    if (!source.startsWith("tests/") || sources.has(source) || !source.endsWith(".test.ts")) throw new Error("Unexpected or duplicated test source");
    const passed = suite.assertionResults.filter(r=>r.status === "passed").length;
    const total = suite.assertionResults.length;
    const status = passed === total && total > 0 && suite.status === "passed" ? "pass" : "incomplete";
    sources.set(source,{source,passed,total,status});
    cases.set(source,suite.assertionResults);
  }
  const rows = matrix.map(item => {
    const related = [...new Set(item.relatedTests || [])];
    const executed = related.map(name=>sources.get(name)).filter(Boolean);
    const uncovered = related.filter(name=>!sources.has(name));
    const status = executed.some(test=>test.status!=="pass") ? "incomplete" : executed.length ? "linked" : "not-linked";
    const ref = item.testAnchor;
    if (ref === undefined) return {id:item.id, title:item.title, status, executed:executed.map(row=>row.source), uncovered};
    // Check the exact reporter title, not just a green sibling in the same test module.
    const matches = ref && related.includes(ref.source) && typeof ref.title === "string" && ref.title.trim()
      && typeof ref.limit === "string" && ref.limit.trim()
      ? cases.get(ref.source)?.filter(test=>test.title===ref.title) : undefined;
    const observed = matches?.length === 1 && matches[0].status === "passed";
    const anchor = {source:ref?.source, title:ref?.title, limit:ref?.limit, status:observed?"observed":"unresolved"};
    return {id:item.id, title:item.title, status:observed ? status : "incomplete", executed:executed.map(row=>row.source), uncovered, anchor};
  });
  return { schema:"go-v1-regression-map/1", candidate, scope:"Supplemental Vitest source results. Observed means only the exact named assertion ran once and passed within the stated limit. Linked is not a scenario pass; sources can be shared. Node test results are reported separately.",
    files:[...sources.values()].sort((a,b)=>a.source.localeCompare(b.source)), rows };
}

if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const evidence=JSON.parse(fs.readFileSync(path.join(root,"docs/GO-V1-EVIDENCE.json")));
  if (!process.argv[2]) throw new Error("Provide current Vitest JSON (no terminal log)");
  const raw=fs.readFileSync(process.argv[2]), report=JSON.parse(raw);
  if (!report.success || report.numFailedTests || report.numPendingTests || report.numTodoTests || report.numTotalTests !== report.numPassedTests) throw new Error("Not a complete passing Vitest run");
  const id=packedId();
  if (id!==evidence.candidate?.id) throw new Error("Built contents do not match the declared candidate");
  const snapshot=mapResults(evidence.matrix,report.testResults,id);
  if (snapshot.rows.some(row=>row.status==="incomplete")) throw new Error("Incomplete suite or missing/ambiguous assertion anchor");
  if (snapshot.files.some(s=>s.status!=="pass") || snapshot.files.reduce((sum,r)=>sum+r.total,0)!==report.numTotalTests) throw new Error("Incomplete assertion summary");
  console.log(JSON.stringify({...snapshot, startedAt: new Date(report.startTime).toISOString(), reportSha256:sha(raw)},null,2));
}

import { createHash } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";
import { mkdirSync, readFileSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { HOST_ACTIONS, EXCLUDED_CASES, verifyOwnerEvidence } from "./verify-owner-evidence.mjs";
import { checkDesktop } from "./desktop-preflight.mjs";
import { mapResults } from "./regression-map.mjs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  NON_GOAL_IDS,
  POST_IDS,
  V1_IDS,
  inspectPackageExports, parsePackFiles, fingerprintPack, runGate,
  validateEvidence,
} from "./release-check.mjs";

const syntheticEvidence = () => ({
  schema: "go-v1-evidence/1",
  scope: "v1",
  candidate: { id: "synthetic-candidate", version: "0.0.0-synthetic" },
  boundaries: {
    post: POST_IDS.map((id) => ({ id, status: "post", entry: false })),
    nonGoal: NON_GOAL_IDS.map((id) => ({ id, status: "non-goal", entry: false })),
  },
  matrix: V1_IDS.map((id) => ({
    id,
    status: "pass",
    evidence: [{ kind: "synthetic", explicit: true, ref: "synthetic://evidence" }],
  })),
  receipts: {
    hostCompatibility: {
      status: "pass",
      explicit: true,
      synthetic: true,
      current: true,
      candidate: "synthetic-candidate",
      hostVersion: "synthetic-host",
      observedAt: "2026-01-01T00:00:00Z",
      receiptRef: "synthetic://host-compatibility",
      source: "synthetic",
    },
    humanVisual: {
      status: "pass",
      explicit: true,
      synthetic: true,
      candidate: "synthetic-candidate",
      operator: "synthetic operator",
      checkedAt: "2026-01-01T00:00:00Z",
      receiptRef: "synthetic://visual",
      screenshots: ["synthetic://screenshot"],
      interactions: ["synthetic click"],
      views: ["synthetic view"],
      source: "synthetic",
    },
  },
  checks: {
    typecheck: { status: "pass", explicit: true, command: "pnpm -s typecheck", exitCode: 0, outputRef: "synthetic://typecheck" },
    test: { status: "pass", explicit: true, command: "pnpm -s test", exitCode: 0, outputRef: "synthetic://test" },
    build: { status: "pass", explicit: true, command: "pnpm -s build", exitCode: 0, outputRef: "synthetic://build" },
    pack: { status: "pass", explicit: true, command: "npm pack --dry-run", exitCode: 0, outputRef: "synthetic://pack" },
  },
});

describe("release-check evidence gate", () => {
  it("fails the checked-in evidence instead of inventing Host or visual receipts", () => {
    const result = validateEvidence({
      schema: "go-v1-evidence/1",
      scope: "v1",
      candidate: { id: null },
      boundaries: { post: [], nonGoal: [] },
      matrix: [],
      receipts: { hostCompatibility: { status: "missing" }, humanVisual: { status: "missing" } },
      checks: {},
    }, {
      packageJson: { exports: {} },
      packFiles: [],
    });

    assert.equal(result.ok, false);
    assert.match(result.errors.join("\n"), /46|matrix/i);
    assert.match(result.errors.join("\n"), /Host compatibility/i);
    assert.match(result.errors.join("\n"), /human visual/i);
  });

  it("accepts only explicit synthetic evidence when tests opt in", () => {
    const result = validateEvidence(syntheticEvidence(), {
      allowSynthetic: true,
      packageJson: { exports: { ".": "./host.cjs" } },
      packFiles: ["host.cjs"],
    });

    assert.equal(result.ok, true);
    assert.deepEqual(result.errors, []);
  });

  it("detects an export whose target is absent from the packed file list", () => {
    const result = inspectPackageExports({
      exports: { ".": "./host.cjs", "./probe": "./probes/not-packed.cjs" },
    }, ["host.cjs"]);

    assert.equal(result.ok, false);
    assert.deepEqual(result.missing, ["probes/not-packed.cjs"]);
  });
});
it("does not invent package errors or admit synthetic evidence in a real run", () => {
  const gate = runGate({runCommands:false});
  assert.equal(gate.ok, false);
  assert.equal(gate.errors.some(error => error.includes("missing from pack")), false);
  assert.equal(validateEvidence(syntheticEvidence()).ok,false);
});
it("parses only npm stdout, checks wildcard and missing package entries", () => {
  assert.deepEqual(parsePackFiles(JSON.stringify([{files:[{path:"entry.js"}]}])), ["entry.js"]);
  assert.deepEqual(parsePackFiles("[]"), []);
  assert.deepEqual(parsePackFiles("[invalid]"), []);
  assert.deepEqual(inspectPackageExports({main:"host.cjs",exports:{"./locale/*":"./locale/*.json"}},["locale/en.json"]).missing,["host.cjs"]);
});
it("rejects ill-typed evidence arrays as a gate error, not a crash", () => {
  const fixture = syntheticEvidence();
  fixture.matrix[0].evidence = { ref: "invalid" };
  assert.ok(validateEvidence(fixture).errors.some(error => error.includes("needs explicit evidence")));
});

function ownerFixture(t) {
  const root = mkdtempSync(join(tmpdir(), "go-gate-case-"));
  t.after(() => rmSync(root,{recursive:true,force:true}));
  const candidate = { id: "a".repeat(64), version:"0.1.0", hostVersion:"test-desktop" }, prefix = `docs/receipts/${candidate.id}`;
  mkdirSync(join(root,prefix),{recursive:true});
  const recordedAt = "2026-01-01T00:00:00Z", operator = "test-only", observed = "fixture: expected request count matched";
  const write = (name, data) => {
    const content = JSON.stringify({schema:"go-v1-observation/1", status:"pass", kind:"acceptance", candidate:candidate.id, synthetic:false, hostVersion:candidate.hostVersion, operator, recordedAt, observed, ...data});
    const ref = `${prefix}/${name}.json`;writeFileSync(join(root,ref),content);
    return {ref, sha256:createHash("sha256").update(content).digest("hex"), recordedAt};
  };
  const observations = V1_IDS.map(id => ({id,owner:operator,status:"pass",recordedAt,evidence:[{kind:"acceptance",explicit:true,...write(id,{id,scenario:`exercise ${id}`,expected:`verify ${id} outcome`,provenance:"temporary validator test"})}]}));
  const specimen={candidate,matrix:observations};
  const errors = () => { const issues=[];verifyOwnerEvidence(specimen,root,issues);return issues };
  return {root,candidate,operator,recordedAt,write,specimen,errors};
}

it("binds each row to one candidate and rejects stale, unrelated or modified observations", t => {
  const {root,candidate,write,specimen,errors}=ownerFixture(t); assert.deepEqual(errors(),[]);
  const [a,b,c,d,e] = specimen.matrix;
  a.evidence=b.evidence;
  c.evidence[0].sha256="0".repeat(64);
  Object.assign(d.evidence[0],write("other",{id:d.id,scenario:"tested",expected:"button visible",candidate:"b".repeat(64),provenance:"other"}));
  writeFileSync(join(root,e.evidence[0].ref),"arbitrary nonempty log");
  const issues=errors(); for(const id of [a.id,b.id,c.id,d.id,e.id]) assert.ok(issues.some(m=>m.includes(id)),id);
  assert.ok(!issues.some(m=>m.includes("GB-05")));
});
it("rejects traversal, aliasing symlinks and future dates", t=>{
  const {root,recordedAt,specimen,errors}=ownerFixture(t);
  const [a,b,c]=specimen.matrix;
  const actual=join(root,a.evidence[0].ref); const alias=a.evidence[0].ref+"-alias.json";
  symlinkSync(actual,join(root,alias)); a.evidence[0].ref=alias;
  b.evidence[0].ref=b.evidence[0].ref.replace("G0-02.json","../file.json"); c.recordedAt="2999-01-01T00:00:00Z";
  assert.equal(errors().length,3);
});
it("requires independently reconciled live actions including continue, stop and old-ID lookup",t=>{
  const {root,candidate,operator,recordedAt,write,specimen,errors}=ownerFixture(t);
  const actions={};const evidence={};
  for(const action of HOST_ACTIONS){
    const linkage = {ticketId:"fixture-ticket",assignmentId:"fixture-assignment",reportRevision:"fixture-v1"};
    const details = {
      image:{sessionId:"fixture-session",confirmationId:"fixture-image",messageId:"fixture-image-message",originalSha256:"a".repeat(64),visualCapability:"supported",imageBlock:true,accepted:true},
      singleAgent:{...linkage,agentCount:1,location:"local",state:"waiting_human"},
      ownerReview:{...linkage,decision:"accept",realHuman:true},
      continue:{sessionId:"fixture-session",operation:"continue",accepted:true,confirmationId:"fixture-confirm"},
      stop:{sessionId:"fixture-session",operation:"stop",stopped:true,confirmationId:"fixture-stop"},
      unknownLookup:{originalReceiptId:"test-continue",sessionId:"fixture-session",confirmationId:"fixture-confirm",priorState:"dispatch_unknown",lookupOnly:true,resent:false,woke:false},
    };
    const data=write(action,{kind:"host-action",action,runId:"fixture",realHost:true,requestId:`fixture-${action==="unknownLookup"?"continue":action}`,receiptId:`test-${action}`,...details[action]});
    actions[action]=data;evidence[action]=data.ref;
  }
  const manifest=write("host",{kind:"host",actions,runId:"fixture",realHost:true,exemptions:false,packageVersion:candidate.version});
  specimen.receipts={hostCompatibility:{status:"pass",hostVersion:candidate.hostVersion,observedAt:recordedAt,operator,receiptRef:manifest.ref,sha256:manifest.sha256,evidence}};
  assert.deepEqual(errors(),[]);
  // All artifacts below have matching file digests. Identity and execution must still agree.
  for (const [action, bad] of [
    ["singleAgent",{agentCount:2}], ["singleAgent",{location:"remote"}], ["singleAgent",{state:"running"}],
    ["ownerReview",{assignmentId:"other"}], ["ownerReview",{reportRevision:"old"}], ["ownerReview",{ticketId:"other"}],
    ["ownerReview",{decision:"return"}], ["ownerReview",{realHuman:false}], ["ownerReview",{recordedAt:"2025-01-01T00:00:00Z"}],
    ["continue",{confirmationId:null}], ["stop",{confirmationId:null}], ["stop",{confirmationId:"fixture-confirm"}],
    ["stop",{requestId:"fixture-image"}], ["image",{confirmationId:"fixture-confirm"}], ["image",{requestId:"fixture-continue"}],
    ["image",{originalSha256:"not-an-original"}], ["image",{visualCapability:"unknown"}], ["image",{imageBlock:false}],
    ["image",{accepted:false}], ["image",{sessionId:""}], ["image",{messageId:""}],
    ["ownerReview",{requestId:"fixture-singleAgent"}], ["singleAgent",{requestId:"fixture-stop"}],
    ["ownerReview",{recordedAt:"2025-02-29T00:00:00Z"}],
    ["stop",{stopped:false}], ["stop",{sessionId:"other"}], ["stop",{requestId:"fixture-continue"}],
    ["unknownLookup",{resent:true}], ["unknownLookup",{woke:true}], ["unknownLookup",{sessionId:"other"}],
    ["unknownLookup",{confirmationId:"other"}], ["unknownLookup",{requestId:"new"}], ["unknownLookup",{originalReceiptId:"test-load"}],
  ]) {
    const previous = actions[action], original = JSON.parse(readFileSync(join(root,previous.ref),"utf8"));
    const proof = write("changed",{...original,...bad});
    const changed = write("changed-host",{kind:"host",actions:{...actions,[action]:proof},runId:"fixture",realHost:true,exemptions:false,packageVersion:candidate.version});
    const valid = specimen.receipts.hostCompatibility;
    specimen.receipts.hostCompatibility={...valid,receiptRef:changed.ref,sha256:changed.sha256,evidence:{...evidence,[action]:proof.ref}};
    assert.ok(errors().some(message=>message.includes(action)),`${action} ${JSON.stringify(bad)}`);
    specimen.receipts.hostCompatibility=valid;
  }
  assert.deepEqual(errors(),[]);
  evidence.stop=evidence.continue; delete evidence.unknownLookup;
  assert.ok(errors().some(e=>e.includes("stop")));assert.ok(errors().some(e=>e.includes("unknownLookup")));
  writeFileSync(join(root,manifest.ref),"{}") ; assert.ok(errors().some(e=>e.includes("manifest")));
});
it("integrity-checks the declared PNGs and rejects reused images and forged attachment hashes",t=>{
  const {root,candidate,operator,recordedAt,write,specimen,errors}=ownerFixture(t);
  const views=["desktop","narrow","keyboard"],interactions=["fixture: keyboard opens and closes detail"];
  // Tiny programmatic images are only validator fixtures. No acceptance evidence is written to the repository.
  const chunk=(kind,content)=>{
    const data=Buffer.concat([Buffer.from(kind),content]),buf=Buffer.alloc(data.length+8);
    buf.writeUInt32BE(content.length);data.copy(buf,4);buf.writeUInt32BE(crc32(data),data.length+4);return buf;
  };
  const images={};const screenshots=[];
  for(const [index,view] of views.slice(0,2).entries()){
    const ref=`docs/receipts/${candidate.id}/${view}.png`;
    const png=Buffer.concat([Buffer.from("89504e470d0a1a0a","hex"),chunk("IHDR",Buffer.from("00000001000000010802000000","hex")),chunk("IDAT",deflateSync(Buffer.from([0,0,index,0]))),chunk("IEND",Buffer.alloc(0))]);
    writeFileSync(join(root,ref),png);screenshots.push(ref);images[ref]={view,sha256:createHash("sha256").update(png).digest("hex")};
  }
  const noEntry = Object.fromEntries(EXCLUDED_CASES.map(id=>[id,{entry:false,checked:`fixture ${id} menu`,observed:`fixture ${id} absent`} ]));
  const manifest=write("human",{kind:"visual",realHuman:true,realClicks:true,views,interactions,images,noEntry});
  const visual={status:"pass",operator,hostVersion:candidate.hostVersion,checkedAt:recordedAt,receiptRef:manifest.ref,sha256:manifest.sha256,screenshots,views,interactions};
  specimen.receipts={humanVisual:visual};assert.deepEqual(errors(),[]);
  assert.deepEqual([...EXCLUDED_CASES].sort(),[...POST_IDS,...NON_GOAL_IDS].sort());
  const drift=write("visible-route",{kind:"visual",realHuman:true,realClicks:true,views,interactions,images,noEntry:{...noEntry,"G3-06":{...noEntry["G3-06"],entry:true}}});
  specimen.receipts.humanVisual={...visual,receiptRef:drift.ref,sha256:drift.sha256};
  assert.ok(errors().some(err=>err.includes("G3-06")));specimen.receipts.humanVisual=visual;
  // A matching manifest digest and chunk CRC cannot substitute for actual viewable scanlines.
  const ref = screenshots[0], original = readFileSync(join(root,ref));
  const makeCapture = (...parts) => Buffer.concat([original.subarray(0,33),...parts,chunk("IEND",Buffer.alloc(0))]);
  const validScan = deflateSync(Buffer.from([0,0,0,0]));
  for (const bad of [makeCapture(chunk("IDAT",Buffer.from("undecodable"))),
    makeCapture(chunk("IDAT",deflateSync(Buffer.from([5,0,0,0])))),
    makeCapture(chunk("IDAT",deflateSync(Buffer.from([0,0,0])))),
    makeCapture(chunk("IDAT",deflateSync(Buffer.alloc(40000)))),
    makeCapture(chunk("IDAT",Buffer.concat([validScan,validScan]))),
    makeCapture(chunk("acTL",Buffer.alloc(8)),chunk("IDAT",validScan)),
    makeCapture(chunk("ZZZZ",Buffer.alloc(0)),chunk("IDAT",validScan))]) {
    writeFileSync(join(root,ref),bad);
    const altered=write("broken-capture",{kind:"visual",realHuman:true,realClicks:true,views,interactions,noEntry,images:{...images,[ref]:{view:images[ref].view,sha256:createHash("sha256").update(bad).digest("hex")}}});
    specimen.receipts.humanVisual={...visual,receiptRef:altered.ref,sha256:altered.sha256};
    assert.ok(errors().some(msg=>msg.includes("PNG")),"invalid image must fail even with a matching digest");
  }
  writeFileSync(join(root,ref),original); specimen.receipts.humanVisual=visual; assert.deepEqual(errors(),[]);
  screenshots.push(screenshots[0]);assert.ok(errors().some(msg=>msg.includes("PNG")));screenshots.pop();
  writeFileSync(join(root,screenshots[1]),"modified");assert.ok(errors().some(msg=>msg.includes("PNG")));
});
it("rejects an arbitrary non-empty screenshot and a manifest without narrow-screen coverage",t=>{
  const {candidate,operator,recordedAt,write,specimen,errors}=ownerFixture(t);
  const views=["desktop","narrow","keyboard"],interactions=["fixture click and return"];
  const manifest=write("human",{kind:"visual",realHuman:true,realClicks:true,views,interactions,images:{}});
  specimen.receipts={humanVisual:{status:"pass",operator,hostVersion:candidate.hostVersion,checkedAt:recordedAt,receiptRef:manifest.ref,sha256:manifest.sha256,screenshots:[manifest.ref],views,interactions}};
  assert.ok(errors().some(e=>e.includes("PNG")));assert.ok(errors().some(e=>e.includes("narrow")));
});
it("fingerprints all pack bytes and paths consistently, rejecting duplicates, links and traversal",t=>{
  const {root}=ownerFixture(t);
  writeFileSync(join(root,"a.txt"),"one");writeFileSync(join(root,"b.txt"),"two");
  const before=fingerprintPack(["b.txt","a.txt"],root);
  assert.equal(fingerprintPack(["a.txt","b.txt"],root),before);
  writeFileSync(join(root,"a.txt"),"two");assert.notEqual(fingerprintPack(["a.txt","b.txt"],root),before);
  symlinkSync(join(root,"b.txt"),join(root,"alias.txt"));
  for(const paths of [["../a.txt"],["a.txt","a.txt"],["alias.txt"],[]]) assert.throws(()=>fingerprintPack(paths,root));
});

it("requires real item titles from the frozen document and rejects relabeled evidence",()=>{
  const data=JSON.parse(readFileSync(new URL("../docs/GO-V1-EVIDENCE.json",import.meta.url),"utf8"));
  const [a,b]=data.matrix;
  assert.equal(validateEvidence(data).errors.filter(e=>e.includes("scope title")).length,0);
  a.title=b.title;assert.ok(validateEvidence(data).errors.includes(`scope title mismatch: ${a.id}`));
});

it("indexes 46 rows without promoting a partial suite or treating a missing source as pass", () => {
  const rows = V1_IDS.map(id=>({id,title:id,relatedTests:["tests/example.test.ts"]}));
  rows[0].relatedTests=["not-executed.test.ts"];
  const suite = {name:"tests/example.test.ts",status:"passed",assertionResults:[{status:"passed"}]};
  const run = mapResults(rows,[suite],"c".repeat(64));
  assert.equal(run.rows.length,46);assert.equal(run.rows[0].status,"not-linked");assert.equal(run.rows[1].status,"linked");
  assert.equal(run.files[0].total,1);assert.equal(run.rows.some(r=>r.status==="pass"),false);
  assert.equal(mapResults(rows,[{...suite,assertionResults:[{status:"skipped"}]}],run.candidate).rows[1].status,"incomplete");
  assert.throws(()=>mapResults([...rows.slice(1),rows[1]],[suite],run.candidate), /duplicate/);
  assert.throws(()=>mapResults(rows,[{...suite,name:"../out.test.ts"}],run.candidate),/Unexpected/);
  assert.throws(()=>mapResults(rows,[suite,suite],run.candidate),/duplicated/);
});
it("does not let a green sibling stand in for a missing or ambiguous named assertion", () => {
  const source = "tests/sample.test.ts", title = "checks the original request only";
  const rows = V1_IDS.map(id => ({ id, title: id, relatedTests: [source] }));
  rows[0].testAnchor = {source,title,limit:"reconciliation only"};
  const run = names => mapResults(rows, [{name:source,status:"passed",assertionResults:names.map(title=>({status:"passed",title}))}], "c".repeat(64));
  assert.equal(run([title]).rows[0].anchor?.status,"observed");
  assert.equal(run([title]).rows[1].anchor,undefined);
  for(const names of [["another passing test"],[title,title]]) {
    const row = run(names).rows[0];
    assert.equal(row.status,"incomplete"); assert.equal(row.anchor?.status,"unresolved");
  }
  rows[0].relatedTests=[]; assert.equal(run([title]).rows[0].status,"incomplete");
  rows[0].testAnchor={source,title:"",limit:""}; assert.equal(run([title]).rows[0].status,"incomplete");
});
it("independently rejects an old host version or explicit engine exemptions in a complete action manifest", t=>{
  const {candidate,operator,recordedAt,write,specimen,errors}=ownerFixture(t);
  const actions={},evidence={};
  for(const action of HOST_ACTIONS){
    const actionProof=write(action,{kind:"host-action",action,runId:"bound",realHost:true,requestId:`test-${action}`,receiptId:`test-${action}`});
    actions[action]=actionProof;evidence[action]=actionProof.ref;
  }
  for(const changed of [{hostVersion:"stale"},{exemptions:true},{packageVersion:"previous"}]) {
    const manifest=write("compat",{kind:"host",actions,runId:"bound",realHost:true,exemptions:false,packageVersion:candidate.version,...changed});
    specimen.receipts={hostCompatibility:{status:"pass",hostVersion:candidate.hostVersion,observedAt:recordedAt,operator,receiptRef:manifest.ref,sha256:manifest.sha256,evidence}};
    assert.ok(errors().some(error=>error.includes("manifest")));
  }
});
it("fails closed on a missing installed runtime, malformed matrix, and missing evidence path",()=>{
  assert.deepEqual(checkDesktop("test",{}),{ok:false,code:"desktop_runtime_unavailable"});
  const fixture=syntheticEvidence();fixture.matrix=[null,null];assert.equal(validateEvidence(fixture).ok,false);
  const check=runGate({runCommands:false,evidencePath:"definitely-no-evidence-file.json"});assert.equal(check.ok,false);
});

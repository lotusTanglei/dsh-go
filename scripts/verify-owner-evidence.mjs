import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { crc32, inflateSync } from "node:zlib";

export const HOST_ACTIONS = ["load", "session", "execution", "approval", "image", "singleAgent", "ownerReview", "continue", "stop", "unknownLookup"];
export const EXCLUDED_CASES = ["G3-01","G3-02","G3-03","G3-04","G3-05","G3-06","G3-07","G3-08","G4-01","G4-02","G4-03","G4-04"];
const present = value => typeof value === "string" && value.trim().length > 0;
const result = value => present(value) && !/^(?:pass|ok|true|todo|tbd|untested|n\/a|not tested)$/i.test(value.trim());
const isRecord = value => value !== null && typeof value === "object" && !Array.isArray(value);
function timestamp(value) {
  if (!present(value)) return false;
  const parts = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  const instant = Date.parse(value);
  // Date.parse normalizes impossible calendar dates (e.g. Feb 29 in a non-leap year).
  return !!parts && Number.isFinite(instant) && instant <= Date.now() && value.slice(11,13) !== "24" &&
    new Date(`${parts[1]}T00:00:00Z`).toISOString().slice(0,10) === parts[1];
}
const digest = bytes => createHash("sha256").update(bytes).digest("hex");

// A declared file must be a private, repo-local, non-symlink artifact under the candidate directory.
// Bound decode work before inflating. Inspect layout, not screenshot content or user actions.
function pngStructure(bytes) {
  if (!bytes || bytes.length < 57 || bytes.readBigUInt64BE(0) !== 0x89504e470d0a1a0an) return false;
  const chunks = [];
  let stride, height, ended = false, palette = false, count = 0;
  for (let i = 8; i+12 <= bytes.length;) {
    const size = bytes.readUInt32BE(i), end = i+8+size;
    if (++count > 4096 || end+4 > bytes.length || bytes.readUInt32BE(end) !== crc32(bytes.subarray(i+4,end))) return false;
    const tag = bytes.toString("latin1",i+4,i+8);
    if (!/^[A-Za-z]{2}[A-Z][A-Za-z]$/.test(tag)) return false;
    if (i === 8) {
      if (tag !== "IHDR" || size !== 13) return false;
      const width = bytes.readUInt32BE(16), channels = ({0:1,2:3,4:2,6:4})[bytes[25]];
      height = bytes.readUInt32BE(20);
      if (!width || !height || width > 16384 || height > 16384 || width*height > 16_777_216 || !channels ||
          bytes[24] !== 8 || bytes[26] || bytes[27] || bytes[28]) return false;
      stride = 1 + channels*width;
    } else if (tag === "IDAT") {
      if (ended) return false;
      chunks.push(bytes.subarray(i+8,end));
    } else if (tag === "IEND") {
      if (size || end+4 !== bytes.length || !chunks.length) return false;
      const expected = stride*height, compressed = Buffer.concat(chunks);
      try {
        const {buffer, engine} = inflateSync(compressed,{info:true,maxOutputLength:expected});
        if (buffer.length !== expected || engine.bytesWritten !== compressed.length) return false;
        for (let row = 0; row < height; row++) if (buffer[row*stride] > 4) return false;
        return true;
      } catch { return false; }
    } else {
      if (chunks.length) ended = true;
      if (tag === "PLTE") {
        if (palette || ended || ![2,6].includes(bytes[25]) || !size || size > 768 || size % 3) return false;
        palette = true;
      } else if (/^[A-Z]/.test(tag) || ["acTL","fcTL","fdAT"].includes(tag)) return false;
    }
    i = end+4;
  }
  return false;
}

function evidenceBytes(root, candidate, ref, extension) {
  if (!present(ref) || !/^[a-f0-9]{64}$/.test(candidate) || !ref.startsWith(`docs/receipts/${candidate}/`) || !extension.test(ref) || ref.includes("\\")) return;
  try {
    let file = root;
    for (const part of ref.split("/")) {
      if (!part || part === "." || part === "..") return;
      file = path.join(file, part);
      if (fs.lstatSync(file).isSymbolicLink()) return;
    }
    const meta = fs.lstatSync(file);
    const max = ref.endsWith(".json") ? 128 * 1024 : 12 * 1024 * 1024;
    if (!meta.isFile() || meta.nlink !== 1 || meta.size <= 0 || meta.size > max) return;
    const bytes = fs.readFileSync(file);
    if (bytes.length === meta.size) return bytes;
  } catch { return; }
}

/** Structural and content integrity only; these checks cannot witness a human click. */
// Compare the original identities, never titles or human-facing descriptions.
function verifyRun(actions, errors) {
  // A lookup inherits the original IDs. It is not a new confirmed control action.
  const requests = new Map(), confirmations = new Map();
  for (const key of ["singleAgent", "ownerReview", "continue", "stop", "image"]) {
    const row = actions[key];
    if (!row) continue;
    if (requests.has(row.requestId)) errors.push(`Host ${key} and ${requests.get(row.requestId)} reused a request ID for different actions`);
    requests.set(row.requestId, key);
    if (["continue","stop","image"].includes(key)) {
      if (!present(row.confirmationId)) errors.push(`Host ${key} requires its own confirmation`);
      else if (confirmations.has(row.confirmationId)) errors.push(`Host ${key} and ${confirmations.get(row.confirmationId)} reused a confirmation`);
      confirmations.set(row.confirmationId, key);
    }
  }
  const image = actions.image;
  if (!image || !present(image.sessionId) || !present(image.messageId) || !/^[a-f0-9]{64}$/.test(image.originalSha256) ||
      image.visualCapability !== "supported" || image.imageBlock !== true || image.accepted !== true) {
    errors.push("Host image must bind the original SHA-256, exact target and confirmed image message to a supported visual route");
  }
  const start = actions.singleAgent, review = actions.ownerReview;
  if (!start || !review || start.agentCount !== 1 || start.location !== "local" || start.state !== "waiting_human" ||
      !["ticketId", "assignmentId", "reportRevision"].every(k => present(start[k]) && start[k] === review[k]) ||
      review.requestId === start.requestId || review.decision !== "accept" || review.realHuman !== true ||
      Date.parse(review.recordedAt) < Date.parse(start.recordedAt)) {
    errors.push("Host singleAgent and ownerReview require the same local assignment, submitted report and later human acceptance");
  }
  const sent = actions.continue, stopped = actions.stop;
  if (!sent || !stopped || sent.operation !== "continue" || sent.accepted !== true || !present(sent.sessionId) ||
      stopped.sessionId !== sent.sessionId || stopped.operation !== "stop" || stopped.stopped !== true ||
      sent.requestId === stopped.requestId || Date.parse(stopped.recordedAt) < Date.parse(sent.recordedAt)) {
    errors.push("Host continue and stop need separate confirmed actions on the same session");
  }
  const query = actions.unknownLookup;
  const original = [sent, stopped, actions.image].find(row => row && row.receiptId === query?.originalReceiptId);
  if (!query || !original || !present(original.sessionId) || !present(original.confirmationId) ||
      original.requestId !== query.requestId || original.confirmationId !== query.confirmationId || original.sessionId !== query.sessionId ||
      query.priorState !== "dispatch_unknown" || query.lookupOnly !== true || query.resent !== false || query.woke !== false ||
      Date.parse(query.recordedAt) < Date.parse(original.recordedAt)) {
    errors.push("Host unknownLookup must observe the original request, confirmation and target without resend or wake");
  }
}

export function verifyOwnerEvidence(evidence, root, errors) {
  const candidate = evidence?.candidate, id = candidate?.id, hostVersion = candidate?.hostVersion;
  if (!/^[a-f0-9]{64}$/.test(id) || !present(hostVersion) || !present(candidate?.version)) { errors.push("candidate must name a SHA-256 digest, package and Host version"); return; }
  const refs = new Set(), captures = new Set();
  const actionReceipts = new Set();
  const actions = Object.create(null);
  function readRecord(ref, expected, time, actor) {
    if (!timestamp(time) || !present(actor) || refs.has(ref)) return;
    const bytes = evidenceBytes(root, id, ref, /[.]json$/);
    if (!bytes) return;
    let row; try { row = JSON.parse(bytes.toString("utf8")); } catch { return; }
    if (!isRecord(row) || row.schema !== "go-v1-observation/1" || row.kind !== expected || row.candidate !== id || row.hostVersion !== hostVersion || row.status !== "pass" || row.synthetic !== false || row.recordedAt !== time || row.operator !== actor || !result(row.observed)) return;
    refs.add(ref); return { row, sha256: digest(bytes) };
  }
  const host = evidence?.receipts?.hostCompatibility, human = evidence?.receipts?.humanVisual;
  if (host?.status === "pass") {
    const rootRecord = readRecord(host.receiptRef, "host", host.observedAt, host.operator);
    if (!rootRecord || rootRecord.row.packageVersion !== candidate.version || rootRecord.row.exemptions !== false || rootRecord.sha256 !== host.sha256 || rootRecord.row.realHost !== true || rootRecord.row.hostVersion !== host.hostVersion || !present(rootRecord.row.runId)) errors.push("Host compatibility manifest invalid or changed");
    for (const action of HOST_ACTIONS) {
      const ref = host.evidence?.[action], entry = rootRecord?.row.actions?.[action];
      const data = readRecord(ref, "host-action", entry?.recordedAt, host.operator);
      if (!data || !rootRecord || !entry || entry.ref !== ref || entry.sha256 !== data.sha256 || data.row.action !== action || data.row.runId !== rootRecord.row.runId || data.row.realHost !== true || !present(data.row.requestId) || !present(data.row.receiptId) || actionReceipts.has(data.row.receiptId) || Date.parse(entry.recordedAt) > Date.parse(host.observedAt)) errors.push(`Host compatibility invalid or missing ${action} proof`);
      else { actionReceipts.add(data.row.receiptId); actions[action] = data.row; }
    }
    verifyRun(actions, errors);
  }
  if (human?.status === "pass") {
    const visual = readRecord(human.receiptRef, "visual", human.checkedAt, human.operator);
    // A disabled scope entry in the ledger is a declaration, not proof of a UI inspection.
    const boundaries = visual?.row.noEntry;
    for (const id of EXCLUDED_CASES) {
      const proof = boundaries?.[id];
      if (!isRecord(proof) || proof.entry !== false || !result(proof.checked) || !result(proof.observed)) errors.push(`missing visual exclusion check for ${id}`);
    }
    const views = Array.isArray(human.views) ? human.views : [], notes = Array.isArray(human.interactions) ? human.interactions : [];
    if (!visual || visual.row.realClicks !== true || visual.sha256 !== human.sha256 || visual.row.realHuman !== true || human.hostVersion !== hostVersion || !views.every(present) || !notes.every(result) || !["desktop","narrow","keyboard"].every(s => views.includes(s)) || JSON.stringify(visual.row.views) !== JSON.stringify(views) || JSON.stringify(visual.row.interactions) !== JSON.stringify(notes)) errors.push("human visual invalid manifest, views or interaction notes");
    const files = Array.isArray(human.screenshots) ? human.screenshots : [];
    if (files.length < 2 || files.length > 60 || !["desktop","narrow"].every(v => files.some(f=>visual?.row.images?.[f]?.view === v))) errors.push("human visual requires desktop and narrow images");
    for (const ref of files.slice(0, 60)) {
      const bytes = evidenceBytes(root, id, ref, /[.]png$/), meta = visual?.row.images?.[ref];
      const sum = bytes && digest(bytes);
      if (!pngStructure(bytes) || captures.has(sum) || !meta || meta.sha256 !== sum || !views.includes(meta.view)) errors.push("human visual invalid, reused or modified PNG");
      captures.add(sum);
    }
  }
  for (const item of Array.isArray(evidence?.matrix) ? evidence.matrix : []) {
    if (item?.status !== "pass") continue;
    const refsForItem = Array.isArray(item.evidence) ? item.evidence.filter(s => s?.kind === "acceptance" && s.explicit === true) : [];
    if (refsForItem.length === 0 || item.blockedReason) errors.push(`invalid acceptance disposition for ${item.id}`);
    for (const entry of refsForItem) {
      const record = readRecord(entry.ref, "acceptance", item.recordedAt, item.owner);
      if (!record || record.row.id !== item.id || record.sha256 !== entry.sha256 || !result(record.row.expected) || !result(record.row.scenario) || !present(record.row.provenance)) errors.push(`invalid or unrelated acceptance proof for ${item.id}`);
    }
  }
}

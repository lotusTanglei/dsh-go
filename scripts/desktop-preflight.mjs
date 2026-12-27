import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Use the target distribution’s resolver, not a guessed semver range or a local exemption.
// This child loads declarations only; it does not apply the bundle or create an Agent.
const CHILD = [
  'const req = require("node:module").createRequire(process.env.DSH_INSTALL_DIR + "/package.json");',
  'const host = req("./package.json"), pkg = require("./package.json");',
  'const evaluate = req("@deepseek-ai/dsh-app-boot").evaluatePluginCompatibility;',
  'const compatible = evaluate(pkg, {}, host.version) === undefined;',
  'const entry = compatible ? require("./host.cjs") : {};',
  'console.log(JSON.stringify({ host: host.version, engine: pkg.engines.dsh, node: process.version, compatible, exports: Object.keys(entry).slice(0,8), inject: entry.inject, apply: typeof entry.apply }));',
  'if (!compatible || !Array.isArray(entry.inject) || typeof entry.apply !== "function") process.exitCode = 1;',
].join("\n");

export function checkDesktop(targetVersion, env = process.env) {
  const executable = env.DSH_NODE_EXECUTABLE, install = env.DSH_INSTALL_DIR;
  if (!executable || !install || !path.isAbsolute(executable) || !path.isAbsolute(install)) return { ok: false, code: "desktop_runtime_unavailable" };
  const run = spawnSync(executable, ["-e", CHILD], {
    cwd: ROOT, timeout: 20000, encoding: "utf8", maxBuffer: 96 * 1024,
    env: { ELECTRON_RUN_AS_NODE:"1", DSH_INSTALL_DIR:install, PATH:env.PATH, LANG:env.LANG, SYSTEMROOT:env.SYSTEMROOT },
  });
  if (run.status !== 0 || run.error) return { ok:false, code:"desktop_entry_or_compatibility_failed" };
  try {
    const data = JSON.parse(run.stdout);
    if (typeof targetVersion !== "string" || !targetVersion.trim() || targetVersion !== data.host) return { ok:false, code:"desktop_version_mismatch", actual: data.host };
    if (!data.compatible || data.apply !== "function" || !Array.isArray(data.inject) || !["sessions", "sessionQuery", "agents"].every(name => data.inject.includes(name))) return { ok:false, code:"desktop_contract_unavailable" };
    return { ok: true, data, realHostReceipt: false };
  } catch { return { ok:false, code: "desktop_preflight_invalid" }; }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT,"docs/GO-V1-EVIDENCE.json"),"utf8"));
  const result = checkDesktop(manifest.candidate?.hostVersion);
  console.log(JSON.stringify(result));
  if (!result.ok) process.exitCode = 1;
}

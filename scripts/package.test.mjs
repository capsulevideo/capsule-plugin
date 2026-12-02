import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { packagePlugin, PRODUCTION_MCP_URL, versionFiles } from "./package.mjs";

const paths = [];
afterEach(async () => { await Promise.all(paths.splice(0).map((path) => rm(path, { recursive: true, force: true }))); });
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "agent-plugin-package-"));
  paths.push(root);
  const sourceDir = join(root, "repo");
  for (const path of [".claude-plugin", "assets", "skills", "openai", "server.json"]) {
    await cp(fileURLToPath(new URL(`../${path}`, import.meta.url)), join(sourceDir, path), { recursive: true });
  }
  return { sourceDir, outputDir: join(root, "dist") };
}
const entries = (zip) => execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" }).trim().split("\n").sort();
const json = (zip, path) => JSON.parse(execFileSync("unzip", ["-p", zip, path], { encoding: "utf8" }));
const contents = (zip, path) => execFileSync("unzip", ["-p", zip, path], { encoding: "utf8" });
const metadataPath = "skills/create-video/agents/openai.yaml";
const repo = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const version = JSON.parse(await readFile(repo(".claude-plugin/plugin.json"), "utf8")).version;
const expected = ["plugin.json", ".codex-plugin/plugin.json", "assets/icon.png", "skills/create-video/SKILL.md", "skills/create-video/agents/openai.yaml", "skills/upload-files/SKILL.md", "skills/video-library/SKILL.md"];

test("production archive has only the explicit portable/compatibility files, new endpoint and OAuth namespace", async () => {
  const f = await fixture();
  await writeFile(join(f.sourceDir, ".env"), "DO_NOT_PACKAGE=fixture\n");
  const archive = await packagePlugin(f);
  assert.deepEqual(entries(archive), [...expected, "mcp.json", ".mcp.json"].sort());
  assert.ok(archive.endsWith(`capsule-video-${version}-openai.zip`));
  assert.equal(json(archive, "plugin.json").version, version);
  assert.equal(json(archive, ".codex-plugin/plugin.json").version, version);
  assert.ok(contents(archive, metadataPath).includes(`url: ${PRODUCTION_MCP_URL}`));
  assert.equal(contents(archive, metadataPath).includes("mcp.capsule.video/agent"), false);
  for (const path of ["mcp.json", ".mcp.json"]) {
    const config = json(archive, path);
    assert.deepEqual(Object.keys(config.mcpServers), ["capsule"]);
    assert.equal(config.mcpServers.capsule.url, PRODUCTION_MCP_URL);
    assert.deepEqual(config.mcpServers.capsule.extensions["com.openai"].auth.client, { mode: "dcr" });
    assert.equal(JSON.stringify(config).includes("https://mcp.capsule.video/agent"), false);
  }
});

test("tunnel override and side-by-side identity affect staged output only", async () => {
  const f = await fixture();
  const originals = new Map(await Promise.all(["plugin.json", ".codex-plugin/plugin.json", "mcp.json", ".mcp.json", metadataPath].map((p) => join("openai", p)).map(async (p) => [p, await readFile(join(f.sourceDir, p), "utf8")])));
  const archive = await packagePlugin({ ...f, mcpUrl: "https://agent-api.example.com/mcp", testName: "capsule-video-local" });
  assert.ok(archive.endsWith(`capsule-video-local-${version}-openai-test.zip`));
  assert.ok(contents(archive, metadataPath).includes("url: https://agent-api.example.com/mcp"));
  for (const path of ["mcp.json", ".mcp.json"]) assert.equal(json(archive, path).mcpServers.capsule.url, "https://agent-api.example.com/mcp");
  const manifest = json(archive, "plugin.json"), overlay = json(archive, ".codex-plugin/plugin.json");
  assert.equal(manifest.name, "capsule-video-local");
  assert.equal(overlay.name, manifest.name);
  assert.equal(manifest.extensions["com.openai"].interface.displayName, "Capsule Video (Test)");
  assert.deepEqual(overlay.interface, manifest.extensions["com.openai"].interface);
  for (const [path, original] of originals) assert.equal(await readFile(join(f.sourceDir, path), "utf8"), original);
});

test("web archive binds only the supplied registered App and excludes both raw MCP declarations", async () => {
  const f = await fixture();
  const archive = await packagePlugin({ ...f, appId: "asdk_app_fixture-123", testName: "capsule-video-web-test" });
  assert.deepEqual(entries(archive), [...expected, ".app.json"].sort());
  assert.deepEqual(json(archive, ".app.json"), { apps: { capsule: { id: "asdk_app_fixture-123" } } });
  assert.equal(json(archive, "plugin.json").extensions["com.openai"].apps, "./.app.json");
  assert.equal(json(archive, "plugin.json").extensions["com.openai"].review.test_cases, undefined);
  assert.equal(json(archive, ".codex-plugin/plugin.json").mcpServers, undefined);
  assert.equal(json(archive, ".codex-plugin/plugin.json").apps, "./.app.json");
  assert.ok(contents(archive, metadataPath).includes("allow_implicit_invocation: true"));
  assert.equal(/dependencies:|url:|transport:|https?:\/\//.test(contents(archive, metadataPath)), false);
});

test("invalid endpoints, App IDs, identities and ambiguous targets fail before packaging", async () => {
  for (const mcpUrl of ["http://agent.example/mcp", "https://agent.example/agent", "https://agent.example/mcp/", "https://agent.example/mcp?x=1", "https://agent.example/mcp#x", "https://user:pass@agent.example/mcp", "https://127.0.0.1/mcp", "https://localhost/mcp", "https://Agent.example/mcp"]) {
    await assert.rejects(packagePlugin({ mcpUrl }), /public HTTPS/);
  }
  for (const appId of ["asdk_app_", "asdk_app__bad", "plugin_123", "https://example.com", "asdk_app_a/b"]) await assert.rejects(packagePlugin({ appId }), /App ID/);
  for (const testName of ["../outside", "UPPER", "a--b", "a".repeat(65)]) await assert.rejects(packagePlugin({ testName }), /test plugin name/);
  await assert.rejects(packagePlugin({ appId: "asdk_app_fixture", mcpUrl: "https://agent.example/mcp" }), /cannot also override/);
  await assert.rejects(packagePlugin({ testName: "capsule-video" }), /must differ/);
});

test("rejects mismatched manifests, wrong source endpoint and symlink distribution inputs", async () => {
  const f = await fixture();
  const overlayPath = join(f.sourceDir, "openai/.codex-plugin/plugin.json");
  const original = await readFile(overlayPath, "utf8");
  await writeFile(overlayPath, JSON.stringify({ ...JSON.parse(original), version: "9.0.0" }));
  await assert.rejects(packagePlugin(f), /same major\.minor\.patch version/);
  await writeFile(overlayPath, original);
  const mcpPath = join(f.sourceDir, "openai/mcp.json"), mcp = await readFile(mcpPath, "utf8");
  await writeFile(mcpPath, mcp.replace(PRODUCTION_MCP_URL, "https://mcp.capsule.video/agent"));
  await assert.rejects(packagePlugin(f), /production Capsule Agent OAuth connection/);
  await writeFile(mcpPath, mcp);
  const icon = join(f.sourceDir, "assets/icon.png");
  await rm(icon);
  await symlink(mcpPath, icon);
  await assert.rejects(packagePlugin(f), /regular file/);
  const other = await fixture();
  await rm(join(other.sourceDir, "openai/.codex-plugin"), { recursive: true });
  await symlink(join(f.sourceDir, "openai/.codex-plugin"), join(other.sourceDir, "openai/.codex-plugin"));
  await assert.rejects(packagePlugin(other), /must not be a symlink/);
});

test("the Claude plugin at the repository root connects over plain http and shares one version with every manifest", async () => {
  const read = async (path) => JSON.parse(await readFile(repo(path), "utf8"));
  const [plugin, server] = [await read(".claude-plugin/plugin.json"), await read("server.json")];
  for (const path of versionFiles) assert.equal((await read(path)).version, plugin.version, path);
  // The marketplace entry carries no version of its own, so the plugin manifest's is the one Claude reads.
  const [entry] = (await read(".claude-plugin/marketplace.json")).plugins;
  assert.deepEqual([entry.name, entry.source, entry.version], [plugin.name, "./", undefined]);
  // Claude takes `http`; the OpenAI declarations in openai/ keep `streamable-http` and their auth extension.
  assert.deepEqual(await read(".mcp.json"), { mcpServers: { capsule: { type: "http", url: PRODUCTION_MCP_URL } } });
  assert.deepEqual(server.remotes, [{ type: "streamable-http", url: PRODUCTION_MCP_URL }]);
  assert.ok(server.description.length <= 100, "the MCP Registry caps a description at 100 characters");
});

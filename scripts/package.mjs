import { execFileSync } from "node:child_process";
import { copyFile, lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { isIP } from "node:net";

export const PRODUCTION_MCP_URL = "https://agent.capsule.video/mcp";
const root = fileURLToPath(new URL("../", import.meta.url));
// The ZIP is the Claude plugin's skills and icon (the repository root) with the OpenAI files in openai/ laid over
// them. Both hosts read `.mcp.json` at a plugin's root, in different shapes, so the two can't share one folder.
const sharedFiles = ["assets/icon.png", "skills/create-video/SKILL.md", "skills/upload-files/SKILL.md", "skills/video-library/SKILL.md"];
const openaiFiles = ["plugin.json", ".codex-plugin/plugin.json", "skills/create-video/agents/openai.yaml"];
const declarations = ["mcp.json", ".mcp.json"];
const validName = (name) => typeof name === "string" && name.length <= 64 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name);
export const validVersion = (version) => typeof version === "string" && /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version);
/** Every file that states the release's version; `scripts/version.mjs` writes them together. */
export const versionFiles = [".claude-plugin/plugin.json", "server.json", "openai/plugin.json", "openai/.codex-plugin/plugin.json"];
function testEndpoint(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error("Expected an exact public HTTPS /mcp endpoint."); }
  if (url.protocol !== "https:" || value !== `${url.origin}/mcp` || url.username || url.password || isIP(url.hostname) ||
      !url.hostname.includes(".") || /(?:^|\.)(localhost|local|internal)$/.test(url.hostname)) {
    throw new Error("Expected an exact public HTTPS /mcp endpoint.");
  }
  return value;
}

/** Packages only explicit distribution inputs; all overrides are applied to a private staging directory. */
export async function packagePlugin({ sourceDir = root, outputDir = join(root, "dist"), appId, mcpUrl, testName } = {}) {
  if (mcpUrl !== undefined) testEndpoint(mcpUrl);
  if (appId !== undefined && !/^asdk_app_[A-Za-z0-9][A-Za-z0-9_-]*$/.test(appId)) throw new Error("Expected a registered Capsule Agent App ID.");
  if (appId !== undefined && mcpUrl !== undefined) throw new Error("A web App binding cannot also override an MCP endpoint.");
  if (testName !== undefined && !validName(testName)) throw new Error("Expected a lowercase kebab-case test plugin name, up to 64 characters.");
  const inputs = [...sharedFiles, ...[...openaiFiles, ...declarations].map((path) => join("openai", path))];
  // copyFile follows links: reject those before it can include a local secret or unrelated source.
  for (const path of [...versionFiles, ...inputs]) {
    for (let parent = dirname(path); parent !== "."; parent = dirname(parent)) {
      if (!(await lstat(join(sourceDir, parent))).isDirectory()) throw new Error(`Distribution directory must not be a symlink: ${parent}`);
    }
    if (!(await lstat(join(sourceDir, path))).isFile()) throw new Error(`Distribution input must be a regular file: ${path}`);
  }
  const readJson = async (path) => JSON.parse(await readFile(join(sourceDir, path), "utf8"));
  const [claude, registry, manifest, overlay] = await Promise.all(versionFiles.map(readJson));
  if (!validVersion(claude.version) || [registry, manifest, overlay].some((file) => file.version !== claude.version)) {
    throw new Error("Every manifest must declare the same major.minor.patch version (node scripts/version.mjs <version>).");
  }
  if (overlay.name !== manifest.name || claude.name !== manifest.name || !validName(manifest.name)) throw new Error("Every plugin manifest must declare the same valid name.");
  if (manifest.$schema !== "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json") throw new Error("Missing portable plugin schema.");
  const openai = manifest.extensions?.["com.openai"];
  if (typeof openai?.interface?.shortDescription !== "string" || openai.interface.shortDescription.length > 30) throw new Error("Plugin subtitle must be at most 30 characters.");
  const agentMetadataPath = "skills/create-video/agents/openai.yaml";
  const agentMetadata = await readFile(join(sourceDir, "openai", agentMetadataPath), "utf8");
  const dependencyUrl = `      url: ${PRODUCTION_MCP_URL}`;
  if (agentMetadata.split(dependencyUrl).length !== 2 || !agentMetadata.includes("      value: capsule\n")) {
    throw new Error("Skill metadata must bind the production capsule connection.");
  }
  // This one checked source declaration also participates in desktop connection discovery.
  // App-bound packages use .app.json. Omit this optional dependency block rather
  // than guessing a URL for an opaque App ID or inventing a partial MCP dependency.
  const stagedAgentMetadata = appId !== undefined
    ? agentMetadata.replace(/^dependencies:\r?\n(?:(?:[ \t]+[^\r\n]*|[ \t]*)\r?\n)*/m, "")
    : agentMetadata.replace(dependencyUrl, `      url: ${mcpUrl ?? PRODUCTION_MCP_URL}`);
  if (appId !== undefined && /dependencies:|https?:\/\//.test(stagedAgentMetadata)) throw new Error("Web skill metadata must not retain a raw connection dependency.");
  const connections = new Map();
  for (const path of declarations) {
    const declaration = await readJson(join("openai", path));
    const { mcpServers } = declaration;
    const server = mcpServers?.capsule;
    if (!mcpServers || Object.keys(mcpServers).length !== 1 || server?.url !== PRODUCTION_MCP_URL || server.type !== "streamable-http" ||
        server.extensions?.["com.openai"]?.auth?.type !== "oauth" || server.extensions?.["com.openai"]?.auth?.client?.mode !== "dcr") {
      throw new Error(`${path} must declare only the production Capsule Agent OAuth connection.`);
    }
    if (mcpUrl !== undefined) server.url = mcpUrl;
    connections.set(path, declaration);
  }
  if (testName !== undefined) {
    if (testName === manifest.name) throw new Error("Test identity must differ from the production plugin name.");
    manifest.name = overlay.name = testName;
    openai.interface.displayName = overlay.interface.displayName = `${openai.interface.displayName} (Test)`;
  }
  if (appId !== undefined) {
    openai.apps = "./.app.json";
    // Registered-App packages are private host installs, not bundled MCP review submissions.
    delete openai.review?.test_cases;
    delete overlay.mcpServers;
    overlay.apps = "./.app.json";
  }
  const files = [...sharedFiles, ...openaiFiles, ...(appId !== undefined ? [".app.json"] : declarations)];
  await mkdir(outputDir, { recursive: true });
  const staging = await mkdtemp(join(outputDir, ".package-"));
  const test = mcpUrl !== undefined || testName !== undefined;
  const archive = resolve(outputDir, `${manifest.name}-${manifest.version}-openai${appId !== undefined ? "-web" : ""}${test ? "-test" : ""}.zip`);
  try {
    for (const path of sharedFiles) {
      await mkdir(dirname(join(staging, path)), { recursive: true });
      await copyFile(join(sourceDir, path), join(staging, path));
    }
    const writeJson = (path, value) => writeFile(join(staging, path), `${JSON.stringify(value, null, 2)}\n`);
    await mkdir(join(staging, dirname(agentMetadataPath)), { recursive: true });
    await mkdir(join(staging, ".codex-plugin"), { recursive: true });
    await writeFile(join(staging, agentMetadataPath), stagedAgentMetadata);
    await writeJson("plugin.json", manifest);
    await writeJson(".codex-plugin/plugin.json", overlay);
    if (appId !== undefined) await writeJson(".app.json", { apps: { capsule: { id: appId } } });
    else for (const [path, declaration] of connections) await writeJson(path, declaration);
    execFileSync("zip", ["-X", "-q", "plugin.zip", ...files], { cwd: staging });
    execFileSync("unzip", ["-tq", "plugin.zip"], { cwd: staging, stdio: "pipe" });
    await rename(join(staging, "plugin.zip"), archive);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
  return archive;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { values } = parseArgs({ options: { "agent-app-id": { type: "string" }, "mcp-url": { type: "string" }, "test-name": { type: "string" } } });
  console.log(await packagePlugin({ appId: values["agent-app-id"], mcpUrl: values["mcp-url"], testName: values["test-name"] }));
}

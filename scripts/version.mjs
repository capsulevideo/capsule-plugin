// Sets the release's version in every manifest: node scripts/version.mjs 0.2.1
// Merging a new version to main tags it and publishes the release (.github/workflows/release.yml).
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { validVersion, versionFiles } from "./package.mjs";

const version = process.argv[2];
if (!validVersion(version)) throw new Error("Expected a major.minor.patch version.");
for (const path of versionFiles) {
  const file = fileURLToPath(new URL(`../${path}`, import.meta.url));
  // Replace in the text, so the files keep their formatting; each has one top-level "version".
  const text = await readFile(file, "utf8");
  const next = text.replace(/^(  "version": ")[^"]*(")/m, `$1${version}$2`);
  if (JSON.parse(next).version !== version) throw new Error(`No top-level version in ${path}.`);
  await writeFile(file, next);
}
console.log(version);

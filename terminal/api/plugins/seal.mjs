// Seals a hand-written widget plugin the way FINOS's example builds do: plugin.json gets the
// folder's version and the checksum of every other file (sha256 listing digest). The terminal
// blocks a package without them. Usage: node seal.mjs <plugins dir>
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const files = (dir) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? files(p) : [p];
});

const root = process.argv[2];
for (const id of readdirSync(root).filter((n) => statSync(join(root, n)).isDirectory())) {
  for (const version of readdirSync(join(root, id)).filter((n) => statSync(join(root, id, n)).isDirectory())) {
    const out = join(root, id, version);
    const manifestPath = join(out, "plugin.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    if (manifest.checksum) continue; // built elsewhere (hivra-charts)
    const lines = files(out)
      .map((p) => relative(out, p).split("\\").join("/"))
      .filter((name) => name !== "plugin.json")
      .sort()
      .map((name) => `${name}\0${createHash("sha256").update(readFileSync(join(out, name))).digest("hex")}\n`)
      .join("");
    const checksum = `sha256-${createHash("sha256").update(lines).digest("base64url")}`;
    writeFileSync(manifestPath, `${JSON.stringify({ ...manifest, version, checksum }, null, 2)}\n`);
    console.log(`sealed ${id} ${version} ${checksum}`);
  }
}

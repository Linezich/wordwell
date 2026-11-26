import { copyFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const packageRoot = join(projectRoot, "node_modules", "@spelling-creator", "spellophone");
const publicRoot = join(projectRoot, "public");
const assets = [
  ["espeak-ng-data/manifest.json", "espeak-ng-data/manifest.json"],
  ["espeak-ng-data/core.bin.gz", "espeak-ng-data/core.bin.gz"],
  ["espeak-ng-data/en_dict.gz", "espeak-ng-data/en_dict.gz"],
  ["wasm/espeak-ng.wasm", "espeak-ng/espeak-ng.wasm"],
  ["LICENSE", "licenses/spellophone-GPL-3.0-or-later.txt"],
];

for (const [source, destination] of assets) {
  const target = join(publicRoot, destination);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(join(packageRoot, source), target);
}

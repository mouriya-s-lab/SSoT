import { readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { CRATE } from "../embed/assets";
import { runSync } from "./proc";

interface Package {
  readonly name: string;
  readonly version: string;
  readonly license: string | null;
  readonly repository: string | null;
  readonly source: string | null;
  readonly manifest_path: string;
}

const LICENCE_FILE = /^(un)?licen[cs]e|^copying|^copyright|^notice/i;

const listed = runSync(["cargo", "+stable", "metadata", "--format-version", "1", "--locked", "--manifest-path", join(CRATE, "Cargo.toml")]);
if (listed.code !== 0) {
  console.error(listed.stderr.toString());
  process.exit(listed.code);
}
const metadata: { readonly packages: readonly Package[] } = JSON.parse(listed.stdout.toString());
const packages = metadata.packages.filter((p) => p.source !== null);

const texts = new Map<string, Set<string>>();
const collect = (path: string, owner: string): void => {
  const text = readFileSync(path, "utf8").trim();
  texts.set(text, (texts.get(text) ?? new Set()).add(owner));
};
for (const p of packages) {
  for (const file of readdirSync(dirname(p.manifest_path), { withFileTypes: true, recursive: true })) {
    if (file.isFile() && LICENCE_FILE.test(file.name)) collect(join(file.parentPath, file.name), `${p.name} ${p.version}`);
  }
}
const stored = join(CRATE, "licences");
for (const file of readdirSync(stored)) collect(join(stored, file), basename(file, ".txt"));
collect(join(CRATE, "..", "..", "..", "LICENSE"), "ssot-native (AGPL-3.0-or-later)");

const overview = packages.map((p) => `${p.name} ${p.version}\n  License: ${p.license ?? "see below"}\n  Source code: https://crates.io/crates/${p.name}/${p.version}${p.repository === null ? "" : ` and ${p.repository}`}`);
console.log([
  "The SSoT rendering program is distributed under the GNU Affero General Public License v3.0 or later (AGPL-3.0-or-later) and contains the packages listed here.",
  "Packages offered under \"EPL-2.0 OR GPL-3.0-or-later\" are distributed here under the GNU General Public License v3.0 or later (combined with this AGPL-3.0-or-later program under Section 13 of GPL-3.0 and AGPL-3.0). Their source code is available under that license at the addresses given with each package.",
  overview.join("\n"),
  ...[...texts].map(([text, names]) => `${"=".repeat(78)}\nLicense text for: ${[...names].join(", ")}\n${"=".repeat(78)}\n\n${text}`),
].join("\n\n"));

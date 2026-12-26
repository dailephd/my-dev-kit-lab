import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { QUALIFIED_PUBLISHED_KIT_1_16_1, resolveInstalledKitPackage } from "../../src/audits/core/kitSourceProvider.js";

// Published producer used by the frozen 1.16.1 verification responsibilities.
export function historicalPublishedKit() {
  const expectation = QUALIFIED_PUBLISHED_KIT_1_16_1;
  const archive = process.env.LAB_HISTORICAL_1_16_1_ARCHIVE;
  const installedPackageRoot = process.env.LAB_HISTORICAL_1_16_1_PACKAGE_ROOT;
  if (Boolean(archive) !== Boolean(installedPackageRoot)) {
    throw new Error("Bind both LAB_HISTORICAL_1_16_1_ARCHIVE and LAB_HISTORICAL_1_16_1_PACKAGE_ROOT");
  }
  if (archive && createHash("sha256").update(fs.readFileSync(archive)).digest("hex") !== expectation.archiveSha256) {
    throw new Error("Historical Kit 1.16.1 archive digest mismatch");
  }
  const root = installedPackageRoot ?? path.resolve("node_modules/@dailephd/my-dev-kit");
  resolveInstalledKitPackage({ installedPackageRoot: root, expectation });
  return { installedPackageRoot: root, expectation };
}

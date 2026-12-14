import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const template = readFileSync(".env.example", "utf8");
const names = [
  ...Object.keys(process.env),
  ...template.split("\n").map((line) => line.split("=")[0]),
];
if (
  names.some((key) =>
    /^NEXT_PUBLIC_.*(TOKEN|KEY|SECRET|PASSWORD|PRIVATE)/i.test(key),
  )
)
  throw new Error("Remove private settings from the public environment.");
const paths = execFileSync("git", ["ls-files", "-z"], {
  encoding: "utf8",
}).split("\0");
if (
  paths.some(
    (p) =>
      (/(^|\/)\.env/.test(p) && p !== ".env.example") ||
      /-keypair\.json$/.test(p),
  )
)
  throw new Error("Do not track credentials.");

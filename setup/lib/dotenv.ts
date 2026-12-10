import { existsSync, readFileSync, writeFileSync } from "node:fs";

/** Reads KEY=value lines. Supports quotes, `export `, comments and blank lines. */
export function readDotenv(file: string): Record<string, string> {
  if (!existsSync(file)) return {};
  const out: Record<string, string> = {};
  for (const raw of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = raw.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2];
    if (/^"/.test(v)) v = v.replace(/^"(.*)"$/, "$1").replace(/\\n/g, "\n").replace(/\\"/g, '"');
    else if (/^'/.test(v)) v = v.replace(/^'(.*)'$/, "$1");
    else v = v.replace(/\s+#.*$/, "").trim();
    out[m[1]] = v;
  }
  return out;
}

const quote = (v: string) => (/^[A-Za-z0-9_./:@,+-]*$/.test(v) ? v : `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n")}"`);

export function writeDotenv(file: string, values: Record<string, string>, header: string) {
  const body = Object.keys(values)
    .sort()
    .map((k) => `${k}=${quote(values[k])}`)
    .join("\n");
  writeFileSync(file, `${header}\n${body}\n`, { mode: 0o600 });
}

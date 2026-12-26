import { createHash } from "node:crypto";
import { fromMarkdown } from "mdast-util-from-markdown";
import { lstatSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, relative, resolve, sep } from "node:path";

/** Optional sidecars can be absent. An explicitly connected source must exist. */
export type ResolvedInput = {path: string} & (
  {digest: string | null; required?: never} | {digest: string; required: true}
);

/** Directives occupy unindented lines outside literal Markdown blocks. */
export function mapMarkdownLines(text: string, visit: (line: string, n: number) => string): string {
  const literal = new Set<number>();
  for (const block of fromMarkdown(text).children) {
    if ((block.type !== "code" && block.type !== "html") || !block.position) continue;
    for (let n = block.position.start.line; n <= block.position.end.line; n++) literal.add(n);
  }
  return text.split(/\r\n?|\n/u).map((line, i) => literal.has(i + 1) ? line : visit(line, i + 1)).join("\n");
}

/** Like Report, accept only top-level HTML comments. A list or a code example cannot declare a key. */
export function readFragments(text: string): Map<string, string> {
  const fragments = new Map<string, string>();
  const lines = text.split(/\r\n?|\n/u);
  let open: {key: string; line: number} | undefined;
  for (const block of fromMarkdown(text).children) {
    if (block.type !== "html" || !block.position || !/^ {0,3}<!--\s*\/?fragment\b/u.test(block.value)) continue;
    const line = block.value;
    const n = block.position.start.line;
    const key = /^ {0,3}<!--[ \t]*fragment:[ \t]*([a-z][a-z0-9-]*)[ \t]*-->[ \t]*$/u.exec(line)?.[1];
    if (key) {
      if (open) throw new Error(`Line ${n}: fragment ${key} cannot nest inside ${open.key}. Close the previous fragment first.`);
      if (fragments.has(key)) throw new Error(`Line ${n}: duplicate fragment ${key}. Use a unique key.`);
      open = {key, line: n};
    } else if (/^ {0,3}<!--[ \t]*\/fragment[ \t]*-->[ \t]*$/u.test(line)) {
      if (!open) throw new Error(`Line ${n}: unexpected /fragment. Add a matching <!-- fragment: key -->.`);
      fragments.set(open.key, lines.slice(open.line, n - 1).join("\n"));
      open = undefined;
    } else throw new Error(`Line ${n}: expected <!-- fragment: key --> with a lowercase key or <!-- /fragment -->.`);
  }
  if (open) throw new Error(`Line ${open.line}: unclosed fragment ${open.key}. Add <!-- /fragment -->.`);
  return fragments;
}

export function stripComments(text: string): string {
  const visible = text.replace(/<!--[\s\S]*?-->/gu, "");
  if (visible.includes("<!--")) throw new Error("Close the Markdown comment with -->.");
  return visible;
}

export function plainText(value: string): string {
  return value.replace(/\*\*([^*\n]+)\*\*/gu, "$1").replace(/\*([^*\n]+)\*/gu, "$1")
    .replace(/\s+/gu, " ").trim();
}

export function isPageBreak(line: string): boolean {
  return line.trim() === "---";
}

function narration(value: string): string[] {
  // A visual break contributes neither words nor a new speech paragraph.
  const prose = value.split("\n").filter(line => !isPageBreak(line)).join("\n");
  const lines = prose.replace(/!\[[^\]\n]*\]\([^()\n]+\)/gu, "")
    .replace(/\[([^\]\n]+)\]\([^()\n]+\)/gu, "$1")
    .replace(/^ {0,3}#{1,6}[ \t]+/gmu, "").trim().split("\n").map(plainText);
  if (!lines.some(Boolean) || lines.some(line => line.includes("![") || /\{\{[\w.-]+\}\}/u.test(line)))
    throw new Error("Use literal narration with ordinary Markdown images and no data placeholders.");
  return lines;
}

/** Check the actual file as well as the authored path before reading any bytes. */
export function confinedFile(root: string, name: string): string;
export function confinedFile(root: string, name: string, allowMissing:boolean): string | undefined;
export function confinedFile(root: string, name: string, allowMissing=false): string | undefined {
  if (/^[a-z][\w+.-]*:|\\/iu.test(name) || name.split("/").some(part => !part || part === "." || part === "..")
    || Array.from(name).some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127))
    throw new Error(`Use a relative path inside the source directory: ${name}`);
  // For a missing future file, validate the nearest existing parent. A
  // dangling link still fails resolution, even in a recording session.
  const target = resolve(root,name);
  let candidate = target;
  if (allowMissing) while (candidate !== resolve(root) && !lstatSync(candidate,{throwIfNoEntry:false}))
    candidate = dirname(candidate);
  let file: string;
  try { file = realpathSync(candidate); }
  catch (error) { throw new Error(`Cannot resolve ${name} (${(error as NodeJS.ErrnoException).code}). Check the path and access permissions.`); }
  const path = relative(realpathSync(root), file);
  if (path === ".." || path.startsWith(".." + sep) || isAbsolute(path))
    throw new Error(`File outside the source directory: ${name}. Use a local file.`);
  if (candidate !== target) {
    if (!statSync(file).isDirectory()) throw new Error(`Expected a parent directory for ${name}`);
    return;
  }
  if (!statSync(file).isFile()) throw new Error(`Expected a regular file: ${name}`);
  return file;
}

function loadInput(root: string, name: string, inputs: ResolvedInput[], markdown: boolean) {
  if (markdown && (!name.endsWith(".md") || /%2f/iu.test(name))) throw new Error(`Use a relative .md file: ${name}`);
  const local = markdown ? decodeURIComponent(name) : name;
  const file = confinedFile(root, local);
  if (markdown && !file.endsWith(".md")) throw new Error(`Expected a Markdown file: ${name}`);
  const bytes = readFileSync(file);
  const digest = createHash("sha256").update(bytes).digest("hex");
  const path = resolve(root, local);
  const seen = inputs.find(input => input.path === path);
  if (seen && seen.digest !== digest) throw new Error(`Input changed during parsing: ${name}. Read the source again.`);
  if (!seen) inputs.push({path, digest, required: true});
  return {file, text: bytes.toString("utf8")};
}

export function readInput(root: string, name: string, inputs: ResolvedInput[]): string {
  return loadInput(root, name, inputs, false).text;
}

export function readPart(root: string, name: string, inputs: ResolvedInput[]): string {
  return loadInput(root, name, inputs, true).text;
}

function resolver(root: string, inputs: ResolvedInput[], entry?: string, origins?: Map<string,string>) {
  const stack = new Set(entry ? [realpathSync(entry)] : []);
  const limit = stack.size + 10;
  const parts = new Set<string>();
  function expand(body: string, origin: string, prose: boolean): string {
    return mapMarkdownLines(body, (line, n) => {
      if (!prose && line.startsWith("## ")) origins?.set(line.slice(3).split("·")[0]!.trim(),origin);
      if (!line.startsWith("{{include:")) return line;
      try { return include(line, prose); }
      catch (error) { throw new Error(`${origin}:${n} → ${(error as Error).message}`); }
    });
  }
  function include(reference: string, prose: boolean): string {
    const match = /^\{\{include:[ \t]*([^{}#\r\n]+\.md)(?:#([a-z][a-z0-9-]*))?[ \t]*\}\}[ \t]*$/u.exec(reference);
    if (!match) throw new Error("Expected {{include: part.md}} or {{include: script.md#key}}.");
    const [, name, key] = match;
    try {
      if (prose && !key) throw new Error("Select a #key inside narration. A whole part adds scenes.");
      if (stack.size >= limit) throw new Error("Reduce include nesting to 10 levels.");
      const {file: path, text: part} = loadInput(root, name!, inputs, true);
      if (stack.has(path)) throw new Error("Include cycle. Remove the recursive reference.");
      stack.add(path);
      let result: string;
      if (key) {
        const passage = readFragments(part).get(key);
        if (passage === undefined) throw new Error(`Missing fragment ${key}. Add <!-- fragment: ${key} --> and <!-- /fragment -->.`);
        const value = expand(stripComments(passage), name!, true);
        // Quote each line so even a leading ##, @, [ru] or ~ stays narration.
        result = prose ? value : narration(value).map(s => s ? "> " + s : "").join("\n");
      } else {
        if (parts.has(path)) throw new Error("Duplicate scene part. Include each file once.");
        parts.add(path);
        result = expand(part, name!, false);
        if (!/^(?:## |\{\{board:)/u.test(result.split("\n").find(s => s.trim()) ?? "") || /^# /mu.test(result))
          throw new Error("Start a part with ## scene or {{board: …}}. Keep the film title and settings in the main source.");
      }
      stack.delete(path);
      return result;
    } catch (error) { throw new Error(`${name}${key ? "#" + key : ""}: ${(error as Error).message}`); }
  }
  return {include, expand};
}

/** Scene parts share one film header and one source directory. */
export function expandIncludes(text: string, file: string, inputs: ResolvedInput[], origins?: Map<string,string>): string {
  if (!text.includes("{{include:")) return text;
  return resolver(dirname(resolve(file)), inputs, file, origins).expand(text, basename(file), false);
}

/** A take is one performance, even when the shared passage has several paragraphs. */
export function readPassage(root: string, reference: string, inputs: ResolvedInput[]): string {
  return narration(resolver(root, inputs).include(reference, true)).filter(Boolean).join(" ");
}

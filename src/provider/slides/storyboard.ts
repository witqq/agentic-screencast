import { confinedFile, isPageBreak, mapMarkdownLines, plainText, readFragments, readPart, stripComments, type ResolvedInput } from "../../fragments.js";
import { PASSAGE_LEAD } from "./markup.js";

/** A named passage is the stable unit. Automatic continuations are local to it. */
export interface BoardPage {
  id: string;
  /** Starts a film chapter on the first page following a Markdown H1. */
  part?: string;
  heading?: string;
  image?: string;
  /** Emphasized opening words, also included in the plain text. */
  lead?: string;
  text: string;
  duration: number;
}

const limit = 112;

/** Split ordinary paragraphs at word boundaries. A rule or a change of art forces a page. */
export function storyboardPages(id: string, markdown: string): BoardPage[] {
  if (!/^[a-z][a-z0-9-]*$/.test(id)) throw new Error("Expected a lowercase fragment key");
  const pages: BoardPage[] = [];
  let part: string | undefined;
  let heading: string | undefined;
  let image: string | undefined;
  let text = "";
  let lead = "";
  let separate = false;
  const fail = (why: string): never => { throw new Error("Board " + id + ": " + why); };
  const waiting = new Set<"heading" | "image" | "chapter">();
  const flush = () => {
    if (!text) return;
    const duration = Math.max(2.4, Math.ceil((Array.from(text).length / 17 + .8) * 10) / 10);
    pages.push({ id: pages.length ? id + "--" + (pages.length + 1) : id, ...(part ? { part } : {}),
      heading, image, ...(lead ? { lead: text.slice(0, lead.length) } : {}), text, duration });
    lead = lead.slice(text.length).trimStart();
    waiting.clear();
    part = undefined;
    text = "";
  };
  const visible = (line: string): string => {
    if (line.includes("![")) fail("put the image on its own line and use literal text");
    const copy = plainText(line.replace(/\[([^\]\n]+)\]\([^()\n]+\)/gu, "$1"));
    if (copy.includes("](")) fail("use simple Markdown links or literal text");
    return copy;
  };
  const body = stripComments(markdown);
  if (/<\/?[a-z][\w-]*(?:[\s/>]|$)/imu.test(body)) fail("replace HTML with prose or hide it in a Markdown comment");
  if (/^ {0,3}(?:~~~|```)/mu.test(body) || body.includes("{{"))
    fail("use prose, headings, local images and --- breaks only");
  const requireCopy = () => {
    if (waiting.size) fail("add text after the " + [...waiting].join(" and ") + " before starting a new page");
  };
  for (const raw of body.split(/\r?\n/u)) {
    const line = raw.trim();
    if (!line) {
      if (separate) flush();
      separate = false;
      continue;
    }
    if (isPageBreak(line)) { separate = false; flush(); requireCopy(); continue; }
    if (line.startsWith("#") || line.startsWith("![")) separate = false;
    const title = /^(#{1,6})\s+(.+)$/u.exec(line);
    if (title) {
      flush();
      const chapter = title[1] === "#";
      if (waiting.has("heading") || (chapter && waiting.has("chapter"))) requireCopy();
      heading = visible(title[2]!);
      if (!heading || Array.from(heading).length > 44 || heading.includes("{{")) fail("use a short literal heading (up to 44 characters)");
      if (chapter) part = heading;
      waiting.add(chapter ? "chapter" : "heading");
      continue;
    }
    if (line.startsWith("![")) {
      const art = /^!\[[^\]]*\]\(([^()]+)\)$/u.exec(line);
      if (!art) return fail("put one local image on its own line");
      flush();
      if (waiting.has("image")) requireCopy();
      image = art[1]!.trim();
      if (!image) fail("give the image a local path");
      waiting.add("image");
      continue;
    }
    const copy = visible(line);
    const accent = PASSAGE_LEAD.exec(line);
    if (accent) {
      flush();
      lead = visible(accent[1]!);
      separate = true;
    }
    for (const word of copy.split(" ")) {
      if (!word) continue;
      if (Array.from(word).length > 32) fail("split the long word or use a custom page");
      if (Array.from(text + " " + word).length > limit) flush();
      text += (text ? " " : "") + word;
    }
  }
  flush();
  requireCopy();
  if (!pages.length) fail("add text to the passage");
  return pages;
}

function pageSource(page: BoardPage, root: string, deferImage: boolean): string {
  const { id, heading, text, duration, image } = page;
  const fields = ["duration: " + duration, "tail: 0", "fade: none",
    "events: " + JSON.stringify([{ id, at: 0, duration }])];
  // Bracketed prose must not start a folded JSON value. Conversely, a
  // leading dash inside a literal block would be consumed as a list item.
  const literal = (name: string, value: string) => {
    if (value.startsWith("- ")) fields.push(name + ": " + value);
    else fields.push(name + ": |", "  " + value);
  };
  if (image) {
    if (/^(?:[a-z][\w+.-]*:|[\\/])|[{}]/iu.test(image)) throw new Error(id + ": use a project image");
    confinedFile(root, image, deferImage);
    literal("image", image);
  }
  if (page.part) literal("part", page.part);
  if (heading) literal("title", heading);
  literal("body", page.lead ? "**" + page.lead + "**" + text.slice(page.lead.length) : text);
  return ["## " + id + " · slides.passage", ...fields, ""].join("\n");
}

export function expandBoards(text: string, root: string, inputs: ResolvedInput[], origins?: Map<string, string>,
  deferImage: (id:string)=>boolean = ()=>false): string {
  if (!text.includes("{{board:")) return text;
  // Many boards can refer to the same book. Reuse its index only within this expansion.
  const books = new Map<string, Map<string, string>>();
  return mapMarkdownLines(text, (line, n) => {
    if (!line.startsWith("{{board:")) return line;
    const match = /^\{\{board:\s*([^{}#]+\.md)#([a-z][a-z0-9-]*)\s*\}\}\s*$/u.exec(line);
    if (!match) throw new Error("Line " + n + ": expected {{board: text.md#key}}");
    const [, file, key] = match;
    let book = books.get(file!);
    if (!book) {
      book = readFragments(readPart(root, file!, inputs));
      books.set(file!, book);
    }
    const fragment = book.get(key!);
    if (fragment === undefined) throw new Error("Line " + n + ": missing board fragment " + key);
    return storyboardPages(key!, fragment).map(page => {
      origins?.set(page.id, file + "#" + key);
      return pageSource(page, root, deferImage(page.id));
    }).join("\n");
  });
}

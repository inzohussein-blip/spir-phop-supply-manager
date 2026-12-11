/**
 * Read the first sheet of an .xlsx file, or a .csv file, into rows of text — in the browser, with
 * no library: the .xlsx is a ZIP whose parts are inflated with the browser's DecompressionStream.
 */

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream("deflate-raw");
  const out = new Blob([data as BlobPart]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/** The files of a ZIP by name (read on demand). */
function unzip(b: Uint8Array): Map<string, () => Promise<Uint8Array>> {
  let e = b.length - 22;
  while (e >= 0 && u32(b, e) !== 0x06054b50) e--;
  if (e < 0) throw new Error("not a zip");
  const count = u16(b, e + 10);
  let p = u32(b, e + 16);
  const files = new Map<string, () => Promise<Uint8Array>>();
  const dec = new TextDecoder();
  for (let i = 0; i < count && u32(b, p) === 0x02014b50; i++) {
    const method = u16(b, p + 10), size = u32(b, p + 20), nameLen = u16(b, p + 28), extra = u16(b, p + 30), comment = u16(b, p + 32), local = u32(b, p + 42);
    const name = dec.decode(b.subarray(p + 46, p + 46 + nameLen));
    files.set(name, async () => {
      const start = local + 30 + u16(b, local + 26) + u16(b, local + 28);
      const raw = b.subarray(start, start + size);
      return method === 8 ? inflate(raw) : raw;
    });
    p += 46 + nameLen + extra + comment;
  }
  return files;
}

const colIndex = (ref: string) => { let n = 0; for (const ch of ref.replace(/\d+/g, "")) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
const textOf = (el: Element) => Array.from(el.getElementsByTagName("t")).map((t) => t.textContent ?? "").join("");

async function readXlsx(buf: ArrayBuffer): Promise<string[][]> {
  const files = unzip(new Uint8Array(buf));
  const dec = new TextDecoder();
  const xml = async (name: string) => { const f = files.get(name); return f ? new DOMParser().parseFromString(dec.decode(await f()), "application/xml") : null; };
  const shared = await xml("xl/sharedStrings.xml");
  const strings = shared ? Array.from(shared.getElementsByTagName("si")).map(textOf) : [];
  // The first sheet in the workbook's order (its relationship), else the first worksheet part.
  let target = "";
  const wb = await xml("xl/workbook.xml"), rels = await xml("xl/_rels/workbook.xml.rels");
  const first = wb?.getElementsByTagName("sheet")[0];
  const rid = first?.getAttribute("r:id") ?? first?.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
  if (rid && rels) for (const r of Array.from(rels.getElementsByTagName("Relationship"))) if (r.getAttribute("Id") === rid) target = `xl/${(r.getAttribute("Target") ?? "").replace(/^\/?xl\//, "").replace(/^\//, "")}`;
  if (!files.has(target)) target = [...files.keys()].filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort()[0] ?? "";
  const sheet = await xml(target);
  if (!sheet) throw new Error("no sheet");
  const rows: string[][] = [];
  for (const row of Array.from(sheet.getElementsByTagName("row"))) {
    const r: string[] = [];
    let next = 0;
    for (const c of Array.from(row.getElementsByTagName("c"))) {
      const ref = c.getAttribute("r");
      const i = ref ? colIndex(ref) : next;
      next = i + 1;
      const t = c.getAttribute("t");
      const v = c.getElementsByTagName("v")[0]?.textContent ?? "";
      r[i] = t === "s" ? strings[Number(v)] ?? "" : t === "inlineStr" ? textOf(c) : t === "b" ? (v === "1" ? "TRUE" : "FALSE") : v;
    }
    rows.push(Array.from(r, (x) => (x ?? "").trim()));
  }
  return rows;
}

function readCsv(text: string): string[][] {
  const t = text.replace(/^﻿/, "");
  const head = t.split(/\r?\n/, 1)[0] ?? "";
  const sep = [",", ";", "\t"].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell.trim()); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && t[i + 1] === "\n") i++; row.push(cell.trim()); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
  return rows;
}

/** The rows of a spreadsheet file (empty rows dropped). */
export async function readSheet(file: File): Promise<string[][]> {
  const rows = /\.(csv|txt)$/i.test(file.name) ? readCsv(await file.text()) : await readXlsx(await file.arrayBuffer());
  return rows.filter((r) => r.some((c) => c !== ""));
}

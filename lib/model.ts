// Core data model: parsing spreadsheets into an editable document, smart
// cleanup, merging, color rules and formatting helpers.

export type Cell = string | number;

export interface Col {
  id: string;
  name: string;
  cells: Cell[];
  hidden: boolean;
  /** whether color rules apply to this column */
  color: boolean;
  /** percentage column (attendance, absence, lateness): shown with a percent sign */
  kind?: PctKind;
}

export type PctKind = "attend" | "absent";

export interface Doc {
  title: string;
  fileName: string;
  cols: Col[];
  /** display order of row indices */
  rowOrder: number[];
  /** rows flagged as summary (e.g. class averages) — always kept last */
  summary: boolean[];
  sort: { id: string; dir: 1 | -1 } | null;
}

export interface Rule {
  id: string;
  from: number;
  to: number;
  bg: string;
  fg: string;
  label: string;
}

export type ColorMode = "bg" | "text" | "both";
export type HeaderMode = "full" | "first" | "clean" | "subject";
export type Paper = "A4" | "A3";
export type Orient = "auto" | "portrait" | "landscape";

export interface Prefs {
  rules: Rule[];
  colorMode: ColorMode;
  round: boolean;
  headerMode: HeaderMode;
  vertical: boolean;
  zebra: boolean;
  paper: Paper;
  orient: Orient;
  margin: number;
  fill: boolean;
  showTitle: boolean;
  showLegend: boolean;
  subtitle: string;
  density: "compact" | "normal" | "airy";
}

let idSeq = 0;
export const uid = (p = "c") => `${p}${Date.now().toString(36)}${(idSeq++).toString(36)}`;

export const RULE_PRESETS: Record<string, { name: string; rules: Omit<Rule, "id">[] }> = {
  traffic: {
    name: "רמזור (4 טווחים)",
    rules: [
      { from: 0, to: 54, bg: "#fecaca", fg: "#991b1b", label: "נכשל" },
      { from: 55, to: 69, bg: "#fed7aa", fg: "#9a3412", label: "מתקשה" },
      { from: 70, to: 84, bg: "#fef08a", fg: "#854d0e", label: "טוב" },
      { from: 85, to: 100, bg: "#bbf7d0", fg: "#166534", label: "מצוין" },
    ],
  },
  fail: {
    name: "רק שליליים",
    rules: [{ from: 0, to: 54, bg: "#fecaca", fg: "#991b1b", label: "שלילי" }],
  },
  three: {
    name: "שלושה טווחים",
    rules: [
      { from: 0, to: 60, bg: "#fecaca", fg: "#991b1b", label: "נמוך" },
      { from: 61, to: 74, bg: "#fef08a", fg: "#854d0e", label: "בינוני" },
      { from: 75, to: 100, bg: "#bfdbfe", fg: "#1e3a8a", label: "גבוה" },
    ],
  },
  excellence: {
    name: "הצטיינות",
    rules: [
      { from: 90, to: 94, bg: "#bfdbfe", fg: "#1e3a8a", label: "מצטיין" },
      { from: 95, to: 100, bg: "#c7d2fe", fg: "#312e81", label: "מצטיין יתרה" },
    ],
  },
};

export const withIds = (rules: Omit<Rule, "id">[]): Rule[] => rules.map((r) => ({ ...r, id: uid("r") }));

export function pctKind(name: string): PctKind | undefined {
  if (/נוכחות/.test(name)) return "attend";
  if (/חיסור|חסור|היעדר|העדר|איחור/.test(name)) return "absent";
  return undefined;
}

/**
 * Page margin limits in mm. Most printers cannot print the outer ~4–5 mm of
 * the sheet, so anything below MARGIN_MIN gets cut off on paper.
 */
export const MARGIN_MIN = 5;
export const MARGIN_MAX = 15;
export const clampMargin = (m: number) => Math.min(MARGIN_MAX, Math.max(MARGIN_MIN, Number.isFinite(m) ? m : MARGIN_MIN));

export const DEFAULT_PREFS: Prefs = {
  rules: withIds(RULE_PRESETS.three.rules),
  colorMode: "bg",
  round: true,
  headerMode: "full",
  vertical: true,
  zebra: true,
  paper: "A4",
  orient: "auto",
  margin: MARGIN_MIN,
  fill: true,
  showTitle: true,
  showLegend: true,
  subtitle: "",
  density: "normal",
};

// ---------- value helpers ----------

export function toNum(v: Cell | undefined): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const t = v.trim();
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  return parseFloat(t);
}

export const isEmpty = (v: Cell | undefined) => v === undefined || v === null || String(v).trim() === "";

export function fmt(v: Cell | undefined): string {
  if (v === undefined || v === null) return "";
  if (typeof v === "number") {
    if (Number.isInteger(v)) return String(v);
    return String(Math.round(v * 100) / 100);
  }
  return String(v);
}

/** Like toNum, but also accepts a trailing percent sign ("92%"). */
export function pctNum(v: Cell | undefined): number | null {
  return typeof v === "string" ? toNum(v.trim().replace(/\s*%$/, "")) : toNum(v);
}

/** Display text of a cell, with a percent sign in percentage columns. */
export function fmtCell(col: Col, v: Cell | undefined): string {
  const t = fmt(v);
  return col.kind && t !== "" && toNum(v) !== null ? `${t}%` : t;
}

export function normalizeInput(s: string, pct = false): Cell {
  const t = pct ? s.trim().replace(/\s*%$/, "") : s.trim();
  const n = toNum(t);
  return n === null ? t : n;
}

/**
 * Just the subject of a course header: "אנגלית 16471 יא4-יא9" → "אנגלית",
 * "היסטוריה יא4-יא7" → "היסטוריה". Words are kept until the first course
 * code, class name or group range; headers without those stay as they are.
 */
export function subjectName(line: string): string {
  const words = line.trim().split(/\s+/);
  const out: string[] = [];
  for (const w of words) {
    if (out.length && (/\d/.test(w) || /[-–]/.test(w) || /^\[.*\]$/.test(w) || /^(ז|ח|ט|י|יא|יב)['׳"״]?$/.test(w))) break;
    out.push(w);
  }
  return out.join(" ") || line.trim();
}

export function headerLabel(name: string, mode: HeaderMode): string {
  const lines = name
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return "";
  if (mode === "first") return lines[0];
  if (mode === "subject") {
    // subject + teacher (the teacher is the line after the course line, if any)
    const teacher = lines.slice(1).find((l) => !/^\[.*\]$/.test(l));
    return teacher ? `${subjectName(lines[0])} - ${teacher}` : subjectName(lines[0]);
  }
  if (mode === "clean") return lines.filter((l) => !/^\[\d+\]$/.test(l)).join("\n");
  return lines.join("\n");
}

/**
 * Whether a column's header is drawn vertically. Grade columns always are (when
 * the option is on); other columns only when the header text is wider than any
 * value in the column, so the column can shrink to the width of its data.
 */
export function verticalHeader(col: Col, prefs: Prefs): boolean {
  if (!prefs.vertical) return false;
  if (col.color) return true;
  const label = headerLabel(col.name, prefs.headerMode);
  const labelLen = Math.max(...label.split("\n").map((l) => l.length));
  const dataLen = Math.max(0, ...col.cells.map((v) => fmtCell(col, v).length));
  return labelLen >= 4 && labelLen > dataLen + 1;
}

export function ruleFor(prefs: Prefs, v: Cell | undefined): Rule | null {
  let n = toNum(v);
  if (n === null) return null;
  if (prefs.round) n = Math.round(n);
  for (const r of prefs.rules) {
    const lo = Math.min(r.from, r.to);
    const hi = Math.max(r.from, r.to);
    if (n >= lo && n <= hi) return r;
  }
  return null;
}

export function cellColors(prefs: Prefs, col: Col, v: Cell | undefined): { background?: string; color?: string } | null {
  if (!col.color) return null;
  const r = ruleFor(prefs, v);
  if (!r) return null;
  if (prefs.colorMode === "bg") return { background: r.bg, color: "#0f172a" };
  if (prefs.colorMode === "text") return { color: r.fg };
  return { background: r.bg, color: r.fg };
}

// ---------- parsing ----------

/**
 * Normalise a percentage column in place to plain numbers on a 0–100 scale.
 * "92%" becomes 92; a column of bare fractions (0.92) is scaled up.
 */
function toPercent(cells: Cell[]) {
  let sawSign = false;
  for (let i = 0; i < cells.length; i++) {
    const v = cells[i];
    if (typeof v === "string" && /%\s*$/.test(v)) {
      const n = pctNum(v);
      if (n !== null) {
        cells[i] = n;
        sawSign = true;
      }
    }
  }
  if (sawSign) return;
  const nums = cells.map(toNum).filter((n): n is number => n !== null);
  if (nums.length && nums.every((n) => n >= 0 && n <= 1) && nums.some((n) => !Number.isInteger(n))) {
    for (let i = 0; i < cells.length; i++) {
      const n = toNum(cells[i]);
      if (n !== null) cells[i] = Math.round(n * 10000) / 100;
    }
  }
}

export function docFromAoa(aoa: Cell[][], fileName: string): Doc {
  const rows = aoa.map((r) => (r || []).map((c) => (c === null || c === undefined ? "" : c)));
  // header = row (in the first 25) with the most non-empty text cells
  let headerIdx = 0;
  let best = -1;
  for (let i = 0; i < Math.min(rows.length, 25); i++) {
    const score = rows[i].filter((c) => !isEmpty(c) && toNum(c) === null).length;
    if (score > best) {
      best = score;
      headerIdx = i;
    }
  }
  let title = "";
  for (let i = 0; i < headerIdx && !title; i++) {
    const c = rows[i].find((x) => !isEmpty(x));
    if (c !== undefined) title = String(c).trim();
  }
  const header = rows[headerIdx] || [];
  const data = rows.slice(headerIdx + 1).filter((r) => r.some((c) => !isEmpty(c)));
  const ncols = Math.max(header.length, ...data.map((r) => r.length), 0);

  let cols: Col[] = [];
  for (let c = 0; c < ncols; c++) {
    const name = String(header[c] ?? "").trim();
    const cells = data.map((r) => {
      const v = r[c];
      if (typeof v === "string") {
        const n = toNum(v);
        return n === null ? v.trim() : n;
      }
      return v ?? "";
    });
    if (!name && cells.every(isEmpty)) continue;
    const kind = pctKind(name);
    if (kind) toPercent(cells);
    cols.push({ id: uid(), name: name || `עמודה ${c + 1}`, cells, hidden: false, color: false, kind });
  }

  // summary rows: rows where the "name" column (first mostly-text column) is empty
  const nameCol = cols.find((col) => {
    const vals = col.cells.filter((v) => !isEmpty(v));
    return vals.length > 0 && vals.filter((v) => toNum(v) === null).length / vals.length > 0.8;
  });
  const summary = data.map((_, r) => (nameCol ? isEmpty(nameCol.cells[r]) : false));

  cols = cols.map((col) => ({ ...col, color: col.kind ? col.cells.some((v) => toNum(v) !== null) : isGradeCol(col, summary) }));

  return {
    title: title || fileName.replace(/\.[^.]+$/, ""),
    fileName,
    cols,
    rowOrder: data.map((_, i) => i),
    summary,
    sort: null,
  };
}

const NON_GRADE_HEADER = /^(מס['׳]?|#|מספר|שכבה|כיתה|מקבילה|שליליים|מס שליליים|ת\.?ז|ת["״]ז|טלפון)/;

export function isGradeCol(col: Col, summary: boolean[]): boolean {
  const vals = col.cells.filter((v, r) => !summary[r] && !isEmpty(v));
  if (!vals.length) return false;
  const nums = vals.map(toNum).filter((n): n is number => n !== null);
  if (nums.length / vals.length < 0.8) return false;
  if (Math.max(...nums) > 100 || Math.min(...nums) < 0) return false;
  if (NON_GRADE_HEADER.test(col.name.trim())) return false;
  // sequential running number 1..n
  if (nums.length > 3 && nums.every((n, i) => n === i + 1)) return false;
  return true;
}

// ---------- smart operations (mutate a cloned doc) ----------

export function subjectKey(name: string): string {
  const first = name.split(/\r?\n/)[0] || "";
  return first
    .split(/\s+/)
    .filter((t) => t && !/[-–]/.test(t) && !/^\[\d+\]$/.test(t))
    .join(" ")
    .trim();
}

export function mergeCols(doc: Doc, ids: string[], name?: string): { conflicts: number; id: string } | null {
  const sources = doc.cols.filter((c) => ids.includes(c.id));
  if (sources.length < 2) return null;
  const n = doc.summary.length;
  let conflicts = 0;
  const cells: Cell[] = [];
  for (let r = 0; r < n; r++) {
    const vals = sources.map((s) => s.cells[r]).filter((v) => !isEmpty(v));
    if (vals.length > 1 && !doc.summary[r]) conflicts++;
    cells.push(vals[0] ?? "");
  }
  const merged: Col = {
    id: uid(),
    name: name || subjectKey(sources[0].name) || sources[0].name,
    cells,
    hidden: false,
    color: sources.some((s) => s.color),
    kind: sources[0].kind,
  };
  const firstIdx = doc.cols.findIndex((c) => ids.includes(c.id));
  doc.cols = doc.cols.filter((c) => !ids.includes(c.id));
  doc.cols.splice(firstIdx, 0, merged);
  recomputeSummaryFor(doc, merged);
  return { conflicts, id: merged.id };
}

export function recomputeSummaryFor(doc: Doc, col: Col) {
  if (!doc.summary.some(Boolean)) return;
  const nums = col.cells
    .map((v, r) => (doc.summary[r] ? null : toNum(v)))
    .filter((x): x is number => x !== null);
  const avg = nums.length ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100 : "";
  doc.summary.forEach((s, r) => {
    if (s) col.cells[r] = avg;
  });
}

export function sortDoc(doc: Doc, id: string, dir: 1 | -1) {
  const col = doc.cols.find((c) => c.id === id);
  if (!col) return;
  const coll = new Intl.Collator("he", { numeric: true });
  const body = doc.rowOrder.filter((r) => !doc.summary[r]);
  const tail = doc.rowOrder.filter((r) => doc.summary[r]);
  body.sort((a, b) => {
    const va = col.cells[a];
    const vb = col.cells[b];
    if (isEmpty(va) && isEmpty(vb)) return 0;
    if (isEmpty(va)) return 1;
    if (isEmpty(vb)) return -1;
    const na = toNum(va);
    const nb = toNum(vb);
    if (na !== null && nb !== null) return (na - nb) * dir;
    return coll.compare(String(va), String(vb)) * dir;
  });
  doc.rowOrder = [...body, ...tail];
  doc.sort = { id, dir };
}

// ---------- stats ----------

export function ruleCounts(doc: Doc, prefs: Prefs, rows: number[]) {
  const counts = new Map<string, number>();
  for (const col of doc.cols) {
    if (col.hidden || !col.color) continue;
    for (const r of rows) {
      if (doc.summary[r]) continue;
      const rule = ruleFor(prefs, col.cells[r]);
      if (rule) counts.set(rule.id, (counts.get(rule.id) || 0) + 1);
    }
  }
  return counts;
}

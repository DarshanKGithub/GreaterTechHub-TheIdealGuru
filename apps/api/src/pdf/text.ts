import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { create, type Font } from "fontkit";

const require = createRequire(import.meta.url);
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const defaultIgnorable = /\p{Default_Ignorable_Code_Point}/u;
const subsets = ["latin", "latin-ext", "vietnamese", "cyrillic", "cyrillic-ext", "greek", "greek-ext", "devanagari"];

type Face = { regular: Buffer; bold: Buffer; coverage: Font };
let faces: Face[] | undefined;

function getFaces() {
  return faces ??= subsets.map((subset) => {
    const file = (weight: number) => readFileSync(require.resolve(`@fontsource/noto-sans/files/noto-sans-${subset}-${weight}-normal.woff`));
    const regular = file(400);
    const coverage = create(regular);
    if (!("hasGlyphForCodePoint" in coverage)) throw new Error("Expected a single PDF font face.");
    return { regular, bold: file(700), coverage };
  });
}

type Run = { font: number; text: string };
type Weight = "regular" | "bold";
type Line = { runs: Run[]; width: number };
type TextStyle = { size: number; color: string; weight?: Weight; align?: "left" | "center"; url?: string };

export type { TextStyle };

export function createPdfTextLayout(doc: PDFKit.PDFDocument, column: number, unsupportedText: () => Error) {
  const fonts = getFaces();
  const glyphCache = new Map<string, number>();
  for (const [index, face] of fonts.entries()) {
    doc.registerFont(`regular-${index}`, face.regular);
    doc.registerFont(`bold-${index}`, face.bold);
  }

  function runs(text: string): Run[] {
    const parts: Run[] = [];
    for (const { segment } of graphemes.segment(text)) {
      let font = glyphCache.get(segment);
      if (font === undefined) {
        font = fonts.findIndex(({ coverage }) =>
          [...segment].every((character) => defaultIgnorable.test(character) || coverage.hasGlyphForCodePoint(character.codePointAt(0)!)),
        );
        if (font < 0) {
          throw unsupportedText();
        }
        glyphCache.set(segment, font);
      }
      const previous = parts.at(-1);
      if (previous?.font === font) previous.text += segment;
      else parts.push({ font, text: segment });
    }
    return parts;
  }

  function widthOf(run: Run, style: TextStyle) {
    return doc.font(`${style.weight ?? "regular"}-${run.font}`).fontSize(style.size).widthOfString(run.text);
  }

  function lines(text: string, style: TextStyle) {
    const layoutLine = (value: string): Line => {
      const parts = runs(value);
      return { runs: parts, width: parts.reduce((width, run) => width + widthOf(run, style), 0) };
    };

    return text.trim().normalize("NFC").split("\n").flatMap((paragraph) => {
      const lines: Line[] = [];
      let current = "";
      for (const word of paragraph.trim().split(/\s+/u)) {
        const next = current ? `${current} ${word}` : word;
        if (layoutLine(next).width <= column) {
          current = next;
          continue;
        }
        if (current) lines.push(layoutLine(current));
        current = word;
        if (layoutLine(word).width <= column) continue;
        // Split long URLs and uninterrupted words without cutting a grapheme in two.
        current = "";
        for (const { segment } of graphemes.segment(word)) {
          if (current && layoutLine(current + segment).width > column) {
            lines.push(layoutLine(current));
            current = "";
          }
          current += segment;
        }
      }
      return [...lines, layoutLine(current)];
    });
  }

  function draw(line: Line, left: number, top: number, style: TextStyle) {
    let x = left + (style.align === "center" ? (column - line.width) / 2 : 0);
    for (const run of line.runs) {
      const width = widthOf(run, style);
      doc.fillColor(style.color).text(run.text, x, top + style.size, {
        lineBreak: false, baseline: "alphabetic", link: style.url,
      });
      x += width;
    }
  }
  return { draw, lines };
}

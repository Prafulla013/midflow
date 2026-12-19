import type { PDFDocumentProxy } from "pdfjs-dist";
import type { TextItem } from "pdfjs-dist/types/src/display/api";

export async function collectUsedCharacters(source: PDFDocumentProxy): Promise<Map<string, Set<string>>> {
  const byFont = new Map<string, Set<string>>();
  const everything = new Set<string>();
  byFont.set("", everything);
  for (let pageNumber = 1; pageNumber <= source.numPages; pageNumber += 1) {
    const page = await source.getPage(pageNumber);
    const content = await page.getTextContent();
    for (const item of content.items) {
      if (!("str" in item)) continue;
      const textItem = item as TextItem;
      let fontName = "";
      try {
        fontName = String((page.commonObjs.get(textItem.fontName) as { name?: string } | null)?.name ?? "").replace(/^[A-Z]{6}\+/, "");
      } catch {
        fontName = "";
      }
      const characters = byFont.get(fontName) ?? new Set<string>();
      byFont.set(fontName, characters);
      for (const character of textItem.str) {
        characters.add(character);
        everything.add(character);
      }
    }
    page.cleanup();
  }
  return byFont;
}

import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFObject,
  PDFRawStream,
  PDFRef,
  PDFStream,
  StandardFonts,
  decodePDFRawStream,
  rgb
} from "pdf-lib";

export interface TextEditRequest {
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  originalText: string;
  newText: string;
  baseFont: string;
  background: string;
  color: string;
}

export interface TextEditReport {
  rewritten: number;
  covered: number;
  substituted: string[];
}

type Matrix = [number, number, number, number, number, number];

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

function multiply(a: Matrix, b: Matrix): Matrix {
  return [
    a[0] * b[0] + a[1] * b[2],
    a[0] * b[1] + a[1] * b[3],
    a[2] * b[0] + a[3] * b[2],
    a[2] * b[1] + a[3] * b[3],
    a[4] * b[0] + a[5] * b[2] + b[4],
    a[4] * b[1] + a[5] * b[3] + b[5]
  ];
}

interface Token {
  kind: "number" | "name" | "string" | "array" | "dict" | "operator";
  start: number;
  end: number;
  text: string;
}

const WHITESPACE = new Set(["\0", "\t", "\n", "\f", "\r", " "]);
const DELIMITERS = new Set(["(", ")", "<", ">", "[", "]", "{", "}", "/", "%"]);

function skipLiteralString(source: string, from: number): number {
  let depth = 0;
  for (let index = from; index < source.length; index += 1) {
    const character = source[index];
    if (character === "\\") index += 1;
    else if (character === "(") depth += 1;
    else if (character === ")") {
      depth -= 1;
      if (depth === 0) return index + 1;
    }
  }
  return source.length;
}

function skipComposite(source: string, from: number): number {
  const opening = source.startsWith("<<", from) ? "<<" : "[";
  let depth = 0;
  let index = from;
  while (index < source.length) {
    if (source[index] === "(") {
      index = skipLiteralString(source, index);
      continue;
    }
    if (opening === "<<") {
      if (source.startsWith("<<", index)) {
        depth += 1;
        index += 2;
        continue;
      }
      if (source.startsWith(">>", index)) {
        depth -= 1;
        index += 2;
        if (depth === 0) return index;
        continue;
      }
      if (source[index] === "<") {
        const close = source.indexOf(">", index);
        index = close < 0 ? source.length : close + 1;
        continue;
      }
    } else {
      if (source[index] === "[") depth += 1;
      else if (source[index] === "]") {
        depth -= 1;
        if (depth === 0) return index + 1;
      } else if (source[index] === "<") {
        const close = source.indexOf(">", index);
        index = close < 0 ? source.length : close + 1;
        continue;
      }
    }
    index += 1;
  }
  return source.length;
}

function skipInlineImage(source: string, from: number): number {
  const data = /\sID\s/g;
  data.lastIndex = from;
  const dataStart = data.exec(source);
  if (!dataStart) return source.length;
  const end = /\sEI(?=\s|$)/g;
  end.lastIndex = dataStart.index + dataStart[0].length;
  const endMatch = end.exec(source);
  return endMatch ? endMatch.index + endMatch[0].length : source.length;
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;
  while (index < source.length) {
    const character = source[index];
    if (WHITESPACE.has(character)) {
      index += 1;
      continue;
    }
    if (character === "%") {
      while (index < source.length && source[index] !== "\n" && source[index] !== "\r") index += 1;
      continue;
    }
    const start = index;
    if (character === "(") {
      index = skipLiteralString(source, index);
      tokens.push({ kind: "string", start, end: index, text: source.slice(start, index) });
      continue;
    }
    if (character === "<") {
      if (source[index + 1] === "<") {
        index = skipComposite(source, index);
        tokens.push({ kind: "dict", start, end: index, text: source.slice(start, index) });
      } else {
        const close = source.indexOf(">", index);
        index = close < 0 ? source.length : close + 1;
        tokens.push({ kind: "string", start, end: index, text: source.slice(start, index) });
      }
      continue;
    }
    if (character === "[") {
      index = skipComposite(source, index);
      tokens.push({ kind: "array", start, end: index, text: source.slice(start, index) });
      continue;
    }
    if (character === "/") {
      index += 1;
      while (index < source.length && !WHITESPACE.has(source[index]) && !DELIMITERS.has(source[index])) index += 1;
      tokens.push({ kind: "name", start, end: index, text: source.slice(start, index) });
      continue;
    }
    if (DELIMITERS.has(character)) {
      index += 1;
      continue;
    }
    while (index < source.length && !WHITESPACE.has(source[index]) && !DELIMITERS.has(source[index])) index += 1;
    const text = source.slice(start, index);
    const kind = /^[+-]?(\d+\.?\d*|\.\d+)$/.test(text) ? "number" : "operator";
    tokens.push({ kind, start, end: index, text });
    if (text === "BI") index = skipInlineImage(source, index);
  }
  return tokens;
}

interface ShowOperation {
  kind: "Tj" | "TJ" | "'" | '"';
  operandStart: number;
  end: number;
  epoch: number;
  x: number;
  y: number;
  font: string;
  sizeText: string;
  upright: boolean;
  spacing: [string, string] | null;
}

interface FormInvocation {
  name: string;
  matrix: Matrix;
}

interface GraphicsState {
  ctm: Matrix;
  font: string;
  sizeText: string;
  leading: number;
}

function scanContent(source: string, initial: Matrix): { shows: ShowOperation[]; forms: FormInvocation[] } {
  const tokens = tokenize(source);
  const shows: ShowOperation[] = [];
  const forms: FormInvocation[] = [];
  const stack: GraphicsState[] = [];
  let state: GraphicsState = { ctm: initial, font: "", sizeText: "1", leading: 0 };
  let textMatrix: Matrix = IDENTITY;
  let lineMatrix: Matrix = IDENTITY;
  let epoch = 0;
  let operands: Token[] = [];

  const numeric = (position: number) => Number(operands[position]?.text ?? 0) || 0;
  const matrixFromOperands = (): Matrix => [numeric(0), numeric(1), numeric(2), numeric(3), numeric(4), numeric(5)];
  const moveLine = (tx: number, ty: number) => {
    lineMatrix = multiply([1, 0, 0, 1, tx, ty], lineMatrix);
    textMatrix = lineMatrix;
    epoch += 1;
  };
  const record = (kind: ShowOperation["kind"], first: Token, last: Token, spacing: [string, string] | null) => {
    const combined = multiply(textMatrix, state.ctm);
    shows.push({
      kind,
      operandStart: first.start,
      end: last.end,
      epoch,
      x: combined[4],
      y: combined[5],
      font: state.font,
      sizeText: state.sizeText,
      upright: Math.abs(combined[1]) < 0.01 * Math.max(Math.abs(combined[0]), 0.0001) && Math.abs(combined[2]) < 0.01 * Math.max(Math.abs(combined[3]), 0.0001),
      spacing
    });
  };

  for (const token of tokens) {
    if (token.kind !== "operator") {
      operands.push(token);
      continue;
    }
    switch (token.text) {
      case "q":
        stack.push({ ...state });
        break;
      case "Q":
        state = stack.pop() ?? state;
        break;
      case "cm":
        state = { ...state, ctm: multiply(matrixFromOperands(), state.ctm) };
        break;
      case "BT":
        textMatrix = IDENTITY;
        lineMatrix = IDENTITY;
        epoch += 1;
        break;
      case "Tf":
        if (operands[0] && operands[1]) state = { ...state, font: operands[0].text.slice(1), sizeText: operands[1].text };
        break;
      case "TL":
        state = { ...state, leading: numeric(0) };
        break;
      case "Td":
        moveLine(numeric(0), numeric(1));
        break;
      case "TD":
        state = { ...state, leading: -numeric(1) };
        moveLine(numeric(0), numeric(1));
        break;
      case "Tm":
        lineMatrix = matrixFromOperands();
        textMatrix = lineMatrix;
        epoch += 1;
        break;
      case "T*":
        moveLine(0, -state.leading);
        break;
      case "Tj":
      case "TJ":
        if (operands.length > 0) record(token.text, operands[operands.length - 1], token, null);
        break;
      case "'":
        moveLine(0, -state.leading);
        if (operands.length > 0) record("'", operands[operands.length - 1], token, null);
        break;
      case '"':
        moveLine(0, -state.leading);
        if (operands.length >= 3) record('"', operands[0], token, [operands[0].text, operands[1].text]);
        break;
      case "Do":
        if (operands[0]) forms.push({ name: operands[0].text.slice(1), matrix: state.ctm });
        break;
      default:
        break;
    }
    operands = [];
  }
  return { shows, forms };
}

const WIN_ANSI_EXTRAS: Record<number, string> = {
  0x80: "€",
  0x82: "‚",
  0x83: "ƒ",
  0x84: "„",
  0x85: "…",
  0x86: "†",
  0x87: "‡",
  0x88: "ˆ",
  0x89: "‰",
  0x8a: "Š",
  0x8b: "‹",
  0x8c: "Œ",
  0x8e: "Ž",
  0x91: "‘",
  0x92: "’",
  0x93: "“",
  0x94: "”",
  0x95: "•",
  0x96: "–",
  0x97: "—",
  0x98: "˜",
  0x99: "™",
  0x9a: "š",
  0x9b: "›",
  0x9c: "œ",
  0x9e: "ž",
  0x9f: "Ÿ"
};

const winAnsiByCode = new Map<number, string>();
for (let code = 0x20; code <= 0x7e; code += 1) winAnsiByCode.set(code, String.fromCharCode(code));
for (let code = 0xa0; code <= 0xff; code += 1) winAnsiByCode.set(code, String.fromCharCode(code));
Object.entries(WIN_ANSI_EXTRAS).forEach(([code, character]) => winAnsiByCode.set(Number(code), character));

const winAnsiByCharacter = new Map<string, number>();
winAnsiByCode.forEach((character, code) => winAnsiByCharacter.set(character, code));

const asciiByCode = new Map<number, string>();
for (let code = 0x20; code <= 0x7e; code += 1) asciiByCode.set(code, String.fromCharCode(code));

const ACCENTS: Record<string, string> = {
  grave: "\u0300",
  acute: "\u0301",
  circumflex: "\u0302",
  tilde: "\u0303",
  dieresis: "\u0308",
  ring: "\u030a",
  cedilla: "\u0327",
  caron: "\u030c"
};

const GLYPH_NAMES: Record<string, string> = {
  space: " ",
  exclam: "!",
  quotedbl: '"',
  numbersign: "#",
  dollar: "$",
  percent: "%",
  ampersand: "&",
  quotesingle: "'",
  quoteright: "’",
  quoteleft: "‘",
  quotedblleft: "“",
  quotedblright: "”",
  parenleft: "(",
  parenright: ")",
  asterisk: "*",
  plus: "+",
  comma: ",",
  hyphen: "-",
  minus: "−",
  period: ".",
  slash: "/",
  zero: "0",
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  colon: ":",
  semicolon: ";",
  less: "<",
  equal: "=",
  greater: ">",
  question: "?",
  at: "@",
  bracketleft: "[",
  backslash: "\\",
  bracketright: "]",
  asciicircum: "^",
  underscore: "_",
  grave: "`",
  braceleft: "{",
  bar: "|",
  braceright: "}",
  asciitilde: "~",
  endash: "–",
  emdash: "—",
  bullet: "•",
  ellipsis: "…",
  fi: "ﬁ",
  fl: "ﬂ",
  Euro: "€",
  copyright: "©",
  registered: "®",
  trademark: "™",
  degree: "°",
  plusminus: "±",
  section: "§",
  paragraph: "¶",
  multiply: "×",
  divide: "÷",
  AE: "Æ",
  ae: "æ",
  Oslash: "Ø",
  oslash: "ø",
  germandbls: "ß",
  Eth: "Ð",
  eth: "ð",
  Thorn: "Þ",
  thorn: "þ",
  dotlessi: "ı"
};

function glyphNameToUnicode(name: string): string | null {
  if (GLYPH_NAMES[name]) return GLYPH_NAMES[name];
  if (/^[A-Za-z]$/.test(name)) return name;
  const unicodeMatch = /^uni([0-9A-Fa-f]{4})$/.exec(name) ?? /^u([0-9A-Fa-f]{4,6})$/.exec(name);
  if (unicodeMatch) return String.fromCodePoint(Number.parseInt(unicodeMatch[1], 16));
  const accented = /^([A-Za-z])(grave|acute|circumflex|tilde|dieresis|ring|cedilla|caron)$/.exec(name);
  if (accented) return (accented[1] + ACCENTS[accented[2]]).normalize("NFC");
  return null;
}

function hexToText(hex: string): string {
  let result = "";
  if (hex.length <= 2) return String.fromCharCode(Number.parseInt(hex, 16));
  for (let index = 0; index + 3 < hex.length + 1; index += 4) result += String.fromCharCode(Number.parseInt(hex.slice(index, index + 4).padEnd(4, "0"), 16));
  return result;
}

interface ToUnicodeMap {
  entries: Map<number, string>;
  codeBytes: number;
}

function parseToUnicode(cmap: string): ToUnicodeMap {
  const entries = new Map<number, string>();
  const codespace = /begincodespacerange\s*<([0-9A-Fa-f]+)>/.exec(cmap);
  let codeBytes = codespace ? Math.max(1, Math.round(codespace[1].length / 2)) : 0;
  for (const section of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const pair of section[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
      entries.set(Number.parseInt(pair[1], 16), hexToText(pair[2]));
      if (!codespace) codeBytes = Math.max(codeBytes, Math.round(pair[1].length / 2));
    }
  }
  for (const section of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const range of section[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(\[[^\]]*\]|<[0-9A-Fa-f]+>)/g)) {
      const low = Number.parseInt(range[1], 16);
      const high = Math.min(Number.parseInt(range[2], 16), low + 0xffff);
      if (!codespace) codeBytes = Math.max(codeBytes, Math.round(range[1].length / 2));
      if (range[3].startsWith("[")) {
        [...range[3].matchAll(/<([0-9A-Fa-f]+)>/g)].forEach((destination, offset) => {
          if (low + offset <= high) entries.set(low + offset, hexToText(destination[1]));
        });
      } else {
        const base = hexToText(range[3].slice(1, -1));
        for (let code = low; code <= high; code += 1) {
          entries.set(code, base.slice(0, -1) + String.fromCharCode(base.charCodeAt(base.length - 1) + (code - low)));
        }
      }
    }
  }
  return { entries, codeBytes: codeBytes || 2 };
}

interface FallbackStyle {
  family: "Helvetica" | "Times" | "Courier";
  bold: boolean;
  italic: boolean;
}

export function styleFromFontName(name: string, flags = 0, italicAngle = 0): FallbackStyle {
  const lower = name.replace(/^[A-Z]{6}\+/, "").toLowerCase();
  const monospace = (flags & 1) !== 0 || /courier|mono|consolas|menlo|typewriter/.test(lower);
  const serif = (flags & 2) !== 0 || /times|serif|georgia|garamond|palatino|cambria|book|minion|roman|bodoni|caslon/.test(lower);
  const sans = /arial|helvetica|calibri|sans|verdana|tahoma|segoe|roboto|inter|open|gothic|lato/.test(lower);
  return {
    family: monospace ? "Courier" : serif && !sans ? "Times" : "Helvetica",
    bold: /bold|black|heavy|semibold|demi/.test(lower) || (flags & 262144) !== 0,
    italic: /italic|oblique/.test(lower) || (flags & 64) !== 0 || italicAngle !== 0
  };
}

function standardFontFor(style: FallbackStyle): StandardFonts {
  if (style.family === "Courier") {
    if (style.bold && style.italic) return StandardFonts.CourierBoldOblique;
    if (style.bold) return StandardFonts.CourierBold;
    return style.italic ? StandardFonts.CourierOblique : StandardFonts.Courier;
  }
  if (style.family === "Times") {
    if (style.bold && style.italic) return StandardFonts.TimesRomanBoldItalic;
    if (style.bold) return StandardFonts.TimesRomanBold;
    return style.italic ? StandardFonts.TimesRomanItalic : StandardFonts.TimesRoman;
  }
  if (style.bold && style.italic) return StandardFonts.HelveticaBoldOblique;
  if (style.bold) return StandardFonts.HelveticaBold;
  return style.italic ? StandardFonts.HelveticaOblique : StandardFonts.Helvetica;
}

interface FontCodec {
  baseFont: string;
  style: FallbackStyle;
  encode: (character: string) => number[] | null;
}

function nameOf(object: PDFObject | undefined): string {
  return object instanceof PDFName ? object.decodeText() : "";
}

function numberOf(object: PDFObject | undefined): number {
  return object instanceof PDFNumber ? object.asNumber() : 0;
}

function decodeStream(stream: PDFStream): Uint8Array | null {
  try {
    return stream instanceof PDFRawStream ? decodePDFRawStream(stream).decode() : stream.getContents();
  } catch {
    return null;
  }
}

function bytesToLatin1(bytes: Uint8Array): string {
  let result = "";
  for (let index = 0; index < bytes.length; index += 8192) result += String.fromCharCode(...bytes.subarray(index, index + 8192));
  return result;
}

function latin1ToBytes(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index += 1) bytes[index] = text.charCodeAt(index) & 255;
  return bytes;
}

function buildCodec(fontDictionary: PDFDict, usedCharacters: Set<string> | undefined): FontCodec | null {
  const subtype = nameOf(fontDictionary.lookup(PDFName.of("Subtype")));
  const baseFont = nameOf(fontDictionary.lookup(PDFName.of("BaseFont")));
  const composite = subtype === "Type0";
  let descriptorOwner: PDFDict = fontDictionary;
  if (composite) {
    const descendants = fontDictionary.lookupMaybe(PDFName.of("DescendantFonts"), PDFArray);
    const first = descendants?.lookupMaybe(0, PDFDict);
    if (!first) return null;
    descriptorOwner = first;
  }
  const descriptor = descriptorOwner.lookupMaybe(PDFName.of("FontDescriptor"), PDFDict);
  const flags = numberOf(descriptor?.lookup(PDFName.of("Flags")));
  const italicAngle = numberOf(descriptor?.lookup(PDFName.of("ItalicAngle")));
  const embedded = Boolean(descriptor && (descriptor.has(PDFName.of("FontFile")) || descriptor.has(PDFName.of("FontFile2")) || descriptor.has(PDFName.of("FontFile3"))));
  const style = styleFromFontName(baseFont, flags, italicAngle);

  const toUnicodeStream = fontDictionary.lookupMaybe(PDFName.of("ToUnicode"), PDFStream);
  const toUnicodeBytes = toUnicodeStream ? decodeStream(toUnicodeStream) : null;
  const toUnicode = toUnicodeBytes ? parseToUnicode(bytesToLatin1(toUnicodeBytes)) : null;

  if (composite) {
    const encoding = nameOf(fontDictionary.lookup(PDFName.of("Encoding")));
    if (!toUnicode || (encoding && !encoding.startsWith("Identity"))) return null;
    const byCharacter = new Map<string, number>();
    toUnicode.entries.forEach((character, code) => {
      if ([...character].length === 1 && !byCharacter.has(character)) byCharacter.set(character, code);
    });
    return {
      baseFont,
      style,
      encode: (character) => {
        const code = byCharacter.get(character);
        if (code === undefined) return null;
        const bytes: number[] = [];
        for (let shift = (toUnicode.codeBytes - 1) * 8; shift >= 0; shift -= 8) bytes.push((code >> shift) & 255);
        return bytes;
      }
    };
  }

  const encodingObject = fontDictionary.lookup(PDFName.of("Encoding"));
  let baseTable = asciiByCode;
  let differences: PDFArray | undefined;
  if (encodingObject instanceof PDFName) {
    baseTable = encodingObject.decodeText() === "WinAnsiEncoding" ? winAnsiByCode : asciiByCode;
  } else if (encodingObject instanceof PDFDict) {
    baseTable = nameOf(encodingObject.lookup(PDFName.of("BaseEncoding"))) === "WinAnsiEncoding" ? winAnsiByCode : asciiByCode;
    differences = encodingObject.lookupMaybe(PDFName.of("Differences"), PDFArray);
  } else if (subtype === "TrueType" && (flags & 4) === 0) {
    baseTable = winAnsiByCode;
  }

  const table = new Map(baseTable);
  const differenceCharacters = new Set<string>();
  if (differences) {
    let code = 0;
    for (let index = 0; index < differences.size(); index += 1) {
      const entry = differences.lookup(index);
      if (entry instanceof PDFNumber) code = entry.asNumber();
      else if (entry instanceof PDFName) {
        const character = glyphNameToUnicode(entry.decodeText());
        if (character) {
          table.set(code, character);
          differenceCharacters.add(character);
        } else {
          table.delete(code);
        }
        code += 1;
      }
    }
  }
  const toUnicodeCharacters = new Set<string>();
  toUnicode?.entries.forEach((character, code) => {
    if ([...character].length === 1) {
      table.set(code, character);
      toUnicodeCharacters.add(character);
    }
  });

  const byCharacter = new Map<string, number>();
  [...table.entries()]
    .sort((a, b) => a[0] - b[0])
    .forEach(([code, character]) => {
      if (code < 256 && !byCharacter.has(character)) byCharacter.set(character, code);
    });

  const isAvailable = (character: string): boolean => {
    if (!embedded) return true;
    if (toUnicodeCharacters.has(character) || usedCharacters?.has(character)) return true;
    return !toUnicode && differenceCharacters.has(character);
  };

  return {
    baseFont,
    style,
    encode: (character) => {
      const code = byCharacter.get(character);
      return code !== undefined && isAvailable(character) ? [code] : null;
    }
  };
}

function toHex(bytes: number[]): string {
  return `<${bytes.map((byte) => byte.toString(16).padStart(2, "0")).join("")}>`;
}

interface EditState {
  request: TextEditRequest;
  done: boolean;
}

interface StreamContext {
  document: PDFDocument;
  resources: PDFDict | undefined;
  usedCharacters: Map<string, Set<string>>;
  substituted: Set<string>;
  fallbackKeys: Map<string, string>;
  codecs: Map<string, FontCodec | null>;
}

const stripSubsetTag = (name: string) => name.replace(/^[A-Z]{6}\+/, "");

function codecFor(context: StreamContext, resourceName: string): FontCodec | null {
  const cached = context.codecs.get(resourceName);
  if (cached !== undefined) return cached;
  const fonts = context.resources?.lookupMaybe(PDFName.of("Font"), PDFDict);
  const dictionary = fonts?.lookupMaybe(PDFName.of(resourceName), PDFDict);
  let codec: FontCodec | null = null;
  if (dictionary) {
    const baseFont = nameOf(dictionary.lookup(PDFName.of("BaseFont")));
    codec = buildCodec(dictionary, context.usedCharacters.get(stripSubsetTag(baseFont)) ?? context.usedCharacters.get(""));
  }
  context.codecs.set(resourceName, codec);
  return codec;
}

async function fallbackResource(context: StreamContext, style: FallbackStyle): Promise<string> {
  const standard = standardFontFor(style);
  const cacheKey = `${standard}`;
  const existing = context.fallbackKeys.get(cacheKey);
  if (existing) return existing;
  const font = await context.document.embedFont(standard);
  let resources = context.resources;
  if (!resources) throw new Error("This page has no resource dictionary.");
  let fonts = resources.lookupMaybe(PDFName.of("Font"), PDFDict);
  if (!fonts) {
    fonts = context.document.context.obj({});
    resources.set(PDFName.of("Font"), fonts);
  }
  let key = `FEdit${fonts.keys().length}`;
  while (fonts.has(PDFName.of(key))) key += "x";
  fonts.set(PDFName.of(key), font.ref);
  context.fallbackKeys.set(cacheKey, key);
  resources = undefined;
  return key;
}

function winAnsiBytes(text: string, substituted: Set<string>): number[] {
  const bytes: number[] = [];
  for (const character of text) {
    const code = winAnsiByCharacter.get(character);
    if (code !== undefined) bytes.push(code);
    else {
      const stripped = character.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      const fallback = winAnsiByCharacter.get(stripped[0] ?? "");
      bytes.push(fallback ?? 0x3f);
      if (fallback === undefined) substituted.add(character);
    }
  }
  return bytes;
}

async function buildReplacement(
  context: StreamContext,
  operation: ShowOperation,
  text: string,
  codec: FontCodec | null,
  hintStyle: FallbackStyle
): Promise<string> {
  const segments: { original: boolean; bytes: number[]; text: string }[] = [];
  for (const character of text) {
    const encoded = codec?.encode(character) ?? null;
    const original = encoded !== null;
    const last = segments[segments.length - 1];
    if (last && last.original === original) {
      if (original) last.bytes.push(...(encoded as number[]));
      else last.text += character;
    } else {
      segments.push({ original, bytes: original ? [...(encoded as number[])] : [], text: original ? "" : character });
    }
  }
  const style = codec?.style ?? hintStyle;
  let output = "";
  if (operation.kind === "'" || operation.kind === '"') {
    if (operation.spacing) output += `${operation.spacing[0]} Tw ${operation.spacing[1]} Tc `;
    output += "T* ";
  }
  let fallbackActive = false;
  for (const segment of segments) {
    if (segment.original) {
      if (fallbackActive) {
        output += `/${operation.font} ${operation.sizeText} Tf `;
        fallbackActive = false;
      }
      output += `${toHex(segment.bytes)} Tj `;
    } else {
      const key = await fallbackResource(context, style);
      output += `/${key} ${operation.sizeText} Tf ${toHex(winAnsiBytes(segment.text, context.substituted))} Tj `;
      [...segment.text].forEach((character) => {
        if (!winAnsiByCharacter.has(character)) context.substituted.add(character);
      });
      fallbackActive = true;
    }
  }
  if (fallbackActive) output += `/${operation.font} ${operation.sizeText} Tf `;
  return output.trim() || "() Tj";
}

function neutralize(operation: ShowOperation): string {
  if (operation.kind === "'") return "T*";
  if (operation.kind === '"') return `${operation.spacing?.[0] ?? 0} Tw ${operation.spacing?.[1] ?? 0} Tc T*`;
  return "";
}

function groupRuns(shows: ShowOperation[]): ShowOperation[][] {
  const runs: ShowOperation[][] = [];
  for (const operation of shows) {
    const last = runs[runs.length - 1];
    if (last && last[0].epoch === operation.epoch) last.push(operation);
    else runs.push([operation]);
  }
  return runs;
}

function runMatches(run: ShowOperation[], request: TextEditRequest): boolean {
  const head = run[0];
  if (!head.upright) return false;
  const verticalTolerance = Math.max(1.5, request.height * 0.3);
  return Math.abs(head.y - request.y) <= verticalTolerance && head.x >= request.x - 1.5 && head.x <= request.x + request.width + 1.5;
}

async function rewriteContent(
  source: string,
  initial: Matrix,
  context: StreamContext,
  pending: EditState[]
): Promise<{ content: string; forms: FormInvocation[]; changed: boolean }> {
  const { shows, forms } = scanContent(source, initial);
  const runs = groupRuns(shows);
  const replacements: { start: number; end: number; text: string }[] = [];
  const claimed = new Set<ShowOperation[]>();

  for (const edit of pending) {
    if (edit.done) continue;
    const matched = runs.filter((run) => !claimed.has(run) && runMatches(run, edit.request)).sort((a, b) => a[0].x - b[0].x);
    if (matched.length === 0) continue;
    matched.forEach((run) => claimed.add(run));
    const [primary, ...others] = matched;
    const head = primary[0];
    const codec = codecFor(context, head.font);
    const hint = styleFromFontName(edit.request.baseFont);
    replacements.push({ start: head.operandStart, end: head.end, text: await buildReplacement(context, head, edit.request.newText, codec, hint) });
    primary.slice(1).forEach((operation) => replacements.push({ start: operation.operandStart, end: operation.end, text: neutralize(operation) }));
    others.forEach((run) => run.forEach((operation) => replacements.push({ start: operation.operandStart, end: operation.end, text: neutralize(operation) })));
    edit.done = true;
  }

  if (replacements.length === 0) return { content: source, forms, changed: false };
  replacements.sort((a, b) => a.start - b.start);
  let output = "";
  let cursor = 0;
  for (const replacement of replacements) {
    output += source.slice(cursor, replacement.start) + replacement.text;
    cursor = replacement.end;
  }
  output += source.slice(cursor);
  return { content: output, forms, changed: true };
}

async function processForms(
  forms: FormInvocation[],
  context: StreamContext,
  pending: EditState[],
  depth: number,
  visited: Set<PDFStream>
): Promise<void> {
  if (depth > 4) return;
  const xobjects = context.resources?.lookupMaybe(PDFName.of("XObject"), PDFDict);
  if (!xobjects) return;
  for (const form of forms) {
    if (pending.every((edit) => edit.done)) return;
    const stream = xobjects.lookupMaybe(PDFName.of(form.name), PDFStream);
    if (!stream || visited.has(stream) || nameOf(stream.dict.lookup(PDFName.of("Subtype"))) !== "Form") continue;
    visited.add(stream);
    const bytes = decodeStream(stream);
    if (!bytes) continue;
    const matrixArray = stream.dict.lookupMaybe(PDFName.of("Matrix"), PDFArray);
    const own: Matrix = matrixArray && matrixArray.size() === 6 ? ([0, 1, 2, 3, 4, 5].map((index) => numberOf(matrixArray.lookup(index))) as Matrix) : IDENTITY;
    const innerResources = stream.dict.lookupMaybe(PDFName.of("Resources"), PDFDict) ?? context.resources;
    const innerContext: StreamContext = { ...context, resources: innerResources, codecs: new Map(), fallbackKeys: new Map() };
    const result = await rewriteContent(bytesToLatin1(bytes), multiply(own, form.matrix), innerContext, pending);
    if (result.changed) {
      const entries: Record<string, PDFObject> = {};
      stream.dict.entries().forEach(([key, value]) => {
        const name = key.decodeText();
        if (name !== "Length" && name !== "Filter" && name !== "DecodeParms") entries[name] = value;
      });
      const replacement = context.document.context.register(context.document.context.flateStream(latin1ToBytes(result.content), entries));
      xobjects.set(PDFName.of(form.name), replacement);
    }
    await processForms(result.forms, innerContext, pending, depth + 1, visited);
  }
}

function hexColor(hex: string) {
  const value = hex.replace("#", "");
  const parsed = Number.parseInt(value.length === 3 ? [...value].map((digit) => digit + digit).join("") : value, 16);
  return rgb(((parsed >> 16) & 255) / 255, ((parsed >> 8) & 255) / 255, (parsed & 255) / 255);
}

export async function applyTextEdits(
  file: Blob,
  edits: TextEditRequest[],
  usedCharacters: Map<string, Set<string>>
): Promise<{ blob: Blob; report: TextEditReport }> {
  const document = await PDFDocument.load(new Uint8Array(await file.arrayBuffer()));
  const normalizedUsed = new Map<string, Set<string>>();
  usedCharacters.forEach((characters, name) => normalizedUsed.set(stripSubsetTag(name), characters));
  const substituted = new Set<string>();
  let rewritten = 0;
  let covered = 0;
  const pages = [...new Set(edits.map((edit) => edit.page))].sort((a, b) => a - b);

  for (const pageNumber of pages) {
    const page = document.getPage(pageNumber - 1);
    const pending: EditState[] = edits.filter((edit) => edit.page === pageNumber).map((request) => ({ request, done: false }));
    const context: StreamContext = {
      document,
      resources: page.node.Resources(),
      usedCharacters: normalizedUsed,
      substituted,
      fallbackKeys: new Map(),
      codecs: new Map()
    };

    const contents = page.node.Contents();
    const streams: PDFStream[] = contents instanceof PDFArray ? contents.asArray().map((reference) => document.context.lookup(reference, PDFStream)) : contents instanceof PDFStream ? [contents] : [];
    const combined = streams.map((stream) => bytesToLatin1(decodeStream(stream) ?? new Uint8Array())).join("\n");

    const result = await rewriteContent(combined, IDENTITY, context, pending);
    if (result.changed) {
      const reference = document.context.register(document.context.flateStream(latin1ToBytes(result.content)));
      page.node.set(PDFName.of("Contents"), reference);
    }
    await processForms(result.forms, context, pending, 0, new Set());

    const font = await document.embedFont(StandardFonts.Helvetica);
    for (const edit of pending) {
      if (edit.done) {
        rewritten += 1;
        continue;
      }
      const style = styleFromFontName(edit.request.baseFont);
      const fallbackFont = await document.embedFont(standardFontFor(style));
      const size = Math.max(4, edit.request.height);
      page.drawRectangle({
        x: edit.request.x - 1,
        y: edit.request.y - size * 0.25,
        width: Math.max(edit.request.width, fallbackFont.widthOfTextAtSize(safeText(fallbackFont, edit.request.newText), size)) + 2,
        height: size * 1.25,
        color: hexColor(edit.request.background),
        borderWidth: 0
      });
      if (edit.request.newText.trim()) {
        page.drawText(safeText(fallbackFont, edit.request.newText), { x: edit.request.x, y: edit.request.y, size, font: fallbackFont, color: hexColor(edit.request.color) });
      }
      covered += 1;
    }
    void font;
  }

  return { blob: new Blob([await document.save()], { type: "application/pdf" }), report: { rewritten, covered, substituted: [...substituted] } };
}

function safeText(font: { getCharacterSet: () => number[] }, text: string): string {
  const allowed = new Set(font.getCharacterSet());
  return [...text]
    .map((character) => {
      const code = character.codePointAt(0) ?? 0;
      if (code < 32) return "";
      if (allowed.has(code)) return character;
      const stripped = character.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      return stripped && allowed.has(stripped.codePointAt(0) ?? 0) ? stripped[0] : "?";
    })
    .join("");
}

export interface TranslationPlan {
  model: string;
  kind: "opus" | "nllb";
  srcCode?: string;
  tgtCode?: string;
  download: string;
}

const OPUS_PAIRS = new Set(["en-de", "de-en", "en-es", "es-en", "en-fr", "fr-en"]);

export const NLLB_CODES: Record<string, string> = {
  en: "eng_Latn",
  de: "deu_Latn",
  es: "spa_Latn",
  fr: "fra_Latn",
  it: "ita_Latn",
  pt: "por_Latn",
  nl: "nld_Latn",
  sv: "swe_Latn",
  da: "dan_Latn",
  fi: "fin_Latn",
  id: "ind_Latn",
  pl: "pol_Latn",
  cs: "ces_Latn",
  tr: "tur_Latn",
  vi: "vie_Latn",
  ru: "rus_Cyrl",
  uk: "ukr_Cyrl",
  el: "ell_Grek",
  ar: "arb_Arab",
  he: "heb_Hebr",
  hi: "hin_Deva",
  bn: "ben_Beng",
  th: "tha_Thai",
  zh: "zho_Hans",
  ja: "jpn_Jpan",
  ko: "kor_Hang"
};

export function planTranslation(source: string, target: string): TranslationPlan | null {
  if (OPUS_PAIRS.has(`${source}-${target}`)) {
    return { model: `Xenova/opus-mt-${source}-${target}`, kind: "opus", download: "about 100 MB" };
  }
  const srcCode = NLLB_CODES[source];
  const tgtCode = NLLB_CODES[target];
  if (!srcCode || !tgtCode) return null;
  return { model: "Xenova/nllb-200-distilled-600M", kind: "nllb", srcCode, tgtCode, download: "about 600 MB" };
}

const STOPWORDS: Record<string, string[]> = {
  en: ["the", "and", "of", "to", "in", "is", "that", "for", "with", "this", "was", "are", "on", "be", "as", "it", "you", "have"],
  de: ["der", "die", "und", "das", "ist", "nicht", "ein", "eine", "zu", "mit", "den", "von", "auf", "für", "sich", "auch", "dem", "wird"],
  es: ["el", "la", "de", "que", "y", "en", "los", "las", "un", "una", "por", "con", "para", "es", "del", "se", "su", "como"],
  fr: ["le", "la", "les", "de", "des", "et", "en", "un", "une", "est", "que", "pour", "dans", "du", "qui", "pas", "sur", "avec"],
  it: ["il", "di", "che", "la", "e", "un", "per", "in", "con", "non", "una", "sono", "del", "della", "le", "si", "da", "come"],
  pt: ["o", "de", "que", "e", "do", "da", "em", "um", "para", "com", "não", "uma", "os", "no", "se", "na", "por", "mais"],
  nl: ["de", "het", "een", "en", "van", "is", "dat", "op", "te", "in", "niet", "met", "voor", "zijn", "er", "aan", "ook", "als"],
  sv: ["och", "att", "det", "som", "en", "är", "på", "av", "för", "med", "till", "den", "har", "inte", "om", "ett", "de", "var"],
  da: ["og", "at", "det", "som", "en", "er", "på", "af", "for", "med", "til", "den", "har", "ikke", "om", "et", "de", "var"],
  fi: ["ja", "on", "ei", "että", "se", "oli", "hän", "mutta", "kun", "niin", "tai", "ovat", "joka", "myös", "sen", "ole"],
  id: ["yang", "dan", "di", "untuk", "dengan", "ini", "dari", "dalam", "tidak", "itu", "pada", "adalah", "akan", "juga", "atau"],
  pl: ["i", "w", "nie", "na", "się", "z", "to", "że", "do", "jest", "jak", "po", "ale", "co", "tak", "czy"],
  cs: ["a", "se", "na", "je", "že", "to", "v", "s", "z", "do", "pro", "jako", "ale", "byl", "tak", "které"],
  tr: ["ve", "bir", "bu", "için", "ile", "da", "de", "olarak", "çok", "daha", "gibi", "ne", "ama", "var", "olan"]
};

export function detectLanguage(text: string): string | null {
  const sample = text.slice(0, 4000);
  const counts = { cyrillic: 0, arabic: 0, hebrew: 0, devanagari: 0, bengali: 0, thai: 0, hangul: 0, kana: 0, han: 0, greek: 0, latin: 0 };
  for (const character of sample) {
    const code = character.codePointAt(0) ?? 0;
    if (code >= 0x0400 && code <= 0x04ff) counts.cyrillic += 1;
    else if (code >= 0x0600 && code <= 0x06ff) counts.arabic += 1;
    else if (code >= 0x0590 && code <= 0x05ff) counts.hebrew += 1;
    else if (code >= 0x0900 && code <= 0x097f) counts.devanagari += 1;
    else if (code >= 0x0980 && code <= 0x09ff) counts.bengali += 1;
    else if (code >= 0x0e00 && code <= 0x0e7f) counts.thai += 1;
    else if (code >= 0xac00 && code <= 0xd7af) counts.hangul += 1;
    else if ((code >= 0x3040 && code <= 0x30ff)) counts.kana += 1;
    else if (code >= 0x4e00 && code <= 0x9fff) counts.han += 1;
    else if (code >= 0x0370 && code <= 0x03ff) counts.greek += 1;
    else if ((code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a) || (code >= 0xc0 && code <= 0x24f)) counts.latin += 1;
  }
  const letters = Object.values(counts).reduce((sum, value) => sum + value, 0);
  if (letters < 8) return null;
  if (counts.kana > 0 && counts.kana + counts.han > letters * 0.15) return "ja";
  const scripts: [number, string][] = [
    [counts.hangul, "ko"],
    [counts.han, "zh"],
    [counts.thai, "th"],
    [counts.devanagari, "hi"],
    [counts.bengali, "bn"],
    [counts.hebrew, "he"],
    [counts.arabic, "ar"],
    [counts.greek, "el"],
    [counts.cyrillic, "ru"]
  ];
  const dominant = scripts.sort((a, b) => b[0] - a[0])[0];
  if (dominant[0] > letters * 0.4) {
    if (dominant[1] === "ru") return /[іїєґ]/i.test(sample) ? "uk" : "ru";
    return dominant[1];
  }
  const words = sample.toLowerCase().match(/[\p{L}']+/gu) ?? [];
  if (/[ăơưđạảấầẩẫậắằẳẵặẹẻẽếềểễệ]/i.test(sample) && /[ăơưđ]/i.test(sample)) return "vi";
  let best: { code: string; score: number } | null = null;
  for (const [code, list] of Object.entries(STOPWORDS)) {
    const set = new Set(list);
    const score = words.reduce((total, word) => total + (set.has(word) ? 1 : 0), 0);
    if (!best || score > best.score) best = { code, score };
  }
  return best && best.score >= 3 ? best.code : null;
}

export interface Language {
  code: string;
  name: string;
  pdfSafe: boolean;
  rtl?: boolean;
}

export const languages: Language[] = [
  { code: "en", name: "English", pdfSafe: true },
  { code: "de", name: "German", pdfSafe: true },
  { code: "es", name: "Spanish", pdfSafe: true },
  { code: "fr", name: "French", pdfSafe: true },
  { code: "it", name: "Italian", pdfSafe: true },
  { code: "pt", name: "Portuguese", pdfSafe: true },
  { code: "nl", name: "Dutch", pdfSafe: true },
  { code: "sv", name: "Swedish", pdfSafe: true },
  { code: "da", name: "Danish", pdfSafe: true },
  { code: "fi", name: "Finnish", pdfSafe: true },
  { code: "id", name: "Indonesian", pdfSafe: true },
  { code: "pl", name: "Polish", pdfSafe: false },
  { code: "cs", name: "Czech", pdfSafe: false },
  { code: "tr", name: "Turkish", pdfSafe: false },
  { code: "vi", name: "Vietnamese", pdfSafe: false },
  { code: "ru", name: "Russian", pdfSafe: false },
  { code: "uk", name: "Ukrainian", pdfSafe: false },
  { code: "el", name: "Greek", pdfSafe: false },
  { code: "ar", name: "Arabic", pdfSafe: false, rtl: true },
  { code: "he", name: "Hebrew", pdfSafe: false, rtl: true },
  { code: "hi", name: "Hindi", pdfSafe: false },
  { code: "bn", name: "Bengali", pdfSafe: false },
  { code: "th", name: "Thai", pdfSafe: false },
  { code: "zh", name: "Chinese", pdfSafe: false },
  { code: "ja", name: "Japanese", pdfSafe: false },
  { code: "ko", name: "Korean", pdfSafe: false }
];

export const sourceLanguageChoices = [
  { value: "auto", label: "Detect automatically" },
  ...languages.map(({ code, name }) => ({ value: code, label: name }))
];

export const targetLanguageChoices = languages.map(({ code, name }) => ({ value: code, label: name }));

export function findLanguage(code: string): Language | undefined {
  return languages.find((language) => language.code === code);
}

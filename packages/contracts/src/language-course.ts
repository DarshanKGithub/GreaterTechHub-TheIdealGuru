export const languageCourseOptions = {
  "general-english": { module: "english-language", label: "General English", pricePaise: 50_000, locale: "en-IN" },
  "home-english": { module: "english-language", label: "Home English", pricePaise: 100_000, locale: "en-IN" },
  "daily-english": { module: "english-language", label: "Daily English", pricePaise: 150_000, locale: "en-IN" },
  "business-english": { module: "english-language", label: "Business English", pricePaise: 200_000, locale: "en-IN" },
  german: { module: "foreign-languages", label: "German", pricePaise: 1_200_000, locale: "de-DE" },
  spanish: { module: "foreign-languages", label: "Spanish", pricePaise: 1_200_000, locale: "es-ES" },
  swedish: { module: "foreign-languages", label: "Swedish", pricePaise: 1_200_000, locale: "sv-SE" },
  maori: { module: "foreign-languages", label: "Māori", pricePaise: 1_200_000, locale: "mi-NZ" },
} as const;

export type LanguageCourseOption = keyof typeof languageCourseOptions;

export const isLanguageModule = (module: string) => module === "english-language" || module === "foreign-languages";

export const languageLessonLabels = { grammar: "Grammar", vocabulary: "Vocabulary", speaking: "Spoken practice" } as const;
export type LanguageLesson =
  | { skill: "grammar" | "vocabulary" }
  | { skill: "speaking"; prompt: string; modelPhrase: string };

export type LanguageProgress = { speakingExercises: number; completedSpeakingExercises: number };

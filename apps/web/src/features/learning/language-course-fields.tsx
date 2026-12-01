"use client";

import { languageCourseOptions, languageLessonLabels, type LanguageLesson } from "@tig/contracts";
import { useState } from "react";
import { fieldClass } from "@/components/account-ui";
import { rupees } from "@/features/membership/labels";

export function LanguageOptionField({ module }: { module: string }) {
  return (
    <label className="block text-sm font-medium">Language course option
      <select className={fieldClass} name="language-option" required key={module}>
        <option value="">Choose a language option</option>
        {Object.entries(languageCourseOptions).filter(([, option]) => option.module === module).map(([key, option]) =>
          <option key={key} value={key}>{option.label} · {rupees(option.pricePaise)}</option>)}
      </select>
    </label>
  );
}

export function languageLessonFromForm(fields: FormData, id: number): LanguageLesson {
  const skill = String(fields.get(`skill-${id}`) ?? "") as LanguageLesson["skill"];
  return skill === "speaking" ? {
    skill, prompt: String(fields.get(`prompt-${id}`) ?? ""), modelPhrase: String(fields.get(`model-${id}`) ?? ""),
  } : { skill };
}

export function LanguageLessonFields({ id, initialSkill }: { id: number; initialSkill: LanguageLesson["skill"] }) {
  const [skill, setSkill] = useState<LanguageLesson["skill"]>(initialSkill);
  return (
    <>
      <label className="block text-sm font-medium">Lesson skill
        <select className={fieldClass} name={`skill-${id}`} value={skill}
          onChange={(event) => setSkill(event.target.value as LanguageLesson["skill"])}>
          {Object.entries(languageLessonLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {skill === "speaking" && (
        <>
          <label className="block text-sm font-medium">Speaking prompt
            <textarea className={fieldClass} name={`prompt-${id}`} maxLength={1000} required rows={2} />
          </label>
          <label className="block text-sm font-medium">Model phrase
            <textarea className={fieldClass} name={`model-${id}`} maxLength={500} required rows={2} />
          </label>
        </>
      )}
    </>
  );
}

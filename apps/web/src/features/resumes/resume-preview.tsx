import { resumePresentation, type ResumeDraft } from "@tig/contracts";

export function ResumePreview({ draft }: { draft: ResumeDraft }) {
  const content = resumePresentation(draft);
  const classic = draft.template === "classic";
  return (
    <article className="min-h-[32rem] rounded-md border border-slate-200 bg-white p-5 text-sm break-words text-slate-800 shadow-sm sm:p-7"
      aria-label="Resume preview">
      <header className={classic ? "text-center" : "border-t-4 border-indigo-700 pt-3"}>
        <h2 className={classic ? "text-2xl font-semibold text-slate-950" : "text-3xl font-bold text-indigo-900"}>{content.name}</h2>
        {content.headline && <p className="mt-1 text-slate-700">{content.headline}</p>}
        {content.contact && <p className="mt-1 text-xs text-slate-600">{content.contact}</p>}
        {content.website && <p className="mt-1 text-xs text-indigo-700">{content.website}</p>}
      </header>
      {content.groups.map((group) => (
        <section className={`mt-4 space-y-2 ${classic ? "border-t border-slate-300 pt-2" : ""}`} key={group.title}>
          <h3 className={classic ? "font-bold text-slate-950" : "font-bold text-indigo-900"}>{group.title}</h3>
          {group.entries.map((entry, index) => (
            <div key={index} className="space-y-0.5">
              {entry.heading && <h4 className="font-semibold text-slate-950">{entry.heading}</h4>}
              {entry.details && <p className="text-xs text-slate-600">{entry.details}</p>}
              {entry.description && <p className="text-[0.8rem] leading-relaxed whitespace-pre-line">{entry.description}</p>}
              {entry.url && <p className="text-xs text-indigo-700">{entry.url}</p>}
            </div>
          ))}
        </section>
      ))}
    </article>
  );
}

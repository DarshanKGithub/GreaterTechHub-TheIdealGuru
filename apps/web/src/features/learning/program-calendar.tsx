import type { AcademicProgram } from "@tig/contracts";

const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });
const formatDay = (day: string) => date.format(new Date(`${day}T00:00:00Z`));

export const contestTime = (value: string) => new Intl.DateTimeFormat("en-IN", {
  year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
}).format(new Date(value));

export function ProgramCalendar({ program }: { program: AcademicProgram }) {
  return (
    <dl className="space-y-2 text-sm">
      <div><dt className="font-semibold">Academic session</dt><dd>{formatDay(program.startsOn)} to {formatDay(program.endsOn)}</dd></div>
      <div><dt className="font-semibold">Scheduled exam</dt><dd>{contestTime(program.examOpensAt)} to {contestTime(program.examClosesAt)}</dd></div>
      <div><dt className="font-semibold">Results release</dt><dd>{contestTime(program.resultsAt)}</dd></div>
      <div><dt className="font-semibold">Internship</dt><dd>{formatDay(program.internshipStartsOn)} to {formatDay(program.internshipEndsOn)}</dd></div>
    </dl>
  );
}

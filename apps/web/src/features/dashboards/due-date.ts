const dateOnly = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });

export function formatDueDate(value: string) {
  return dateOnly.format(new Date(value));
}

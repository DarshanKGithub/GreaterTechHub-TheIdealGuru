import { reportServices, type OperationsExport, type OperationsReport, type PaymentMode,
  type ReportPeriod, type ReportService, type ReportTotals } from "@tig/contracts";
import { db } from "../../db/database.js";
import { HttpError } from "../../http-error.js";

const dayMs = 86_400_000;
const utcDate = (milliseconds: number) => new Date(milliseconds).toISOString().slice(0, 10);
const services = Object.keys(reportServices) as ReportService[];
type EventTotals = Omit<ReportTotals, "netPaise">;
type OrderDay = EventTotals & { day: string; service: ReportService };

function emptyTotals(): ReportTotals {
  return { placed: 0, captured: 0, grossPaise: 0, refundedPaise: 0, netPaise: 0 };
}

function addTotals(target: ReportTotals, row: EventTotals) {
  target.placed += row.placed;
  target.captured += row.captured;
  target.grossPaise += row.grossPaise;
  target.refundedPaise += row.refundedPaise;
  target.netPaise = target.grossPaise - target.refundedPaise;
}

function summarize(rows: OrderDay[], start: number, end: number): ReportPeriod {
  const from = utcDate(start);
  const to = utcDate(end - dayMs);
  const totals = emptyTotals();
  const daily = new Map<string, ReportTotals>();
  const byService = new Map(services.map((service) => [service, emptyTotals()]));
  for (let day = start; day < end; day += dayMs) daily.set(utcDate(day), emptyTotals());
  for (const row of rows) {
    const date = daily.get(row.day);
    if (!date) continue;
    addTotals(date, row);
    const service = byService.get(row.service);
    if (service) addTotals(service, row);
    addTotals(totals, row);
  }
  return {
    from, to, totals,
    daily: [...daily].map(([day, values]) => ({ day, ...values })),
    services: [...byService].map(([service, values]) => ({ service, ...values })),
  };
}

export async function operationsReport(mode: PaymentMode, from?: string, to?: string): Promise<OperationsReport> {
  const now = new Date();
  const today = utcDate(now.getTime());
  const last = Date.parse(to ?? today);
  const start = from ? Date.parse(from) : last - 29 * dayMs;
  const end = last + dayMs;
  const duration = end - start;
  const earliest = Date.parse("2000-01-01");
  if (start < earliest || last > Date.parse(today) || duration < dayMs || duration > 90 * dayMs) {
    throw new HttpError(400, "INVALID_REPORT_PERIOD", "Choose up to 90 days between 1 January 2000 and today, with the start on or before the end.");
  }
  const previousStart = start - duration;
  const lower = new Date(previousStart);
  const upper = new Date(Math.min(end, now.getTime()));
  const rows = await db()<OrderDay[]>`
    SELECT to_char(event_day, 'YYYY-MM-DD') AS day, service, sum(placed)::bigint AS placed,
      sum(captured)::bigint AS captured, sum(gross_paise)::bigint AS gross_paise,
      sum(refunded_paise)::bigint AS refunded_paise
    FROM (
      SELECT (created_at AT TIME ZONE 'UTC')::date AS event_day, kind AS service,
        1 AS placed, 0 AS captured, 0::bigint AS gross_paise, 0::bigint AS refunded_paise
      FROM orders WHERE mode = ${mode} AND created_at >= ${lower} AND created_at < ${upper}
      UNION ALL
      SELECT (paid_at AT TIME ZONE 'UTC')::date, kind,
        0, 1, (pricing->>'totalPaise')::bigint, refunded_paise
      FROM orders WHERE mode = ${mode} AND paid_at >= ${lower} AND paid_at < ${upper}
    ) events
    GROUP BY event_day, service`;
  return {
    mode, generatedAt: now.toISOString(),
    current: summarize(rows, start, end), previous: summarize(rows, previousStart, start),
  };
}

export function operationsCsv(report: OperationsReport, view: OperationsExport): string {
  const rows: (string | number)[][] = [[
    "Period", "From UTC", "To UTC", "Payment mode", "Generated at UTC",
    view === "daily" ? "Day UTC" : "Service", "Orders placed", "Orders captured",
    "Gross captured paise", "Refunds against captured orders paise", "Net captured paise",
  ]];
  for (const name of ["current", "previous"] as const) {
    const period = report[name];
    for (const row of period[view]) {
      rows.push([
        name, period.from, period.to, report.mode, report.generatedAt,
        "day" in row ? row.day : reportServices[row.service], row.placed, row.captured,
        row.grossPaise, row.refundedPaise, row.netPaise,
      ]);
    }
  }
  // Export only fixed labels, normalized dates, modes and numeric aggregates.
  return rows.map((row) => row.join(",")).join("\r\n") + "\r\n";
}

"use client";

import { talentAcademicCategories, talentHuntTiers, type TalentAcademicCategory, type TalentRankings } from "@tig/contracts";
import { useEffect, useState } from "react";
import { fieldClass, linkClass, Notice } from "@/components/account-ui";
import { dashboardPanel } from "@/components/dashboard-ui";
import { accountGet, errorMessage } from "@/lib/auth-api";
import { coursePrice } from "./catalog";

export function TalentLeaderboard({ enrollmentId }: { enrollmentId: string }) {
  const [data, setData] = useState<TalentRankings>();
  const [error, setError] = useState("");
  const [revision, refresh] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState<TalentAcademicCategory>();

  useEffect(() => {
    let current = true;
    accountGet<TalentRankings>(`/enrollments/${enrollmentId}/talent-rankings`)
      .then((result) => { if (current) setData(result); })
      .catch((cause: unknown) => { if (current) setError(errorMessage(cause)); });
    return () => { current = false; };
  }, [enrollmentId, revision]);

  const category = selectedCategory ?? data?.entryCategory;
  const entries = category && data?.categoryBoards ? data.categoryBoards[category] : data?.entries;
  const level = data?.tier && talentHuntTiers[data.tier].label;
  return (
    <section className={`${dashboardPanel} space-y-3`} aria-labelledby="talent-rankings">
      <h2 id="talent-rankings" className="text-xl font-semibold">Rankings</h2>
      {error && <Notice error message={error} />}
      {!data && !error && <p role="status">Loading rankings…</p>}
      {data && <p>Your entry code <strong className="break-all">{data.entryCode}</strong></p>}
      {data?.released ? (
        <>
          {data.ownResult && <p>Your rank <strong>{data.ownResult.rank}</strong> · {data.ownResult.scorePercent}%
            {data.entryCategory && ` · ${talentAcademicCategories[data.entryCategory]}`}
            {data.ownResult.prizePaise && ` · Prize ${coursePrice(data.ownResult.prizePaise)}`}
            {data.ownResult.prizePending && " · Prize pending tie review"}
          </p>}
          {data.categoryBoards && (
            <>
              <p>{level} level · Prizes are based on current standings. Staff review ties before confirming prizes.</p>
              <label className="block max-w-sm text-sm font-medium">Ranking category
                <select className={fieldClass} value={category} onChange={(event) => setSelectedCategory(event.target.value as TalentAcademicCategory)}>
                  {Object.entries(talentAcademicCategories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
            </>
          )}
          {!entries?.length ? <p>There are no ranked results for {category ? talentAcademicCategories[category] : "this competition"}.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">{category ? `${level} level rankings for ${talentAcademicCategories[category]}` : "Top Talent Hunt entries"}. Equal scores share a rank.</caption>
                <thead><tr className="border-b border-slate-200">
                  <th className="py-2 pr-3" scope="col">Rank</th><th className="py-2 pr-3" scope="col">Entry code</th><th className="py-2" scope="col">Score</th>
                  {data.categoryBoards && <th className="py-2 pl-3" scope="col">Prize</th>}
                </tr></thead>
                <tbody>{entries.map((entry) => (
                  <tr className="border-b border-slate-100" key={entry.entryCode}>
                    <td className="py-2 pr-3">{entry.rank}</td>
                    <td className="py-2 pr-3">{entry.entryCode}{entry.entryCode === data.entryCode && " (you)"}</td>
                    <td className="py-2">{entry.scorePercent}%</td>
                    {data.categoryBoards && (
                      <td className="py-2 pl-3">
                        {entry.prizePaise ? coursePrice(entry.prizePaise) : entry.prizePending ? "Pending tie review" : "—"}
                      </td>
                    )}
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </>
      ) : data && <p>Rankings are released after the exam closes.</p>}
      <button className={linkClass} type="button" onClick={() => {
        setError("");
        refresh((value) => value + 1);
      }}>Refresh rankings</button>
    </section>
  );
}

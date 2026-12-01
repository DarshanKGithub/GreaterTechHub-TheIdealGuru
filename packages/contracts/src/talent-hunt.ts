export const talentHuntTiers = {
  school: { label: "School", pricePaise: 40_000, locationLabel: "School", prizesPaise: [2_100_000, 1_500_000, 1_100_000] },
  district: { label: "District", pricePaise: 80_000, locationLabel: "District", prizesPaise: [3_100_000, 2_500_000, 2_100_000] },
  state: { label: "State", pricePaise: 100_000, locationLabel: "State", prizesPaise: [5_100_000, 4_100_000, 3_100_000] },
  national: { label: "National", pricePaise: 150_000, locationLabel: null, prizesPaise: [10_000_000, 8_100_000, 7_100_000] },
} as const;

export const talentAcademicCategories = {
  "grade-8": "Class 8",
  "grade-9": "Class 9",
  "grade-10": "Class 10",
  "grade-11": "Class 11",
  "grade-12": "Class 12",
  "undergraduate-1": "Undergraduate year 1",
  "undergraduate-2": "Undergraduate year 2",
  "undergraduate-3": "Undergraduate year 3",
  "undergraduate-4": "Undergraduate year 4",
  "postgraduate-1": "Postgraduate year 1",
  "postgraduate-2": "Postgraduate year 2",
} as const;

export type TalentAcademicCategory = keyof typeof talentAcademicCategories;
export type TalentHuntTier = keyof typeof talentHuntTiers;
export type TalentHuntSchedule = {
  tier: TalentHuntTier;
  location: string | null;
  opensAt: string;
  closesAt: string;
};
export type TalentHunt = TalentHuntSchedule & { minimumGrade?: number; maximumGrade?: number };
export type TalentEntry = ({ category: TalentAcademicCategory } | { grade: number }) & { location?: string };
export type TalentRank = {
  entryCode: string;
  rank: number;
  scorePercent: number;
  prizePaise?: number;
  prizePending?: boolean;
};
export type TalentRankings = {
  released: boolean;
  entryCode: string;
  entries: TalentRank[];
  ownResult?: TalentRank;
  tier?: TalentHuntTier;
  entryCategory?: TalentAcademicCategory;
  categoryBoards?: Record<TalentAcademicCategory, TalentRank[]>;
};

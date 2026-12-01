export const coachingCategoryLabels = {
  upsc: "UPSC",
  ssc: "SSC",
  "state-psc": "State PSC",
  clat: "CLAT",
  "iit-jee": "IIT-JEE",
  neet: "NEET",
  "net-jrf": "NET/JRF",
  si: "SI",
  constable: "Constable",
} as const;

export type CoachingCategory = keyof typeof coachingCategoryLabels;

export type CoachingProgress = {
  mockTests: number;
  attemptedMockTests: number;
  passedMockTests: number;
};

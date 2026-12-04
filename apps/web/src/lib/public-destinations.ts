import { learningModuleLabels, serviceDefinition, type ServiceKind } from "@tig/contracts";

const careerLinks = [
  ["Career counselling", "/career-counselling"],
  ["Internships", "/internships"],
  ["Job information", "/job-information"],
  ["Job application packages", "/job-applications"],
] as const;

const admissionLinks = [
  ["Study in India", "/study-in-india"],
  ["Study abroad", "/study-abroad"],
  ["Education visa", "/education-visa"],
] as const;

export const publicDestinations = [
  {
    id: "learning",
    label: "Learn",
    links: [
      ["All courses", "/learning"],
      ["English Language", "/learning?subject=english-language"],
      ["Certified Courses", "/learning?subject=certified-courses"],
      ["Talent Hunt", "/learning?subject=talent-hunt"],
    ],
  },
  {
    id: "careers",
    label: "Careers",
    links: careerLinks,
  },
  {
    id: "admissions",
    label: "Student Services",
    links: admissionLinks,
  },
] as const;

const serviceLink = (kind: ServiceKind) => [serviceDefinition(kind).title, `/services/${kind}`] as const;

export const publicServiceGroups = [
  {
    id: "learning",
    label: "Learning and exams",
    links: Object.entries(learningModuleLabels).map(([kind, label]) => [label, `/learning?subject=${kind}`] as const),
  },
  { id: "careers", label: "Careers", links: careerLinks },
  { id: "admissions", label: "Admissions", links: admissionLinks },
  {
    id: "wellness",
    label: "Health and wellness",
    links: [
      serviceLink("medical-counselling"), serviceLink("yoga-and-meditation"),
      serviceLink("healing-and-mental-health"), serviceLink("hospitals"),
    ],
  },
  { id: "events-and-travel", label: "Events and travel", links: [serviceLink("events"), serviceLink("travel"), serviceLink("hotels")] },
  {
    id: "shopping-and-offers",
    label: "Loans, shopping and offers",
    links: [serviceLink("bank-loans"), serviceLink("product-selling"), ["Offers", "/services/offers"]],
  },
] as const;

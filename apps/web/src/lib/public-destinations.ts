export const publicDestinations = [
  {
    id: "learning",
    label: "Learn",
    title: "Build your skills",
    description: "Find language courses, exam preparation, and certified programs.",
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
    title: "Plan your career",
    description: "Talk through your options, find an internship, or explore job listings.",
    links: [
      ["Career counselling", "/career-counselling"],
      ["Internships", "/internships"],
      ["Job information", "/job-information"],
      ["Job application packages", "/job-applications"],
    ],
  },
  {
    id: "admissions",
    label: "Student Services",
    title: "Navigate admissions",
    description: "Compare study destinations and find guidance on admissions and visas.",
    links: [
      ["Study in India", "/study-in-india"],
      ["Study abroad", "/study-abroad"],
      ["Education visa", "/education-visa"],
      ["More services", "/services"],
      ["Offers", "/services/offers"],
    ],
  },
] as const;

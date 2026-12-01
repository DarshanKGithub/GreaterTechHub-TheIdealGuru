type SampleQuestion = [prompt: string, correctOption: string | number, ...distractors: (string | number)[]];

const schoolReading: SampleQuestion[] = [
  ["What is the plural of child?", "children", "childs", "childes", "childrens"],
  ["Which word means almost the same as rapid?", "quick", "quiet", "late", "heavy"],
  ["Complete the sentence: The students ___ in the library yesterday.", "were", "was", "are", "is"],
  ["In “I carried an umbrella because rain was forecast,” what explains the action?", "Rain was expected.", "It was already dark.", "The umbrella was new.", "The speaker was indoors."],
  ["Which of these is a mammal?", "Dolphin", "Octopus", "Trout", "Crocodile"],
  ["Which organ pumps blood through the body?", "Heart", "Lungs", "Stomach", "Kidneys"],
  ["Which part of a plant usually absorbs water from the soil?", "Roots", "Petals", "Fruit", "Seeds"],
  ["What is the change from liquid water to water vapour called?", "Evaporation", "Freezing", "Condensation", "Melting"],
  ["Which instrument measures temperature?", "Thermometer", "Barometer", "Ruler", "Compass"],
  ["How many sides does a hexagon have?", 6, 5, 7, 8],
  ["Which unit is best for measuring the length of a school corridor?", "Metre", "Litre", "Gram", "Minute"],
  ["Which number is the only even prime?", 2, 4, 6, 8],
  ["Which fraction is equal to one half?", "3/6", "2/5", "2/3", "4/6"],
  ["Earth makes one complete rotation on its axis in approximately how long?", "24 hours", "7 days", "30 days", "365 days"],
];

const collegeReasoning: SampleQuestion[] = [
  ["Every mentor is trained. Priya is a mentor. Which conclusion follows?", "Priya is trained.", "Every trained person is a mentor.", "Priya trains every mentor.", "Only Priya is trained."],
  ["A report says enrolment rose after a campaign. What would best support a claim that the campaign caused the increase?", "A comparison with similar groups that did not receive the campaign.", "A larger font for the headline.", "A list of enrolments from the same group alone.", "The campaign organiser’s opinion."],
  ["Which word best fits: The researchers repeated the measurement to ___ the original result.", "verify", "conceal", "omit", "predict"],
  ["What does it mean to paraphrase a source?", "Present its meaning in your own words and cite it.", "Copy it word for word without attribution.", "Replace its conclusion with your opinion.", "List the title and omit its meaning."],
  ["Which spreadsheet formula adds cells A1 through A5?", "=SUM(A1:A5)", "=ADD(A1-A5)", "=AVERAGE(A1:A5)", "=COUNT(A1:A5)"],
  ["Which measure of centre is least affected by one extremely large value?", "Median", "Arithmetic mean", "Sum", "Maximum"],
  ["Which chart best shows how monthly attendance changes over a year?", "Line chart", "Single pie chart", "Single-value gauge", "Word cloud"],
  ["What is the independent variable in an experiment?", "The factor the researcher deliberately changes.", "The outcome the researcher measures.", "Every condition kept constant.", "An error found after the study."],
  ["Which option is an example of primary research?", "Interviewing participants for a study you are conducting.", "Reading a published review.", "Quoting another team's interview results.", "Summarising a textbook chapter."],
  ["A score is at the 75th percentile. What does this typically indicate?", "About 75% of scores are at or below it.", "The test had exactly 75 questions.", "The person answered 75% correctly.", "Exactly 75 people took the test."],
  ["In a file named results.csv, what does CSV stand for?", "Comma-separated values", "Coded spreadsheet version", "Column-selected variables", "Combined statistical values"],
  ["Which source best supports a claim about the methods used in a published experiment?", "The methods section of the original research paper.", "A social media reaction to the experiment.", "A dictionary entry about experiments.", "An advertisement for laboratory equipment."],
  ["A dataset records students twice because two files were merged. What should you check before counting distinct students?", "Whether both rows share the same student identifier.", "Whether file names are the same length.", "Whether both files use the same font.", "Whether the rows contain only numbers."],
  ["What does a negative correlation describe?", "As one variable increases, the other tends to decrease.", "Both variables always increase together.", "One variable necessarily causes the other.", "Both variables have negative numbers only."],
];

function numeric(prompt: string, correct: number, step: number): SampleQuestion {
  return [prompt, correct, correct - step, correct + step, correct + 2 * step];
}

const schoolMath = Array.from({ length: 6 }, (_, index) => {
  const n = index + 4;
  return [
    numeric(`How many pencils are in ${n} packs of ${n + 2} pencils each?`, n * (n + 2), n),
    numeric(`A rectangle is ${n + 4} cm long and ${n} cm wide. What is its perimeter in centimetres?`, 4 * n + 8, 4),
    numeric(`How many minutes are in ${n} hours and 15 minutes?`, 60 * n + 15, 15),
    numeric(`What is one quarter of ${8 * n}?`, 2 * n, 2),
    numeric(`A shop has ${10 * n} notebooks and sells ${3 * n}. How many remain?`, 7 * n, n),
    numeric(`Find the next term: ${n}, ${n + 3}, ${n + 6}, ${n + 9}, …`, n + 12, 2),
  ];
}).flat();

const collegeMath = Array.from({ length: 6 }, (_, index) => {
  const n = index + 4;
  return [
    numeric(`A ${n * 100} rupee purchase is discounted by 15%. What is the new price in rupees?`, n * 85, 5 * n),
    numeric(`Solve 3x + ${n} = ${7 * n}. What is x?`, 2 * n, n),
    numeric(`The ratio of online to offline submissions is 3:5. If there are ${8 * n} submissions in total, how many are online?`, 3 * n, n),
    numeric(`Find the arithmetic mean of ${n}, ${n + 4}, ${n + 8}, and ${n + 12}.`, n + 6, 2),
    numeric(`A car covers ${48 * n} km in ${n} hours. What is its average speed in kilometres per hour if the same distance is covered in ${n * 2} hours?`, 24, n),
    numeric(`In how many ways can a committee of two be chosen from ${n} people, if order does not matter?`, n * (n - 1) / 2, 2),
  ];
}).flat();

function questions(content: SampleQuestion[]) {
  const optionIds = ["a", "b", "c", "d"];
  return content.map(([prompt, correct, ...distractors], questionIndex) => {
    const offset = (questionIndex * 11 + Math.floor(questionIndex / 4)) % optionIds.length;
    const choices = [correct, ...distractors];
    return {
      id: `q${questionIndex + 1}`, prompt, correctOptionId: optionIds[offset],
      options: optionIds.map((id, index) => ({
        id, text: String(choices[(index + optionIds.length - offset) % optionIds.length]),
      })),
    };
  });
}

export const demoMembershipBank = [
  { category: "school", version: 1, durationMinutes: 45, questions: questions([...schoolReading, ...schoolMath]) },
  { category: "college", version: 1, durationMinutes: 45, questions: questions([...collegeReasoning, ...collegeMath]) },
];

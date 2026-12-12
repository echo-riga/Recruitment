import { Candidate } from "./model";
const names = [
  ["Isabella", "Reyes"],
  ["Miguel", "Santos"],
  ["Sofia", "Cruz"],
  ["Gabriel", "Garcia"],
  ["Andrea", "Mendoza"],
  ["Daniel", "Torres"],
  ["Camille", "Ramos"],
  ["Rafael", "Flores"],
  ["Bianca", "Aquino"],
  ["Joshua", "Castillo"],
  ["Nicole", "Bautista"],
  ["Enzo", "Navarro"],
  ["Alyssa", "Villanueva"],
  ["Marco", "Lim"],
  ["Patricia", "Tan"],
  ["Luis", "Rivera"],
  ["Angela", "Diaz"],
  ["Carlo", "Gonzales"],
  ["Jasmine", "Lopez"],
  ["Paolo", "Hernandez"],
  ["Bea", "Soriano"],
  ["Adrian", "Valdez"],
  ["Clara", "Pascual"],
  ["Elijah", "Francisco"],
];
export const sampleCandidates: Candidate[] = names.map(
  ([firstName, lastName], i) => ({
    id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
    firstName,
    lastName,
    email: `sample${i + 1}@example.com`,
    phone: "",
    birthDate: `${1990 + (i % 12)}-${String((i % 12) + 1).padStart(2, "0")}-15`,
    age: null,
    degree: [
      "Business Administration",
      "Information Technology",
      "Accountancy",
      "Psychology",
      "Communication",
      "Financial Management",
    ][i % 6],
    residence: [
      "Pasig",
      "Quezon City",
      "Makati",
      "Taguig",
      "Mandaluyong",
      "Manila",
    ][i % 6],
    employment: ["Makati", "Pasig", "Taguig", "Quezon City"][i % 4],
    exam: i % 7 === 0 ? "Unknown" : i % 5 === 0 ? "Failed" : "Passed",
    debriefing: i % 7 === 0 ? "Unknown" : i % 3 === 0 ? "No" : "Yes",
    status:
      i % 5 === 0
        ? "Did Not Push Through"
        : i % 3 === 0
          ? "In Progress"
          : "Licensed",
    notes: "Synthetic demonstration record.",
    updatedAt: "2026-12-01T08:00:00.000Z",
  }),
);

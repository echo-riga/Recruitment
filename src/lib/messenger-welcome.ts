export type FacebookPage = "facebook" | "inquiry";
export const pageLabels = {
  facebook: "Recruitment",
  inquiry: "Insurance plans",
};
export const welcomeGreeting = {
  facebook:
    "Hi! Welcome to RDFS, your trusted career partner. How can we assist you today?",
  inquiry:
    "Hi! Welcome to RDFS, your trusted financial advisor. How can we assist you today?",
};
export const advisorLabel = "Talk to an advisor";
const advisor = {
  question: "I want to talk to an advisor",
  payload: advisorLabel,
};
export const starters = {
  facebook: [
    {
      question: "I want to apply as a financial advisor",
      payload: "Apply as an FA",
    },
    advisor,
  ],
  inquiry: [
    {
      question: "I want to get an insurance plan",
      payload: "Get a plan",
    },
    {
      question: "I want to inquire about insurance plans",
      payload: "Inquire about plans",
    },
    advisor,
  ],
};

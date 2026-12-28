export type FacebookPage = "facebook" | "inquiry";
export const pageLabels = {
  facebook: "Recruitment",
  inquiry: "Insurance plans",
};
export const welcomeGreeting =
  "Hi! 👋 Welcome to RDFS. How can we help you today?";
export const advisorLabel = "Talk to an advisor";
const advisor = {
  question: "I want to talk to an advisor",
  payload: advisorLabel,
};
export const starters = {
  facebook: [
    {
      question: "How do I apply to be a financial advisor?",
      payload: "How to apply for FA",
    },
    advisor,
  ],
  inquiry: [
    {
      question: "How can I inquire about insurance plans?",
      payload: "Inquire about plans",
    },
    advisor,
  ],
};

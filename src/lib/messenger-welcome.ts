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
      question: "How do I become a financial advisor?",
      payload: "How do I become a financial advisor?",
    },
    advisor,
  ],
  inquiry: [
    {
      question: "Can I get an insurance quote?",
      payload: "I want to get a quote",
    },
    advisor,
  ],
};

// Product list from https://agnesmatienzo.vercel.app/#plans.
// Keep benefits descriptive. Only the advisor supplies personal quotes.
type Plan = { name: string; match: RegExp; details: string; linked?: boolean };
const groups: { title: string; match: RegExp; plans: Plan[] }[] = [
  {
    title: "Life and accident",
    match: /\b(life(?! uk)|family|pamilya|accident|term|protection)\b/,
    plans: [
      {
        name: "PRULove for Life",
        match: /love for life/,
        details:
          "Whole-life protection with payment terms of 5, 10, 15 or 20 years. Dividends may be paid but are not guaranteed.",
      },
      {
        name: "PRULife Your Term",
        match: /your term/,
        details:
          "Renewable term life insurance. It provides a death benefit during the covered term and has optional add-ons.",
      },
      {
        name: "PRU Personal Accident",
        match: /personal accident/,
        details:
          "Accident protection. An advisor can confirm which injuries are covered and whether this is offered as an add-on.",
      },
    ],
  },
  {
    title: "Health",
    match: /\b(health|hospital\w*|cancer|illness|sakit|ospital|medical)\b/,
    plans: [
      {
        name: "PRUCare Cancer Protect",
        match: /cancer protect/,
        details:
          "Covers eligible early- and late-stage cancer diagnoses. An early payout reduces the remaining late-stage benefit.",
      },
      {
        name: "PRUHealth FamLove",
        match: /fam ?love/,
        details:
          "Renewable critical illness coverage that can be shared with eligible family members.",
      },
      {
        name: "PRUShield",
        match: /\bshield\b/,
        details:
          "Renewable yearly. It pays daily cash for covered hospital stays due to illness or injury and includes a death benefit.",
      },
      {
        name: "PRUWellness",
        match: /\bwellness\b/,
        details:
          "Hospital cash coverage with benefits for eligible surgery, intensive care and specified serious illnesses.",
      },
      {
        name: "PRUHealth Prime",
        match: /\bhealth ?prime\b/,
        details:
          "Combines investment-linked life insurance with early- and late-stage cancer benefits and hospital coverage.",
        linked: true,
      },
    ],
  },
  {
    title: "Income and savings",
    match: /\b(income|savings?|retire\w*|pension|estate|ipon|payouts?)\b/,
    plans: [
      {
        name: "PRULifetime Income",
        match: /\blife ?time income\b/,
        details:
          "Pay for 5 or 10 years. Starting at the end of policy year 6, annual payouts equal 5% of the sum assured while the insured is alive, until maturity. The death benefit is 200% of the sum assured, subject to policy terms.",
      },
      {
        name: "PRUSteady Income",
        match: /\bsteady income\b/,
        details:
          "A 20-year plan. Annual payouts of 10% of the sum assured start at the end of year 11. The maturity benefit is 100% of the sum assured.",
      },
      {
        name: "PRUWealth 10 Flex Elite",
        match: /\bwealth 10 flex elite\b/,
        details:
          "Pay for two years. Annual payouts start in year 3, with a maturity benefit after 10 years if the insured is living.",
      },
    ],
  },
  {
    title: "Investment-linked",
    match: /\b(vul|invest\w*|funds?|link|wealth)\b/,
    plans: [
      {
        name: "PRULink Assurance Account Plus",
        match: /assurance account|paap/,
        details:
          "Regular payments fund life coverage and investments. Optional benefits can expand coverage.",
      },
      {
        name: "PRULink Elite Protector",
        match: /elite protector/,
        details:
          "Life insurance with investment funds and a choice of 5, 7, 10 or 15 years of payments.",
      },
      {
        name: "PRULink Exact Protector",
        match: /exact protector/,
        details:
          "Pay for 5, 7, 10 or 15 years. You can add optional benefits and withdraw fund value without surrender charges.",
      },
      {
        name: "PRULink Investor Account Plus",
        match: /investor account|piap/,
        details:
          "One payment provides life insurance and access to investment funds for diversification.",
      },
      {
        name: "PRUMillionaire",
        match: /millionaire/,
        details:
          "Single-payment life insurance with investment funds. Top-ups and fund switching are available.",
      },
      {
        name: "PRUMillion Protect",
        match: /million protect/,
        details:
          "Investment-linked life coverage paid over two years, with a possible loyalty bonus for eligible policies.",
      },
    ].map((plan) => ({ ...plan, linked: true })),
  },
];

const all = groups.flatMap((group) => group.plans);
function planLabel(plan: Plan) {
  return plan.name
    .replace(/^PRU\s?/, "")
    .replace("Link Assurance Account Plus", "Assurance Account")
    .replace("Link Investor Account Plus", "Investor Account");
}
export const planLabels = all.map(planLabel);
export const planNames = all.map((p) => p.name);
export const browse = "View plans";
export function planInfo(input: string, previous?: string, direct = false) {
  const query = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\bpru\s*/g, "")
    .trim();
  const matches = all.filter((p) => p.match.test(query));
  const selected = all.find((p) => p.name === previous);
  const price =
    /\b(price|cost|magkano|how much|monthly|premium\w*|quote|presyo|bayad|eligib\w*|qualify)\b/.test(
      query,
    );
  const education = /\b(education\w*|college|tuition|school|pag aaral)\b/.test(
    query,
  );
  const group =
    groups.find((g) => g.title === "Health" && g.match.test(query)) ??
    groups.find((g) => g.match.test(query));
  const specific =
    /\b(?:plans?|insurance|coverage|cover|quote|policy|policies|vul|insured|pag aaral|retirement)\b/.test(
      query,
    ) || /\bpru(?!\s*life uk\b)/i.test(input);
  const asksForPlan =
    /\b(?:do (?:you|u) (?:have|offer)|is there|may(?:roon)?|meron|looking for|interested in)\b/.test(
      query,
    );
  if (
    direct &&
    !matches.length &&
    !specific &&
    !(
      selected &&
      (price ||
        /\b(benefits?|details?|payouts?|years?|more|explain)\b/.test(query))
    ) &&
    !(asksForPlan && (education || group))
  )
    return;
  const unknown =
    !matches.length &&
    !education &&
    !group &&
    (/\b(?:plans?|insurance|coverage|policy) (?:for|called|named|para sa)\s+(?!me\b|you\b|us\b)/.test(
      query,
    ) ||
      /\bpru\s*(?!life uk\b)[a-z]+/i.test(input) ||
      (asksForPlan &&
        /\b\w+ (?:insurance|plan)\b/.test(query) &&
        !/\b(?:a|an|any|the|your|available|other|what|which|ng|na|mga|bang|kayong|po|ba|uk) (?:insurance|plan)\b/.test(
          query,
        )));
  const unrelated =
    /\b(?:pets?|car|auto|motorcycle|travel|dental|dog|cat|home|fire|vehicle|gadget)\b/.test(
      query,
    );
  if (unknown || unrelated)
    return {
      unlisted: true,
      inquiry: input,
      text: "I couldn't find that on our current list of plans. Would you like me to ask an advisor to check for you?",
    };
  const list =
    /\b(plans?|available|options|choices|list|unsure|not sure|meron|mayroon|insurance|mga|products?|ano|offers?)\b/.test(
      query,
    );
  if (
    !matches.length &&
    selected &&
    (price ||
      /\b(benefits?|details?|coverage|payouts?|pay|payment|years?|more|explain)\b/.test(
        query,
      )) &&
    !education &&
    !/\b(other|another|different)\b/.test(query)
  )
    matches.push(selected);
  if (matches.length) {
    const followUp =
      selected && matches.length === 1 && selected === matches[0];
    const plans = matches.slice(0, 3);
    const names = plans.map((p) => p.name).join(" and ");
    const summary =
      plans.length === 1
        ? (price
            ? "For " + names + ", an advisor can prepare a personal quote."
            : followUp
              ? "Here is how " + names + " works."
              : "Yes, we offer " + names + ".") +
          (followUp && price ? "" : " " + plans[0].details)
        : "We offer these plans.\n\n" +
          plans.map((p) => p.name + "\n" + p.details).join("\n\n");
    const risk = plans.some((p) => p.linked)
      ? "\n\nInvestment values can rise or fall. Returns are not guaranteed."
      : "";
    return {
      text: summary + risk,
      selected: plans.length === 1 ? names : undefined,
      inquiry:
        query && names.toLowerCase().endsWith(query)
          ? names
          : names + " - " + input,
    };
  }
  if (
    price ||
    education ||
    group ||
    list ||
    /^(details|tell me more|ano pa|not sure)$/.test(query)
  ) {
    const options = education
      ? all.filter((p) =>
          /Lifetime Income|Steady Income|Elite Protector|Exact Protector/.test(
            p.name,
          ),
        )
      : group?.title === "Investment-linked"
        ? all.filter((p) => p.linked)
        : group?.title === "Health" && query.includes("cancer")
          ? group.plans.filter((p) => /Cancer|Prime/.test(p.name))
          : group?.plans;
    const body = options
      ? options.map((p) => "- " + p.name + " - " + p.details).join("\n")
      : groups
          .map((g) => g.title + "\n" + g.plans.map((p) => p.name).join(", "))
          .join("\n\n");
    const risk = options?.some((p) => p.linked)
      ? "\n\nInvestment returns are not guaranteed."
      : "";
    return {
      text:
        (price
          ? "An advisor can prepare a personal quote once you choose a plan.\n\n"
          : "") +
        (education
          ? "We have plans you can explore for future school expenses."
          : options
            ? "Yes, we have a few options you can look at."
            : "Yes, we offer several Pru Life UK plans.") +
        "\n\n" +
        body +
        risk +
        "\n\nhttps://agnesmatienzo.vercel.app/#plans\n\nWhich plan would you like to know more about?",
      options: options ? options.map(planLabel) : groups.map((g) => g.title),
      inquiry: undefined,
    };
  }
}

export const planTopics = [
  "Traditional plans",
  "Investment-linked or VUL plans",
  "Insurance with payouts",
];

export function facebookCatalog(topic?: string) {
  const sections = groups.flatMap(({ title, plans }) => {
    const subset = plans.filter((plan) =>
      topic === planTopics[0]
        ? !plan.linked
        : topic === planTopics[1]
          ? plan.linked
          : topic === planTopics[2]
            ? title === "Income and savings"
            : true,
    );
    return subset.length
      ? [title + "\n" + subset.map((p) => "• " + p.name).join("\n")]
      : [];
  });
  return [
    topic || "Yes, we offer several Pru Life UK plans.",
    ...sections,
    "Others: Please specify __________",
    "You may also explore our available plans here:",
    "https://agnesmatienzo.vercel.app/#plans",
    "Which plan would you like to know more about?",
  ].join("\n\n");
}

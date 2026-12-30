export const sources = {
  website: "Website",
  gmail: "Gmail",
  facebook: "Messenger",
  directory: "Directory",
} as const;
export const roles = {
  candidate: "Candidate",
  client: "Client",
  applicant: "Applicant",
  lead: "Potential client",
  general: "General inquiry",
} as const;
export type Source = keyof typeof sources;
export type Role = keyof typeof roles;
export type Entry = {
  id: string;
  profile: string;
  name: string;
  email: string;
  phone: string;
  role: Role;
  source: Source;
  first: string;
  last: string;
  channel: Source;
  sender: string;
  threadId?: string;
};
export type Person = {
  id: string;
  name: string;
  emails: string[];
  phones: string[];
  roles: Role[];
  source: Source;
  first: string;
  last: string;
  matches: number;
  photo?: string;
};
export type EventRow = {
  id: string;
  at: string;
  title: string;
  body: string;
  channel?: Source;
  page?: string;
  subject?: string;
  sender?: string;
};
export type Detail = {
  person: Person;
  suggestions: Person[];
  timeline: EventRow[];
};
export type Metrics = {
  monthly: number;
  potential: number;
  converted: number;
  sources: Record<Source, number>;
};

function digits(s: string) {
  return s.replace(/\D/g, "").replace(/^63(?=9\d{9}$)/, "0");
}
function keys(person: Person) {
  return [
    ...person.emails
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s.includes("@")),
    ...person.phones.map(digits).filter((s) => s.length >= 7),
  ];
}

// Only persisted links group people. Form addresses and phones can be shared or mistyped.
export function directory(entries: Entry[]) {
  const records = new Map<string, Entry[]>();
  for (const e of entries) {
    const group = records.get(e.profile) ?? [];
    group.push(e);
    records.set(e.profile, group);
  }
  const index = new Map<string, Set<string>>();
  const people = new Map<string, Person>();
  for (const [id, group] of records) {
    group.sort(
      (a, b) =>
        Number(b.channel === "directory") - Number(a.channel === "directory") ||
        b.last.localeCompare(a.last),
    );
    const collect = (key: "email" | "phone" | "role") => [
      ...new Set(group.map((e) => e[key]).filter(Boolean)),
    ];
    const e = group[0];
    const emails = collect("email"),
      phones = collect("phone");
    const person: Person = {
      id,
      name:
        group.find((r) => r.name)?.name ||
        emails[0] ||
        (e.sender ? "Messenger · " + e.sender : "Name pending"),
      emails,
      phones,
      roles: collect("role") as Role[],
      source: e.source,
      first: e.first,
      last: group.reduce((v, r) => (r.last > v ? r.last : v), e.last),
      matches: 0,
    };
    if (person.roles.includes("candidate"))
      person.roles = person.roles.filter((r) => r !== "applicant");
    if (person.roles.includes("client"))
      person.roles = person.roles.filter((r) => r !== "lead");
    people.set(id, person);
    for (const k of keys(person)) {
      const set = index.get(k) ?? new Set();
      set.add(id);
      index.set(k, set);
    }
  }
  function matches(p: Person) {
    const ids = new Set(keys(p).flatMap((k) => [...(index.get(k) ?? [])]));
    ids.delete(p.id);
    return [...ids].map((id) => people.get(id)!);
  }
  for (const p of people.values()) p.matches = matches(p).length;
  const list = [...people.values()].sort(
    (a, b) => b.last.localeCompare(a.last) || a.id.localeCompare(b.id),
  );
  return { list, matches, people, records };
}
export function findPeople(list: Person[], search: string) {
  const q = search.trim().toLowerCase(),
    num = digits(q);
  return list.filter(
    (p) =>
      [p.name, ...p.emails, ...p.phones].some((s) =>
        s.toLowerCase().includes(q),
      ) ||
      (!!num && p.phones.some((phone) => digits(phone).includes(num))),
  );
}

export type JobType = "werkstudent" | "internship" | "thesis";
export type Field = "ai" | "data" | "software" | "hardware" | "media" | "business" | "other";

export interface JobLink {
  source: string;
  url: string;
}

export interface Job {
  id: string;
  title: string;
  company: string;
  location: string;
  remote: boolean;
  type: JobType;
  types: JobType[];
  fields: Field[];
  englishFriendly: boolean;
  postedAt: string | null;
  deadline: string | null;
  firstSeen: string;
  lastSeen: string;
  links: JobLink[];
  snippet: string;
  // Only when the posting states them; null otherwise. A single value has min === max,
  // "max. 20 h" has only hoursMax, "mind. 10 h" only hoursMin.
  hoursMin?: number | null;
  hoursMax?: number | null;
  payAmount?: number | null; // EUR, as stated
  payUnit?: "hour" | "month" | null;
  germanLevel?: GermanLevel | null; // as the posting states it; null = not stated
  skills?: string[]; // named in the full posting (fetcher/terms.py SKILLS); missing in data saved before skills
  city?: Place | ""; // "" for remote-only postings; missing in data saved before cities = Dresden
  cities?: Place[]; // every board the job is on (cities and "global"); empty/missing = just `city`
}

export const CITIES = ["dresden", "leipzig", "chemnitz", "berlin"] as const;
export type City = (typeof CITIES)[number];
export const CITY_LABELS: Record<City, string> = { dresden: "Dresden", leipzig: "Leipzig", chemnitz: "Chemnitz", berlin: "Berlin" };

/** The boards a student can pick: every job, one per city, global tech companies in Europe and Asia, and remote jobs. */
export const BOARDS = ["all", ...CITIES, "global", "remote"] as const;
export type Board = (typeof BOARDS)[number];
/** A board a job names in `cities`; remote jobs are on "remote" through `remote`, and every job is on "all". */
export type Place = Exclude<Board, "remote" | "all">;
export const BOARD_LABELS: Record<Board, string> = {
  all: "All locations",
  ...CITY_LABELS,
  global: "Global companies",
  remote: "Remote",
};

/** "none" = no German needed, "basic" = B1–B2, "fluent" = C1 or better. */
export type GermanLevel = "none" | "basic" | "fluent";
export const GERMAN_LABELS: Record<GermanLevel, string> = {
  none: "English OK",
  basic: "German B1–B2",
  fluent: "German C1+",
};

/** Job boards that list other companies' jobs; every other source is the employer itself. */
export const AGGREGATORS = ["Arbeitsagentur", "Arbeitnow"];
/** Applicant-tracking systems that host employers' own job pages: their links lead to the employer. */
export const ATS = ["Ashby", "Greenhouse", "Greenhouse Global", "Lever", "SmartRecruiters"];

export interface SourceStatus {
  ok: boolean;
  count: number;
  skipped?: boolean;
  error?: string;
  rejected?: number; // postings skipped for a link outside the source's allowed hosts
}

export interface JobsFile {
  generatedAt: string | null; // null until the first fetch has run
  count: number;
  sources: Record<string, SourceStatus>;
  jobs: Job[];
}

export const TYPE_LABELS: Record<JobType, string> = {
  werkstudent: "Werkstudent",
  internship: "Internship",
  thesis: "Thesis",
};

export const FIELD_LABELS: Record<Field, string> = {
  ai: "AI / ML",
  data: "Data",
  software: "Software",
  hardware: "Electrical / Embedded",
  media: "Media & UX",
  business: "Business IT",
  other: "Other CS",
};

export const ALL_TYPES = Object.keys(TYPE_LABELS) as JobType[];
export const ALL_FIELDS = Object.keys(FIELD_LABELS) as Field[];

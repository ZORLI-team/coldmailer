/** The demo sequence's enrolments (T-040) and their addresses' hashes; written by `sequences-writer.ts`. */

/** SHA-256 of each enrolled address, as `addressHashOf` makes it (checked by the writer's test). */
export const DEMO_ADDRESS_HASHES: Readonly<Record<string, string>> = {
  "priya@copperleafdigital.example":
    "87ce6b78472a86e077de5ee0e2a711fdfdf9d57a2aa6dfad6b5efaae14ee8943",
  "daniel@northwindstudio.example":
    "8b21d07d7726151f7d5f6f8b045d036780d145e83fcddc49013d4714f2fa9a57",
  "lena@lumenworks.example": "cbbfffdbfea0790f9e1ba0277b4157f149dbfe50c154b6d442deae8105a0c115",
  "tom@harborandpine.example": "1ca745112be726f71775d4e7a72f1218efcc3e1a05dbae427b07d0823f24e9cc",
  "maya@fieldnotedesign.example":
    "ff6e4de81393fb59b8b73ff0f8620fe4d04826dcc379ef8baf1a94b5dd994f48",
  "rhea@bluekettle.example": "811a13696d54445cd4a42bb1d63026f512039e9b87f1c3fc89e7f00b6c1a9cf6",
  "owen@kilnandco.example": "9e3eddd3769569be7ba3bc4b7292b806e2556492405a46eae4fde4ff1071f759",
};

type Status = "active" | "paused" | "stopped" | "completed";

export interface DemoEnrollment {
  contact: string;
  version: 1 | 2;
  status: Status;
  pauseReason: "reply" | "out_of_office" | null;
  stopReason: "replied" | "company_replied" | null;
  stepsSent: number;
  /** How many days before the seed it was enrolled, and last sent. */
  enrolledAgo: number;
  lastSentAgo: number | null;
  /** How many days after the seed an out-of-office pause ends. */
  resumesIn?: number;
  timeZone: string;
}

export const DEMO_ENROLLMENTS: readonly DemoEnrollment[] = [
  {
    contact: "priya",
    version: 2,
    status: "stopped",
    pauseReason: null,
    stopReason: "replied",
    stepsSent: 2,
    enrolledAgo: 6,
    lastSentAgo: 3,
    timeZone: "Europe/London",
  },
  {
    contact: "daniel",
    version: 2,
    status: "paused",
    pauseReason: "reply",
    stopReason: null,
    stepsSent: 1,
    enrolledAgo: 4,
    lastSentAgo: 4,
    timeZone: "America/New_York",
  },
  {
    contact: "lena",
    version: 2,
    status: "paused",
    pauseReason: "out_of_office",
    stopReason: null,
    stepsSent: 1,
    enrolledAgo: 5,
    lastSentAgo: 5,
    resumesIn: 6,
    timeZone: "Europe/Berlin",
  },
  {
    contact: "tom",
    version: 2,
    status: "active",
    pauseReason: null,
    stopReason: null,
    stepsSent: 1,
    enrolledAgo: 2,
    lastSentAgo: 2,
    timeZone: "America/Chicago",
  },
  {
    contact: "maya",
    version: 2,
    status: "active",
    pauseReason: null,
    stopReason: null,
    stepsSent: 2,
    enrolledAgo: 5,
    lastSentAgo: 1,
    timeZone: "America/Los_Angeles",
  },
  {
    contact: "rhea",
    version: 1,
    status: "completed",
    pauseReason: null,
    stopReason: null,
    stepsSent: 2,
    enrolledAgo: 12,
    lastSentAgo: 8,
    timeZone: "Asia/Kolkata",
  },
  {
    contact: "owen",
    version: 2,
    status: "active",
    pauseReason: null,
    stopReason: null,
    stepsSent: 0,
    enrolledAgo: 0,
    lastSentAgo: null,
    timeZone: "Europe/London",
  },
];

export const designations = ["AI Engineering", "Backend", "Full-Stack", "Frontend"] as const;
export const activityStages = ["Queued", "Ready", "Attempting", "Submitted", "Needs input", "Unconfirmed", "Deferred", "Closed"] as const;

export type ActivityRow = {
  url: string; role: string; employer: string; location: string;
  designation: typeof designations[number]; stage: typeof activityStages[number];
  recipient: string; channel: string; materials: string; receipt: string;
  submitted_at: string | null; follow_up_on: string | null; updated_at: string;
  queue_checked_at: string | null;
  history: { stage: string; time: string; detail: string }[];
};

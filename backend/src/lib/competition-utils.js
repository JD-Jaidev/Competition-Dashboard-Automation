export const INITIAL_DOMAINS = [
  "Artificial Intelligence",
  "Machine Learning",
  "Data Science",
  "Generative AI",
  "Embedded Systems",
  "Internet of Things",
  "Robotics",
  "Web Development",
  "App Development",
  "Cybersecurity",
  "Cloud Computing",
  "Blockchain",
  "FinTech",
  "Hardware",
  "General Technology",
];

export const COLLECTION_START_DATE = "2026-12-01";

export function computeCompetitionStatus(comp, referenceDate = new Date()) {
  if (comp.status === "cancelled") {
    return "cancelled";
  }

  const todayStr = referenceDate.toISOString().slice(0, 10);
  const regStart = comp.registration_start_date;
  const regEnd = comp.registration_deadline;
  const eventStart = comp.event_start_date;
  const eventEnd = comp.event_end_date;

  if (!regStart && !regEnd && !eventStart && !eventEnd) {
    return comp.status || "unknown";
  }

  if (eventEnd && todayStr > eventEnd) return "completed";
  if (eventStart && todayStr >= eventStart && (!eventEnd || todayStr <= eventEnd)) {
    return "ongoing";
  }
  if (regEnd && todayStr > regEnd) {
    return "registration_closed";
  }
  if (
    (regStart && todayStr >= regStart && (!regEnd || todayStr <= regEnd)) ||
    (!regStart && regEnd && todayStr <= regEnd)
  ) {
    return "registration_open";
  }
  if (regStart && todayStr < regStart) return "upcoming";
  if (eventStart && todayStr < eventStart) return "upcoming";

  return "unknown";
}

export function isWithinCollectionPeriod(comp) {
  const cutoff = COLLECTION_START_DATE;
  const dates = [
    comp.registration_start_date,
    comp.registration_deadline,
    comp.event_start_date,
    comp.event_end_date,
  ].filter(Boolean);

  if (dates.length === 0) {
    return (
      comp.status === "upcoming" ||
      comp.status === "registration_open" ||
      comp.status === "ongoing"
    );
  }

  return (
    dates.some((d) => d >= cutoff) ||
    comp.status === "upcoming" ||
    comp.status === "ongoing"
  );
}

export function daysUntil(dateStr) {
  if (!dateStr) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(dateStr + "T00:00:00");
  if (Number.isNaN(target.getTime())) return null;
  return Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

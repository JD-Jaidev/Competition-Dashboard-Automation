import { daysUntil } from "./competition-utils";

function normalizeTokens(items) {
  if (!Array.isArray(items)) return [];
  return items.map((i) => String(i).trim().toLowerCase()).filter(Boolean);
}

function textContainsAny(text, tokens) {
  if (!text || tokens.length === 0) return 0;
  const lower = text.toLowerCase();
  let matches = 0;
  for (const token of tokens) {
    if (lower.includes(token)) matches += 1;
  }
  return matches / tokens.length;
}

export function scoreCompetitionForStudent(competition, profile, preferences) {
  const preferredDomains = normalizeTokens(preferences?.preferred_domains);
  const skills = normalizeTokens(preferences?.skills);
  const interests = normalizeTokens(preferences?.interests);

  const compDomains = normalizeTokens(competition.domains);
  const compSubdomains = normalizeTokens(competition.subdomains);
  const compBody = `${competition.title} ${competition.description || ""} ${compDomains.join(
    " "
  )} ${compSubdomains.join(" ")}`;

  let domainRatio = 0.5;
  if (preferredDomains.length > 0 && compDomains.length > 0) {
    const overlap = preferredDomains.filter((pd) =>
      compDomains.some((cd) => cd.includes(pd) || pd.includes(cd))
    );
    domainRatio = Math.min(
      1,
      overlap.length / Math.min(preferredDomains.length, compDomains.length)
    );
  }
  const domainRelevance = Math.round(domainRatio * 35);

  let skillRatio = 0.4;
  if (skills.length > 0) {
    skillRatio = Math.min(1, textContainsAny(compBody, skills) * 1.4);
  }
  const skillCompatibility = Math.round(skillRatio * 25);

  let eligibilityRatio = 0.75;
  const eligText = (competition.eligibility || "").toLowerCase();
  if (eligText) {
    eligibilityRatio = 0.85;
    if (
      eligText.includes("all") ||
      eligText.includes("undergraduate") ||
      eligText.includes("b.tech") ||
      eligText.includes("students")
    ) {
      eligibilityRatio = 1;
    } else if (
      profile?.department &&
      eligText.includes(profile.department.toLowerCase())
    ) {
      eligibilityRatio = 1;
    } else if (
      profile?.year_of_study === 1 &&
      (eligText.includes("final year only") || eligText.includes("4th year only"))
    ) {
      eligibilityRatio = 0.25;
    }
  }
  const eligibility = Math.round(eligibilityRatio * 20);

  let deadlineRatio = 0.5;
  const days = daysUntil(competition.registration_deadline);
  if (
    competition.status === "completed" ||
    competition.status === "cancelled" ||
    competition.status === "registration_closed"
  ) {
    deadlineRatio = 0;
  } else if (days !== null) {
    if (days < 0) deadlineRatio = 0;
    else if (days >= 7) deadlineRatio = 1;
    else if (days >= 3) deadlineRatio = 0.75;
    else deadlineRatio = 0.45;
  }
  const deadlineFeasibility = Math.round(deadlineRatio * 10);

  let interestRatio = 0.4;
  if (interests.length > 0) {
    interestRatio = Math.min(1, textContainsAny(compBody, interests) * 1.5);
  }
  const personalInterests = Math.round(interestRatio * 10);

  const score =
    domainRelevance +
    skillCompatibility +
    eligibility +
    deadlineFeasibility +
    personalInterests;

  const reasons = [];
  if (domainRelevance >= 20 && (competition.domains || []).length > 0) {
    reasons.push(
      `Matches your preferred domain (${competition.domains.slice(0, 2).join(", ")})`
    );
  }
  if (skillCompatibility >= 15 && skills.length > 0) {
    reasons.push("Aligns with your listed technical skills");
  }
  if (days !== null && days >= 0 && days <= 10) {
    reasons.push(`Registration closes in ${days} day${days === 1 ? "" : "s"}`);
  }
  if (reasons.length === 0) {
    reasons.push("Relevant upcoming technical opportunity for your student profile");
  }

  return {
    competition,
    score,
    breakdown: {
      domainRelevance,
      skillCompatibility,
      eligibility,
      deadlineFeasibility,
      personalInterests,
    },
    reason: reasons.join(". ") + ".",
  };
}

export function rankCompetitionsForStudent(competitions, profile, preferences) {
  return competitions
    .filter((c) => c.status !== "completed" && c.status !== "cancelled")
    .map((c) => scoreCompetitionForStudent(c, profile, preferences))
    .sort((a, b) => b.score - a.score);
}

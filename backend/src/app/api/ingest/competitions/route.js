import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase";
import {
  computeCompetitionStatus,
  isWithinCollectionPeriod,
} from "@/lib/competition-utils";
import {
  classifyCompetitionWithAI,
  getOpenRouterApiKey,
} from "@/lib/openrouter";

function normalizeDate(val) {
  if (typeof val !== "string" || !val.trim()) return null;
  const trimmed = val.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  return trimmed;
}

export async function POST(request) {
  const secret = request.headers.get("x-ingest-secret");
  const expectedSecret = process.env.INGEST_API_SECRET;

  if (!expectedSecret || secret !== expectedSecret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const records = Array.isArray(body.competitions) ? body.competitions : [];
    if (records.length === 0) {
      return NextResponse.json(
        { error: "competitions array is required and must not be empty" },
        { status: 400 }
      );
    }

    const admin = createAdminSupabaseClient();
    const results = {
      inserted: 0,
      updated: 0,
      skippedOutOfScope: 0,
      errors: [],
    };

    const BATCH_SIZE = 5;

    async function processRecord(raw) {
      const title = typeof raw.title === "string" ? raw.title.trim() : "";
      if (!title) {
        results.errors.push("Skipped record missing required title.");
        return;
      }

      const organizer =
        typeof raw.organizer === "string" && raw.organizer.trim()
          ? raw.organizer.trim()
          : null;
      let description =
        typeof raw.description === "string" && raw.description.trim()
          ? raw.description.trim()
          : null;
      const eligibility =
        typeof raw.eligibility === "string" && raw.eligibility.trim()
          ? raw.eligibility.trim()
          : null;
      let registration_url =
        typeof raw.registration_url === "string" && raw.registration_url.trim()
          ? raw.registration_url.trim()
          : null;
      const official_url =
        typeof raw.official_url === "string" && raw.official_url.trim()
          ? raw.official_url.trim()
          : null;
      if (!registration_url && official_url) {
        registration_url = official_url;
      }

      const registration_start_date = normalizeDate(raw.registration_start_date);
      const registration_deadline = normalizeDate(raw.registration_deadline);
      const event_start_date = normalizeDate(raw.event_start_date);
      const event_end_date = normalizeDate(raw.event_end_date);

      let domains = Array.isArray(raw.domains)
        ? raw.domains.filter((d) => typeof d === "string" && d.trim().length > 0)
        : [];
      let subdomains = Array.isArray(raw.subdomains)
        ? raw.subdomains.filter((s) => typeof s === "string" && s.trim().length > 0)
        : [];

      const rawStatus =
        typeof raw.status === "string" ? raw.status.trim() : "upcoming";

      const candidate = {
        title,
        organizer,
        description,
        domains,
        subdomains,
        registration_start_date,
        registration_deadline,
        event_start_date,
        event_end_date,
        registration_url,
        eligibility,
        status: rawStatus,
      };

      candidate.status = computeCompetitionStatus(candidate);

      if (!isWithinCollectionPeriod(candidate)) {
        results.skippedOutOfScope += 1;
        return;
      }

      let existingQuery = admin
        .from("competitions")
        .select("id, description, domains, subdomains")
        .ilike("title", title);
      if (organizer) {
        existingQuery = existingQuery.ilike("organizer", organizer);
      } else {
        existingQuery = existingQuery.is("organizer", null);
      }

      const { data: existing } = await existingQuery.maybeSingle();

      if (!description && existing?.description) {
        description = existing.description;
      }
      if (domains.length === 0 && Array.isArray(existing?.domains) && existing.domains.length > 0) {
        domains = existing.domains;
      }
      if (
        subdomains.length === 0 &&
        Array.isArray(existing?.subdomains) &&
        existing.subdomains.length > 0
      ) {
        subdomains = existing.subdomains;
      }

      const needsClassification =
        body.autoClassify !== false && (!description || domains.length === 0);

      if (needsClassification && getOpenRouterApiKey()) {
        try {
          const classified = await classifyCompetitionWithAI({
            title,
            organizer,
            description,
            eligibility,
          });
          if (domains.length === 0) {
            domains = classified.domains;
          }
          if (subdomains.length === 0) {
            subdomains = classified.subdomains;
          }
          if (!description && classified.description) {
            description = classified.description;
          }
        } catch {
          // Proceed without failing ingestion
        }
      }

      if (official_url && (!description || !description.includes(official_url))) {
        description = description
          ? `${description}\nOfficial Website: ${official_url}`
          : `Official Website: ${official_url}`;
      }

      candidate.description = description;
      candidate.domains = domains;
      candidate.subdomains = subdomains;

      if (existing?.id) {
        const { error: updateErr } = await admin
          .from("competitions")
          .update(candidate)
          .eq("id", existing.id);

        if (updateErr) {
          results.errors.push(`Update failed for "${title}": ${updateErr.message}`);
        } else {
          results.updated += 1;
        }
      } else {
        const { error: insertErr } = await admin.from("competitions").insert(candidate);
        if (insertErr) {
          results.errors.push(`Insert failed for "${title}": ${insertErr.message}`);
        } else {
          results.inserted += 1;
        }
      }
    }

    for (let i = 0; i < records.length; i += BATCH_SIZE) {
      await Promise.all(records.slice(i, i + BATCH_SIZE).map(processRecord));
    }

    return NextResponse.json(results);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Ingestion failed" },
      { status: 500 }
    );
  }
}

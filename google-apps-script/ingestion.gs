/**
 * JD's Competition Intelligence — Google Apps Script Automation Template
 *
 * Reads authorized Google Sheets and authorized COE Gmail announcements,
 * enforces the December 1, 2026 collection scope, and sends structured
 * competition and winner records to the Next.js ingestion endpoints.
 *
 * IMPORTANT:
 * - Store secrets in Apps Script Project Properties (ScriptProperties):
 *   - NEXUS_BACKEND_URL (e.g. https://your-backend.vercel.app)
 *   - NEXUS_INGEST_SECRET (must match INGEST_API_SECRET on backend)
 *   - SPREADSHEET_ID (ID of the authorized college spreadsheet)
 * - Configure SHEET_MAPPING below after inspecting your actual spreadsheet tabs & headers.
 */

var CONFIG = {
  COLLECTION_START_DATE: "2026-12-01",
  GMAIL_SEARCH_QUERY: 'subject:(hackathon OR competition OR "COE" OR "winner") newer_than:30d',
  COMPETITIONS_SHEET: {
    TAB_NAME: "Competitions",
    COLUMNS: {
      title: "Title",
      organizer: "Organizer",
      description: "Description",
      domains: "Domains",
      subdomains: "Subdomains",
      registration_start_date: "Registration Start Date",
      registration_deadline: "Registration Deadline",
      event_start_date: "Event Start Date",
      event_end_date: "Event End Date",
      registration_url: "Registration URL",
      eligibility: "Eligibility",
      status: "Status",
    },
  },
  WINNERS_SHEET: {
    TAB_NAME: "Winners",
    COLUMNS: {
      competition_title: "Competition Name",
      winner_name: "Winner Name",
      team_name: "Team Name",
      award_position: "Award Position",
      department: "Department",
      academic_year: "Academic Year",
    },
  },
};

function getScriptConfig_() {
  var props = PropertiesService.getScriptProperties();
  var backendUrl = props.getProperty("NEXUS_BACKEND_URL");
  var ingestSecret = props.getProperty("NEXUS_INGEST_SECRET");
  var spreadsheetId = props.getProperty("SPREADSHEET_ID");

  if (!backendUrl || !ingestSecret) {
    throw new Error("Missing NEXUS_BACKEND_URL or NEXUS_INGEST_SECRET in Script Properties.");
  }

  return {
    backendUrl: backendUrl.replace(/\/+$/, ""),
    ingestSecret: ingestSecret,
    spreadsheetId: spreadsheetId,
  };
}

function formatIsoDate_(value) {
  if (!value) return null;
  if (Object.prototype.toString.call(value) === "[object Date]" && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, Session.getScriptTimeZone(), "yyyy-MM-dd");
  }
  var str = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  var parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    return Utilities.formatDate(parsed, Session.getScriptTimeZone(), "yyyy-MM-dd");
  }
  return null;
}

function splitTags_(value) {
  if (!value) return [];
  return String(value)
    .split(/[,;|]/)
    .map(function (s) {
      return s.trim();
    })
    .filter(Boolean);
}

function isWithinCollectionScope_(comp) {
  var cutoff = CONFIG.COLLECTION_START_DATE;
  var dates = [
    comp.registration_start_date,
    comp.registration_deadline,
    comp.event_start_date,
    comp.event_end_date,
  ].filter(Boolean);

  if (dates.length === 0) {
    return comp.status === "upcoming" || comp.status === "registration_open" || comp.status === "ongoing";
  }

  return dates.some(function (d) {
    return d >= cutoff;
  });
}

function buildHeaderIndexMap_(headers) {
  var map = {};
  headers.forEach(function (h, idx) {
    map[String(h).trim().toLowerCase()] = idx;
  });
  return map;
}

function getCell_(row, headerMap, headerName) {
  if (!headerName) return "";
  var idx = headerMap[String(headerName).trim().toLowerCase()];
  return idx !== undefined ? row[idx] : "";
}

function runScheduledSync() {
  var cfg = getScriptConfig_();
  Logger.log("Starting scheduled sync...");

  if (cfg.spreadsheetId) {
    syncCompetitionsFromSheet_(cfg);
    syncWinnersFromSheet_(cfg);
  }

  syncCompetitionsFromGmail_(cfg);
  Logger.log("Scheduled sync completed.");
}

function syncCompetitionsFromSheet_(cfg) {
  var ss = SpreadsheetApp.openById(cfg.spreadsheetId);
  var sheet = ss.getSheetByName(CONFIG.COMPETITIONS_SHEET.TAB_NAME);
  if (!sheet) {
    Logger.log("Competitions tab not found: " + CONFIG.COMPETITIONS_SHEET.TAB_NAME);
    return;
  }

  var values = sheet.getDataRange().getValues();
  if (values.length < 2) return;

  var headerMap = buildHeaderIndexMap_(values[0]);
  var cols = CONFIG.COMPETITIONS_SHEET.COLUMNS;
  var payload = [];

  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    var title = String(getCell_(row, headerMap, cols.title) || "").trim();
    if (!title) continue;

    var comp = {
      title: title,
      organizer: String(getCell_(row, headerMap, cols.organizer) || "").trim() || null,
      description: String(getCell_(row, headerMap, cols.description) || "").trim() || null,
      domains: splitTags_(getCell_(row, headerMap, cols.domains)),
      subdomains: splitTags_(getCell_(row, headerMap, cols.subdomains)),
      registration_start_date: formatIsoDate_(getCell_(row, headerMap, cols.registration_start_date)),
      registration_deadline: formatIsoDate_(getCell_(row, headerMap, cols.registration_deadline)),
      event_start_date: formatIsoDate_(getCell_(row, headerMap, cols.event_start_date)),
      event_end_date: formatIsoDate_(getCell_(row, headerMap, cols.event_end_date)),
      registration_url: String(getCell_(row, headerMap, cols.registration_url) || "").trim() || null,
      eligibility: String(getCell_(row, headerMap, cols.eligibility) || "").trim() || null,
      status: String(getCell_(row, headerMap, cols.status) || "upcoming").trim().toLowerCase(),
    };

    if (isWithinCollectionScope_(comp)) {
      payload.push(comp);
    }
  }

  if (payload.length > 0) {
    postCompetitionsInBatches_(cfg, payload, 10, "Sheet");
  } else {
    Logger.log("No in-scope competitions found in Sheet.");
  }
}

function syncWinnersFromSheet_(cfg) {
  var ss = SpreadsheetApp.openById(cfg.spreadsheetId);
  var sheet = ss.getSheetByName(CONFIG.WINNERS_SHEET.TAB_NAME);
  if (!sheet) {
    Logger.log("Winners tab not found: " + CONFIG.WINNERS_SHEET.TAB_NAME);
    return;
  }

  var values = sheet.getDataRange().getValues();
  if (values.length < 2) return;

  var headerMap = buildHeaderIndexMap_(values[0]);
  var cols = CONFIG.WINNERS_SHEET.COLUMNS;
  var payload = [];

  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    var winnerName = String(getCell_(row, headerMap, cols.winner_name) || "").trim();
    var teamName = String(getCell_(row, headerMap, cols.team_name) || "").trim();
    if (!winnerName && !teamName) continue;

    payload.push({
      competition_title: String(getCell_(row, headerMap, cols.competition_title) || "").trim() || null,
      winner_name: winnerName || null,
      team_name: teamName || null,
      award_position: String(getCell_(row, headerMap, cols.award_position) || "").trim() || null,
      department: String(getCell_(row, headerMap, cols.department) || "").trim() || null,
      academic_year: String(getCell_(row, headerMap, cols.academic_year) || "").trim() || null,
    });
  }

  if (payload.length > 0) {
    postJson_(cfg.backendUrl + "/api/ingest/winners", cfg.ingestSecret, {
      winners: payload,
    });
  }
}

function syncCompetitionsFromGmail_(cfg) {
  var threads = GmailApp.search(CONFIG.GMAIL_SEARCH_QUERY, 0, 20);
  var competitions = [];

  threads.forEach(function (thread) {
    var msg = thread.getMessages()[0];
    var subject = msg.getSubject().trim();
    var body = msg.getPlainBody().slice(0, 2500);
    var urlMatch = body.match(/https?:\/\/[^\s)>\]]+/i);

    competitions.push({
      title: subject,
      organizer: msg.getFrom(),
      description: body,
      registration_url: urlMatch ? urlMatch[0] : null,
      status: "upcoming",
    });
  });

  if (competitions.length > 0) {
    postCompetitionsInBatches_(cfg, competitions, 10, "Gmail");
  } else {
    Logger.log("No matching competition emails found in Gmail.");
  }
}

function postCompetitionsInBatches_(cfg, items, batchSize, sourceLabel) {
  for (var i = 0; i < items.length; i += batchSize) {
    var batch = items.slice(i, i + batchSize);
    Logger.log(
      "Sending " + sourceLabel + " batch " + (Math.floor(i / batchSize) + 1) + " (" + batch.length + " items)..."
    );
    postJson_(cfg.backendUrl + "/api/ingest/competitions", cfg.ingestSecret, {
      competitions: batch,
      autoClassify: true,
    });
  }
}

function postJson_(url, secret, data) {
  var options = {
    method: "post",
    contentType: "application/json",
    headers: {
      "x-ingest-secret": secret,
    },
    payload: JSON.stringify(data),
    muteHttpExceptions: true,
  };
  var response = UrlFetchApp.fetch(url, options);
  Logger.log("POST " + url + " -> " + response.getResponseCode() + ": " + response.getContentText());
}

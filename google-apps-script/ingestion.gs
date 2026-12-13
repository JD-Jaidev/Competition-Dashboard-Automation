/**
 * JD's Competition Intelligence — Google Apps Script Automation
 *
 * Configured for your Google Sheet ("List of Competitions 26-27" & "Winners Details 26-27")
 * and authorized COE Gmail announcements.
 *
 * Script Properties (Project Settings -> Script Properties):
 *   - NEXUS_BACKEND_URL  (e.g. https://your-backend.vercel.app)
 *   - NEXUS_INGEST_SECRET (must match INGEST_API_SECRET on backend)
 *   - SPREADSHEET_ID     (ID from your Google Sheet URL)
 */

var CONFIG = {
  COLLECTION_START_DATE: "2026-12-01",
  GMAIL_SEARCH_QUERY: 'subject:(hackathon OR competition OR "COE" OR "winner") newer_than:30d',
  COMPETITIONS_SHEET: {
    TAB_NAME: "List of Competitions 26-27",
    HEADER_ROW: 2, // Row 1 is the merged title banner; headers are in Row 2
    COLUMNS: {
      title: "Competition Name",
      organizer: "Organizer",
      description: "",
      domains: "",
      subdomains: "",
      registration_start_date: "",
      registration_deadline: "Reg. Deadline",
      event_start_date: "R1 -Date",
      event_end_date: "R2 - Date",
      registration_url: "", // Extracted automatically from the hyperlink on "Competition Name"
      eligibility: "Eligible Year",
      status: "Competition Status",
    },
  },
  WINNERS_SHEET: {
    TAB_NAME: "Winners Details 26-27",
    HEADER_ROW: 2, // Adjust to 1 if Winners Details headers are in Row 1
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
  if (!str) return null;

  // Already YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }

  // Handle DD-MM-YY or DD-MM-YYYY (e.g. "25-12-26" or "05-03-2027")
  var dmy = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (dmy) {
    var dd = ("0" + dmy[1]).slice(-2);
    var mm = ("0" + dmy[2]).slice(-2);
    var yyyy = dmy[3].length === 2 ? "20" + dmy[3] : dmy[3];
    return yyyy + "-" + mm + "-" + dd;
  }

  var parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    return Utilities.formatDate(parsed, Session.getScriptTimeZone(), "yyyy-MM-dd");
  }
  return null;
}

function normalizeStatus_(rawStatus) {
  var s = String(rawStatus || "").trim().toLowerCase();
  if (s === "on going" || s === "ongoing") return "ongoing";
  if (s === "registration open" || s === "open") return "registration_open";
  if (s === "registration closed" || s === "closed") return "registration_closed";
  if (s === "completed") return "completed";
  if (s === "cancelled") return "cancelled";
  return "upcoming";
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
    map[String(h).trim().toLowerCase().replace(/\s+/g, " ")] = idx;
  });
  return map;
}

function getCellIndex_(headerMap, headerName) {
  if (!headerName) return -1;
  var idx = headerMap[String(headerName).trim().toLowerCase().replace(/\s+/g, " ")];
  return idx !== undefined ? idx : -1;
}

function getCell_(row, headerMap, headerName) {
  var idx = getCellIndex_(headerMap, headerName);
  return idx >= 0 ? row[idx] : "";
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

function extractUrlFromText_(text) {
  if (!text) return null;
  var match = String(text).match(/https?:\/\/[^\s)>\]]+/i);
  return match ? match[0] : null;
}

function findRowUrl_(row, richTextRow) {
  for (var c = 0; c < row.length; c++) {
    if (richTextRow && richTextRow[c]) {
      var directLink = richTextRow[c].getLinkUrl();
      if (directLink) return directLink;
      var runs = richTextRow[c].getRuns();
      for (var r = 0; r < runs.length; r++) {
        var runLink = runs[r].getLinkUrl();
        if (runLink) return runLink;
      }
    }
    var textUrl = extractUrlFromText_(row[c]);
    if (textUrl) return textUrl;
  }
  return null;
}

function isOfficialLinkNoteRow_(row, title) {
  var rowText = row.map(function (cell) { return String(cell || "").trim(); }).join(" ");
  if (/event\s+website|registration\s+link|official\s+(website|link)/i.test(rowText)) {
    return true;
  }
  return !title && Boolean(extractUrlFromText_(rowText));
}

function syncCompetitionsFromSheet_(cfg) {
  var ss = SpreadsheetApp.openById(cfg.spreadsheetId);
  var sheet = ss.getSheetByName(CONFIG.COMPETITIONS_SHEET.TAB_NAME);
  if (!sheet) {
    Logger.log("Competitions tab not found: " + CONFIG.COMPETITIONS_SHEET.TAB_NAME);
    return;
  }

  var headerRowIdx = (CONFIG.COMPETITIONS_SHEET.HEADER_ROW || 1) - 1;
  var range = sheet.getDataRange();
  var values = range.getValues();
  var richTextValues = range.getRichTextValues();

  if (values.length <= headerRowIdx + 1) return;

  var headerMap = buildHeaderIndexMap_(values[headerRowIdx]);
  var cols = CONFIG.COMPETITIONS_SHEET.COLUMNS;
  var titleColIdx = getCellIndex_(headerMap, cols.title);
  var payload = [];
  var lastComp = null;

  for (var i = headerRowIdx + 1; i < values.length; i++) {
    var row = values[i];
    var richRow = richTextValues[i] || [];
    var title = String(getCell_(row, headerMap, cols.title) || "").trim();

    // Handle sub-rows like "Event Website & Registration Link: https://..."
    if (isOfficialLinkNoteRow_(row, title)) {
      var noteUrl = findRowUrl_(row, richRow);
      if (noteUrl && lastComp) {
        lastComp.official_url = noteUrl;
        if (!lastComp.registration_url) {
          lastComp.registration_url = noteUrl;
        }
      }
      continue;
    }

    if (!title) continue;

    // Extract hyperlink URL from the Competition Name cell if registration_url column is not separate
    var regUrl = String(getCell_(row, headerMap, cols.registration_url) || "").trim() || null;
    if (!regUrl && titleColIdx >= 0 && richRow[titleColIdx]) {
      regUrl = richRow[titleColIdx].getLinkUrl() || null;
    }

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
      registration_url: regUrl,
      official_url: null,
      eligibility: String(getCell_(row, headerMap, cols.eligibility) || "").trim() || null,
      status: normalizeStatus_(getCell_(row, headerMap, cols.status)),
    };

    if (isWithinCollectionScope_(comp)) {
      payload.push(comp);
      lastComp = comp;
    } else {
      lastComp = null;
    }
  }

  if (payload.length > 0) {
    Logger.log("Found " + payload.length + " competitions to sync.");
    postInBatches_(
      cfg.backendUrl + "/api/ingest/competitions",
      cfg.ingestSecret,
      payload,
      10,
      function (chunk) {
        return { competitions: chunk, autoClassify: true };
      },
      "Sheet competitions"
    );
  } else {
    Logger.log("No competitions matched collection scope.");
  }
}

function syncWinnersFromSheet_(cfg) {
  var ss = SpreadsheetApp.openById(cfg.spreadsheetId);
  var sheet = ss.getSheetByName(CONFIG.WINNERS_SHEET.TAB_NAME);
  if (!sheet) {
    Logger.log("Winners tab not found: " + CONFIG.WINNERS_SHEET.TAB_NAME);
    return;
  }

  var headerRowIdx = (CONFIG.WINNERS_SHEET.HEADER_ROW || 1) - 1;
  var values = sheet.getDataRange().getValues();
  if (values.length <= headerRowIdx + 1) return;

  var headerMap = buildHeaderIndexMap_(values[headerRowIdx]);
  var cols = CONFIG.WINNERS_SHEET.COLUMNS;
  var payload = [];

  for (var i = headerRowIdx + 1; i < values.length; i++) {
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
    Logger.log("Found " + payload.length + " winners to sync.");
    postInBatches_(
      cfg.backendUrl + "/api/ingest/winners",
      cfg.ingestSecret,
      payload,
      25,
      function (chunk) {
        return { winners: chunk };
      },
      "Sheet winners"
    );
  } else {
    Logger.log(
      "No winner rows found to sync. Detected headers at row " +
        (headerRowIdx + 1) +
        ": " +
        JSON.stringify(values[headerRowIdx])
    );
  }
}

function syncCompetitionsFromGmail_(cfg) {
  Logger.log("Checking Gmail for competition announcements...");
  var threads = GmailApp.search(CONFIG.GMAIL_SEARCH_QUERY, 0, 10);
  var competitions = [];

  threads.forEach(function (thread) {
    var msg = thread.getMessages()[0];
    var subject = msg.getSubject().trim();
    var body = msg.getPlainBody().slice(0, 1500);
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
    postInBatches_(
      cfg.backendUrl + "/api/ingest/competitions",
      cfg.ingestSecret,
      competitions,
      10,
      function (chunk) {
        return { competitions: chunk, autoClassify: true };
      },
      "Gmail competitions"
    );
  } else {
    Logger.log("No matching Gmail announcements found.");
  }
}

function postInBatches_(url, secret, items, batchSize, buildPayloadFn, label) {
  for (var b = 0; b < items.length; b += batchSize) {
    var chunk = items.slice(b, b + batchSize);
    Logger.log(
      "Sending " + label + " batch " + (Math.floor(b / batchSize) + 1) + " (" + chunk.length + " rows)..."
    );
    postJson_(url, secret, buildPayloadFn(chunk));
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

/**
 * Month-wise Competition Calendar Logic
 */
document.addEventListener("DOMContentLoaded", async function () {
  window.NexusNav.renderShell("calendar");
  const API = window.NexusAPI;

  const rootEl = document.getElementById("calendar-root");
  const titleEl = document.getElementById("cal-month-title");
  const prevBtn = document.getElementById("cal-prev-btn");
  const nextBtn = document.getElementById("cal-next-btn");

  const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const now = new Date();
  let currentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  let competitions = [];
  let savedIds = new Set();

  async function toggleSave(competitionId) {
    const isSaved = savedIds.has(competitionId);
    if (isSaved) {
      const res = await API.apiFetch(`/api/saved?competitionId=${competitionId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        savedIds.delete(competitionId);
        API.invalidateCache("/api/saved");
      }
    } else {
      const res = await API.apiFetch("/api/saved", {
        method: "POST",
        body: JSON.stringify({ competitionId }),
      });
      if (res.ok) {
        savedIds.add(competitionId);
        API.invalidateCache("/api/saved");
      }
    }
  }

  function buildEventsMap() {
    const map = new Map();
    function add(date, ev) {
      if (!date) return;
      const list = map.get(date) || [];
      list.push(ev);
      map.set(date, list);
    }

    competitions.forEach((c) => {
      add(c.registration_start_date, {
        type: "reg-start",
        label: `Reg Opens: ${c.title}`,
        competition: c,
      });
      add(c.registration_deadline, {
        type: "deadline",
        label: `Deadline: ${c.title}`,
        competition: c,
      });
      add(c.event_start_date, {
        type: "event",
        label: `Event Start: ${c.title}`,
        competition: c,
      });
      if (c.event_end_date && c.event_end_date !== c.event_start_date) {
        add(c.event_end_date, {
          type: "event",
          label: `Event End: ${c.title}`,
          competition: c,
        });
      }
    });
    return map;
  }

  function renderCalendar() {
    const year = currentMonth.getFullYear();
    const monthIndex = currentMonth.getMonth();
    const firstDayOffset = new Date(year, monthIndex, 1).getDay();
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

    titleEl.textContent = currentMonth.toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
    });

    const eventsMap = buildEventsMap();
    const renderedEvents = [];
    let daysHtml = "";

    for (let i = 0; i < firstDayOffset; i++) {
      daysHtml += `<div class="calendar-day empty"></div>`;
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(monthIndex + 1).padStart(2, "0");
      const dd = String(d).padStart(2, "0");
      const key = `${year}-${mm}-${dd}`;
      const dayEvents = eventsMap.get(key) || [];

      const buttonsHtml = dayEvents
        .map((ev) => {
          const idx = renderedEvents.length;
          renderedEvents.push(ev.competition);
          return `<button type="button" class="calendar-event-btn ${
            ev.type
          }" data-ev-idx="${idx}" title="${API.escapeHtml(ev.label)}">${API.escapeHtml(
            ev.label
          )}</button>`;
        })
        .join("");

      daysHtml += `
        <div class="calendar-day">
          <div class="calendar-day-num">${d}</div>
          ${buttonsHtml}
        </div>
      `;
    }

    rootEl.innerHTML = `
      <div class="calendar-container">
        <div class="calendar-grid-inner">
          <div class="calendar-weekdays">
            ${WEEKDAYS.map((w) => `<div class="calendar-weekday">${w}</div>`).join("")}
          </div>
          <div class="calendar-days">${daysHtml}</div>
        </div>
      </div>
    `;

    document.querySelectorAll(".calendar-event-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const comp = renderedEvents[Number(btn.getAttribute("data-ev-idx"))];
        if (comp) API.openCompetitionModal(comp, savedIds, toggleSave);
      });
    });
  }

  prevBtn.addEventListener("click", () => {
    currentMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1);
    renderCalendar();
  });

  nextBtn.addEventListener("click", () => {
    currentMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1);
    renderCalendar();
  });

  rootEl.innerHTML = `<div class="panel" style="font-size:13px; color:var(--text-secondary);">Loading calendar...</div>`;

  try {
    const compRes = await API.apiFetchJsonCached("/api/competitions", {
      onUpdate: (fresh) => {
        competitions = fresh.competitions || [];
        renderCalendar();
      },
    });

    if (compRes.status === 401) {
      rootEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon"><i data-lucide="log-in"></i></div>
          <h3 class="empty-title">Sign in to view the competition calendar</h3>
          <p class="empty-desc">Authenticate with your student account to track registration deadlines and event schedules.</p>
          <div class="empty-action">
            <a href="login.html" class="btn btn-primary">Sign In</a>
          </div>
        </div>
      `;
      if (window.lucide) window.lucide.createIcons();
      return;
    }

    competitions = compRes.data.competitions || [];
    renderCalendar();

    API.apiFetchJsonCached("/api/saved")
      .then((savedRes) => {
        if (savedRes && savedRes.ok) {
          savedIds = new Set(savedRes.data.savedIds || []);
        }
      })
      .catch(() => {});
  } catch {
    rootEl.innerHTML = `<div class="alert-banner">Failed to load calendar data.</div>`;
  }
});

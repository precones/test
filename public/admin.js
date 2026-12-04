const $ = (selector) => document.querySelector(selector);
const loginView = $("#login-view");
const dashboardView = $("#dashboard-view");
const loginForm = $("#login-form");
const drawer = $("#submission-dialog");

let page = 1;
let totalPages = 1;
let searchTimer = 0;
let liveTimer = 0;
let activePage = "results";
let currentDetail = null;
let questionBankLoaded = false;

/* ---------------- helpers ---------------- */
async function api(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body) headers["Content-Type"] = "application/json";
  const response = await fetch(url, { credentials: "same-origin", ...options, headers });
  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json") ? await response.json() : null;
  if (!response.ok) {
    if (response.status === 401 && !url.endsWith("/login")) showLogin();
    throw new Error(data?.error || "The request could not be completed.");
  }
  return { response, data };
}

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "class") node.className = value;
    else if (key === "style") node.style.cssText = value; // CSSOM: allowed by the page's CSP
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key === "text") node.textContent = value;
    else node.setAttribute(key, value);
  }
  for (const child of children) if (child !== null && child !== undefined) node.append(child);
  return node;
}

function tone(percentage) {
  if (percentage >= 70) return "high";
  if (percentage >= 40) return "mid";
  return "low";
}

function formatDateTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(date);
}

function formatDay(value) {
  if (!value) return "—";
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
}

function formatDuration(seconds) {
  if (seconds === null || seconds === undefined) return "—";
  const minutes = Math.floor(seconds / 60);
  return `${minutes}m ${String(seconds % 60).padStart(2, "0")}s`;
}

function formatClock(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function initials(name) {
  return (name || "").trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0).toUpperCase()).join("") || "C";
}

function tabBadge(count) {
  if (count === null || count === undefined) return el("span", { class: "badge badge-muted", text: "—" });
  if (count === 0) return el("span", { class: "badge badge-ok", text: "0" });
  return el("span", { class: `badge ${count >= 3 ? "badge-bad" : "badge-warn"}`, text: `⚠ ${count}` });
}

/* ---------------- navigation ---------------- */
function showLogin() {
  window.clearInterval(liveTimer);
  dashboardView.hidden = true;
  loginView.hidden = false;
  $("#admin-username").focus();
}

function showDashboard(session) {
  loginView.hidden = true;
  dashboardView.hidden = false;
  if (session?.username) {
    $("#admin-name").textContent = session.username;
    $(".side-user .avatar").textContent = initials(session.username);
  }
  $("#candidate-link").textContent = session?.candidateUrl || `${window.location.origin}/`;
  setPage("results");
  liveTimer = window.setInterval(() => {
    if (activePage === "live") loadLive();
    else refreshLiveCount();
  }, 5000);
}

function setPage(name) {
  activePage = name;
  document.querySelectorAll(".nav-item").forEach((item) => item.classList.toggle("active", item.dataset.page === name));
  for (const pageName of ["results", "live", "questions"]) $(`#page-${pageName}`).hidden = pageName !== name;
  if (name === "results") loadSubmissions();
  if (name === "live") loadLive();
  if (name === "questions") loadQuestionBank();
}

document.querySelectorAll(".nav-item").forEach((item) => item.addEventListener("click", () => setPage(item.dataset.page)));
document.querySelector("[data-goto='live']").addEventListener("click", () => setPage("live"));

/* ---------------- results ---------------- */
function filterParams() {
  return new URLSearchParams({
    search: $("#filter-search").value.trim(),
    department: $("#filter-department").value,
    from: $("#filter-from").value,
    to: $("#filter-to").value,
    sort: $("#filter-sort").value
  });
}

function setLiveCount(count) {
  $("#stat-live").textContent = count.toLocaleString();
  const badge = $("#nav-live-count");
  badge.textContent = String(count);
  badge.hidden = count === 0;
}

async function refreshLiveCount() {
  try {
    const { data } = await api("/api/admin/live");
    setLiveCount(data.attempts.length);
  } catch { /* ignore */ }
}

function renderStats(stats) {
  $("#stat-total").textContent = stats.total.toLocaleString();
  $("#stat-week").textContent = `${stats.lastSevenDays.toLocaleString()} in the last 7 days`;
  $("#stat-today").textContent = stats.today.toLocaleString();
  $("#stat-average").textContent = `${stats.averagePercentage}%`;
  $("#stat-highest").textContent = `${stats.highestPercentage}%`;
  setLiveCount(stats.live);

  $("#section-bars").replaceChildren(...stats.sections.map((section) => hbar(section.title, section.percentage, `${section.percentage}%`)));

  const labels = ["0–39%", "40–59%", "60–79%", "80–100%"];
  const colors = ["var(--red)", "#e6a23c", "#7c5cc4", "var(--green)"];
  const max = Math.max(1, ...stats.bands);
  $("#band-bars").replaceChildren(...stats.bands.map((count, index) => el("div", { class: "vbar" },
    el("span", { class: "vbar-count", text: String(count) }),
    el("div", { class: "vbar-col", style: `height:${Math.max(3, (count / max) * 120)}px;background:${colors[index]}` }),
    el("span", { class: "vbar-label", text: labels[index] })
  )));
}

function hbar(label, percentage, valueText) {
  return el("div", { class: "hbar" },
    el("span", { class: "hbar-label", title: label, text: label }),
    el("div", { class: "hbar-track" }, el("span", { style: `width:${Math.min(100, Math.max(0, percentage))}%` })),
    el("span", { class: "hbar-value", text: valueText })
  );
}

function renderDepartments(departments) {
  const select = $("#filter-department");
  const selected = select.value;
  select.replaceChildren(el("option", { value: "", text: "All departments" }),
    ...departments.map((department) => el("option", { value: department, text: department })));
  if (departments.includes(selected)) select.value = selected;
}

function renderSubmissions(submissions) {
  const rows = submissions.map((submission) => {
    const t = tone(submission.percentage);
    const sectionCells = el("div", { class: "sec-cells" }, ...(submission.sectionScores || []).map((section) => {
      const pct = section.total ? (section.score / section.total) * 100 : 0;
      const st = tone(pct);
      return el("span", {
        class: `sec-cell tone-${st}`,
        style: `background:${st === "high" ? "var(--green-pale)" : st === "mid" ? "var(--amber-pale)" : "var(--red-pale)"}`,
        title: `${section.title}: ${section.score}/${section.total}`,
        text: String(section.score)
      });
    }));
    const view = el("button", { class: "btn btn-ghost btn-sm", type: "button", text: "View", onclick: (event) => { event.stopPropagation(); loadSubmission(submission.id); } });
    const row = el("tr", { class: "clickable", onclick: () => loadSubmission(submission.id) },
      el("td", {}, el("div", { class: "cand" },
        el("span", { class: "avatar", text: initials(submission.name) }),
        el("div", {}, el("strong", { text: submission.name }), el("small", { text: submission.college || "—", title: submission.college || "" }))
      )),
      el("td", { text: submission.department || "—" }),
      el("td", { text: formatDay(submission.date) }),
      el("td", {}, el("div", { class: "score" },
        el("span", { class: `score-num tone-${t}`, text: `${submission.percentage}%` }),
        el("div", { class: "score-bar" }, el("span", { class: `bg-${t}`, style: `width:${submission.percentage}%` })),
        el("span", { class: "muted small", text: `${submission.score}/${submission.total}` })
      )),
      el("td", {}, sectionCells),
      el("td", { class: "mono small", text: formatDuration(submission.durationSeconds) }),
      el("td", {}, tabBadge(submission.tabSwitches)),
      el("td", {}, el("div", {}, el("span", { text: formatDateTime(submission.submittedAt) }),
        submission.submittedBy && submission.submittedBy !== "candidate"
          ? el("div", {}, el("span", { class: "badge badge-muted", text: submission.submittedBy === "timeout" ? "Auto · time up" : "By admin" }))
          : null)),
      el("td", {}, el("div", { class: "row-actions" }, view))
    );
    return row;
  });
  $("#submission-rows").replaceChildren(...rows);
  $("#empty-state").hidden = submissions.length !== 0;
  $(".table-panel .table-wrap").hidden = submissions.length === 0;
}

async function loadSubmissions() {
  $("#dashboard-error").textContent = "";
  const params = filterParams();
  params.set("page", String(page));
  params.set("limit", "12");
  try {
    const { data } = await api(`/api/admin/submissions?${params}`);
    renderStats(data.stats);
    renderDepartments(data.departments);
    page = data.page;
    totalPages = data.totalPages;
    $("#results-count").textContent = data.total === 0 ? "No submissions" : `Showing ${data.start}–${data.end} of ${data.total}`;
    $("#page-label").textContent = `Page ${page} of ${totalPages}`;
    $("#previous-page").disabled = page <= 1;
    $("#next-page").disabled = page >= totalPages;
    renderSubmissions(data.submissions);
  } catch (error) {
    $("#dashboard-error").textContent = error.message;
  }
}

function reloadFromFirstPage() {
  page = 1;
  loadSubmissions();
}

$("#filter-search").addEventListener("input", () => {
  window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(reloadFromFirstPage, 280);
});
for (const id of ["#filter-department", "#filter-from", "#filter-to", "#filter-sort"]) {
  $(id).addEventListener("change", reloadFromFirstPage);
}
$("#clear-filters").addEventListener("click", () => {
  $("#filter-search").value = "";
  $("#filter-department").value = "";
  $("#filter-from").value = "";
  $("#filter-to").value = "";
  $("#filter-sort").value = "recent";
  reloadFromFirstPage();
});
$("#refresh-results").addEventListener("click", loadSubmissions);
$("#previous-page").addEventListener("click", () => { if (page > 1) { page -= 1; loadSubmissions(); } });
$("#next-page").addEventListener("click", () => { if (page < totalPages) { page += 1; loadSubmissions(); } });

$("#export-button").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  $("#dashboard-error").textContent = "";
  try {
    const { response } = await api(`/api/admin/submissions.csv?${filterParams()}`);
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = el("a", { href: url, download: `precon-results-${new Date().toISOString().slice(0, 10)}.csv` });
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  } catch (error) {
    $("#dashboard-error").textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

/* ---------------- detail drawer ---------------- */
function renderAnswers(filter) {
  const list = currentDetail.answers.filter((answer) => {
    const status = answer.selectedOption === null ? "unanswered" : answer.selectedOption === answer.correctOption ? "correct" : "wrong";
    return filter === "all" || filter === status;
  });
  const container = $("#detail-answers");
  if (list.length === 0) {
    container.replaceChildren(el("div", { class: "empty" }, el("strong", { text: "Nothing to show" }), el("p", { text: "No answers match this filter." })));
    return;
  }
  container.replaceChildren(...list.map((answer) => {
    const status = answer.selectedOption === null ? "empty" : answer.selectedOption === answer.correctOption ? "correct" : "wrong";
    const statusBadge = {
      correct: el("span", { class: "badge badge-ok", text: "Correct" }),
      wrong: el("span", { class: "badge badge-bad", text: "Wrong" }),
      empty: el("span", { class: "badge badge-warn", text: "Not answered" })
    }[status];
    return el("article", { class: `answer is-${status}` },
      el("div", { class: "answer-meta" },
        el("span", { text: `Q${String(answer.id).padStart(2, "0")} · ${answer.sectionTitle}` }),
        statusBadge,
        answer.flagged ? el("span", { class: "badge badge-muted", text: "Marked for review" }) : null),
      el("p", { class: "answer-q", text: answer.text }),
      el("div", { class: "answer-opts" }, ...answer.options.map((option, index) => {
        let className = "";
        if (index === answer.correctOption) className = "correct";
        else if (index === answer.selectedOption) className = "chosen-wrong";
        const mark = index === answer.selectedOption ? " ← chosen" : "";
        return el("span", { class: className, text: `${String.fromCharCode(65 + index)}. ${option}${mark}` });
      }))
    );
  }));
}

async function loadSubmission(id) {
  $("#dashboard-error").textContent = "";
  try {
    const { data } = await api(`/api/admin/submissions/${encodeURIComponent(id)}`);
    currentDetail = data;
    $("#detail-name").textContent = data.name;
    $("#detail-sub").textContent = `${data.department || "—"} · ${data.college || "—"}`;
    const ring = $("#detail-ring");
    ring.style.setProperty("--p", data.percentage);
    ring.style.setProperty("--c", { high: "var(--green)", mid: "#e6a23c", low: "var(--red)" }[tone(data.percentage)]);
    $("#detail-percent").textContent = `${data.percentage}%`;
    $("#detail-score").textContent = `${data.score} / ${data.total} correct`;
    const wrong = data.answers.filter((answer) => answer.selectedOption !== null && answer.selectedOption !== answer.correctOption).length;
    const unanswered = data.answers.filter((answer) => answer.selectedOption === null).length;
    const facts = [
      ["Test date", formatDay(data.date)],
      ["Submitted", formatDateTime(data.submittedAt)],
      ["Time taken", formatDuration(data.durationSeconds)],
      ["Tab switches", data.tabSwitches ?? "—"],
      ["Wrong / unanswered", `${wrong} / ${unanswered}`],
      ["Submitted by", { candidate: "Candidate", timeout: "Auto (time up)", admin: "Administrator" }[data.submittedBy] || "Candidate"]
    ];
    $("#detail-facts").replaceChildren(...facts.flatMap(([label, value]) => [el("dt", { text: label }), el("dd", { text: String(value) })]));
    $("#detail-sections").replaceChildren(...data.sectionScores.map((section) =>
      hbar(section.title, section.total ? (section.score / section.total) * 100 : 0, `${section.score}/${section.total}`)));
    document.querySelectorAll("#answer-filter button").forEach((button) => button.classList.toggle("active", button.dataset.filter === "all"));
    renderAnswers("all");
    drawer.showModal();
    $(".drawer-body").scrollTop = 0;
  } catch (error) {
    $("#dashboard-error").textContent = error.message;
  }
}

$("#answer-filter").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-filter]");
  if (!button) return;
  document.querySelectorAll("#answer-filter button").forEach((item) => item.classList.toggle("active", item === button));
  renderAnswers(button.dataset.filter);
});
$("#close-dialog").addEventListener("click", () => drawer.close());
drawer.addEventListener("click", (event) => { if (event.target === drawer) drawer.close(); });
$("#print-detail").addEventListener("click", () => window.print());
$("#delete-detail").addEventListener("click", async () => {
  if (!currentDetail) return;
  if (!window.confirm(`Permanently delete the submission of "${currentDetail.name}"? This cannot be undone.`)) return;
  try {
    await api(`/api/admin/submissions/${currentDetail.id}`, { method: "DELETE" });
    drawer.close();
    loadSubmissions();
  } catch (error) {
    window.alert(error.message);
  }
});

/* ---------------- live monitor ---------------- */
async function liveAction(id, action, name) {
  const confirmText = action === "submit"
    ? `Submit the test of "${name}" now with the answers saved so far?`
    : `Cancel the test of "${name}"? Their answers will be discarded and they will need to start again.`;
  if (!window.confirm(confirmText)) return;
  try {
    await api(action === "submit" ? `/api/admin/attempts/${id}/submit` : `/api/admin/attempts/${id}`, { method: action === "submit" ? "POST" : "DELETE" });
    loadLive();
  } catch (error) {
    $("#live-error").textContent = error.message;
  }
}

async function loadLive() {
  $("#live-error").textContent = "";
  try {
    const { data } = await api("/api/admin/live");
    const attempts = data.attempts;
    const serverNow = new Date(data.serverTime).getTime();
    setLiveCount(attempts.length);
    $("#live-total").textContent = attempts.length;
    $("#live-progress").textContent = attempts.length
      ? `${Math.round(attempts.reduce((sum, attempt) => sum + attempt.answered / attempt.total, 0) / attempts.length * 100)}%`
      : "0%";
    $("#live-alerts").textContent = attempts.filter((attempt) => attempt.tabSwitches > 0).length;
    const offline = attempts.filter((attempt) => serverNow - new Date(attempt.lastSeenAt).getTime() > 75000);
    $("#live-offline").textContent = offline.length;
    $("#live-updated").textContent = `Updated ${new Date().toLocaleTimeString()}`;

    $("#live-rows").replaceChildren(...attempts.map((attempt) => {
      const pct = Math.round((attempt.answered / attempt.total) * 100);
      const isOffline = offline.includes(attempt);
      const lowTime = attempt.remainingMs < 5 * 60 * 1000;
      return el("tr", {},
        el("td", {}, el("div", { class: "cand" },
          el("span", { class: "avatar", text: initials(attempt.name) }),
          el("div", {}, el("strong", { text: attempt.name }), el("small", { text: attempt.college }))
        )),
        el("td", { text: attempt.department }),
        el("td", { class: "mono small", text: attempt.ip || "—" }),
        el("td", {}, el("div", { class: "progress" },
          el("div", { class: "progress-track" }, el("span", { style: `width:${pct}%` })),
          el("small", { text: `${attempt.answered} / ${attempt.total} answered${attempt.flagged ? ` · ${attempt.flagged} marked` : ""}` })
        )),
        el("td", { class: `time-left ${lowTime ? "tone-low" : ""}`, text: formatClock(attempt.remainingMs) }),
        el("td", {}, tabBadge(attempt.tabSwitches)),
        el("td", {}, isOffline
          ? el("span", { class: "badge badge-warn", text: "Not responding" })
          : el("span", { class: "badge badge-ok", text: "Active" })),
        el("td", {}, el("div", { class: "row-actions" },
          el("button", { class: "btn btn-ghost btn-sm", type: "button", text: "Submit now", onclick: () => liveAction(attempt.id, "submit", attempt.name) }),
          el("button", { class: "btn btn-danger btn-sm", type: "button", text: "Cancel", onclick: () => liveAction(attempt.id, "cancel", attempt.name) })
        ))
      );
    }));
    $("#live-empty").hidden = attempts.length !== 0;
    $("#page-live .table-wrap").hidden = attempts.length === 0;
  } catch (error) {
    $("#live-error").textContent = error.message;
    $("#live-updated").textContent = "Connection problem";
  }
}

/* ---------------- question bank ---------------- */
async function loadQuestionBank() {
  if (questionBankLoaded) return;
  try {
    const { data } = await api("/api/admin/questions");
    $("#question-bank").replaceChildren(...data.sections.map((section, index) => el("article", { class: "panel bank-section" },
      el("h2", {}, el("span", { text: String(index + 1) }), section.title),
      el("p", { text: section.description }),
      el("ol", { class: "bank-list" }, ...data.questions.filter((question) => question.sectionId === section.id).map((question) =>
        el("li", { class: "bank-item" },
          el("p", {}, el("b", { text: `Q${String(question.id).padStart(2, "0")}` }), question.text),
          el("div", { class: "bank-opts" }, ...question.options.map((option, optionIndex) =>
            el("span", { class: optionIndex === question.answer ? "correct" : "", text: `${String.fromCharCode(65 + optionIndex)}. ${option}${optionIndex === question.answer ? " ✓" : ""}` })))
        )))
    )));
    questionBankLoaded = true;
  } catch (error) {
    $("#question-bank").replaceChildren(el("p", { class: "form-error", text: error.message }));
  }
}

/* ---------------- auth ---------------- */
async function checkSession() {
  try {
    const { data } = await api("/api/admin/session");
    if (data.authenticated) showDashboard(data);
    else showLogin();
  } catch (error) {
    $("#login-error").textContent = error.message;
    showLogin();
  }
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  $("#login-error").textContent = "";
  const button = $("#login-button");
  button.disabled = true;
  const fields = new FormData(loginForm);
  try {
    await api("/api/admin/login", {
      method: "POST",
      body: JSON.stringify({ username: fields.get("username"), password: fields.get("password") })
    });
    loginForm.reset();
    const { data } = await api("/api/admin/session");
    page = 1;
    showDashboard(data);
  } catch (error) {
    $("#login-error").textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

$("#logout-button").addEventListener("click", async () => {
  try { await api("/api/admin/logout", { method: "POST" }); } catch { /* ignore */ }
  showLogin();
});

checkSession();

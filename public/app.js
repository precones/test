const TOKEN_KEY = "precon_attempt_token";
const $ = (selector) => document.querySelector(selector);

const views = { boot: $("#boot"), intro: $("#intro"), test: $("#test-view"), result: $("#result-view") };
const startForm = $("#start-form");
const startError = $("#start-error");
const reviewDialog = $("#review-dialog");

let token = "";
let test = null;          // { candidate, sections, questions, durationMs }
let answers = {};         // questionId -> displayed option index
let flagged = new Set();
let tabSwitches = 0;
let current = 0;
let endsAt = 0;
let timerInterval = 0;
let saveTimer = 0;
let saveInFlight = false;
let pendingSave = false;
let finished = false;
let submitting = false;

/* ---------------- storage helpers (never throw) ---------------- */
function storeToken(value) {
  try {
    if (value) localStorage.setItem(TOKEN_KEY, value);
    else localStorage.removeItem(TOKEN_KEY);
  } catch { /* private mode: resume just won't be available */ }
}
function readToken() {
  try { return localStorage.getItem(TOKEN_KEY) || ""; } catch { return ""; }
}

function showView(name) {
  for (const [key, element] of Object.entries(views)) element.hidden = key !== name;
  window.scrollTo({ top: 0 });
}

function toast(message, warn = false, ms = 3800) {
  const element = $("#toast");
  element.textContent = message;
  element.classList.toggle("is-warn", warn);
  element.hidden = false;
  window.clearTimeout(toast.timer);
  toast.timer = window.setTimeout(() => { element.hidden = true; }, ms);
}

function formatLocalDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

async function api(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (token) headers["X-Attempt-Token"] = token;
  if (options.body) headers["Content-Type"] = "application/json";
  const response = await fetch(url, { ...options, headers });
  let data = null;
  try { data = await response.json(); } catch { /* ignore */ }
  return { ok: response.ok, status: response.status, data: data || {} };
}

/* ---------------- start / resume ---------------- */
function loadAttempt(data) {
  test = { candidate: data.candidate, sections: data.sections, questions: data.questions };
  answers = {};
  for (const [id, value] of Object.entries(data.answers || {})) {
    if (Number.isInteger(value) && value >= 0) answers[id] = value;
  }
  flagged = new Set(data.flagged || []);
  tabSwitches = data.tabSwitches || 0;
  endsAt = Date.now() + data.remainingMs;
  finished = false;
  current = 0;
  const firstUnanswered = test.questions.findIndex((question) => answers[question.id] === undefined);
  if (firstUnanswered > 0) current = firstUnanswered;

  const name = test.candidate.name;
  $("#candidate-greeting").textContent = name;
  $("#candidate-meta").textContent = `${test.candidate.department} · ${test.candidate.college}`;
  $("#candidate-initials").textContent = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0].toUpperCase()).join("") || "C";
  $("#question-total").textContent = test.questions.length;

  renderSectionTabs();
  renderPalette();
  showView("test");
  showQuestion();
  startTimer();
}

function showFinished(name, message) {
  finished = true;
  window.clearInterval(timerInterval);
  storeToken("");
  token = "";
  $("#result-name").textContent = name || "candidate";
  $("#submission-message").textContent = message || "Your assessment has been submitted successfully.";
  if (reviewDialog.open) reviewDialog.close();
  showView("result");
}

async function boot() {
  $("#candidate-date").value = formatLocalDate(new Date());
  token = readToken();
  if (!token) return showView("intro");
  try {
    const { ok, status, data } = await api("/api/attempts/current");
    if (ok) {
      loadAttempt(data);
      toast("Welcome back — your assessment has been restored.");
      return;
    }
    if (status === 410 && data.code === "submitted") return showFinished(data.name, data.message);
    storeToken("");
    token = "";
    showView("intro");
    if (status === 410) startError.textContent = data.error || "";
  } catch {
    showView("intro");
    startError.textContent = "Could not reach the test server. Check the network and refresh the page.";
  }
}

startForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  startError.textContent = "";
  const fields = new FormData(startForm);
  const details = {
    name: String(fields.get("name") || "").trim(),
    college: String(fields.get("college") || "").trim(),
    department: String(fields.get("department") || "").trim(),
    date: String(fields.get("date") || "")
  };
  const labels = { name: "your full name", college: "your college", department: "your department", date: "the date" };
  for (const input of startForm.querySelectorAll("input[name]")) input.removeAttribute("aria-invalid");
  for (const [field, value] of Object.entries(details)) {
    if (!value) {
      const input = startForm.elements.namedItem(field);
      input.setAttribute("aria-invalid", "true");
      input.focus();
      startError.textContent = `Please enter ${labels[field]}.`;
      return;
    }
  }
  if (!$("#accept-rules").checked) {
    startError.textContent = "Please confirm you have read the instructions.";
    $("#accept-rules").focus();
    return;
  }

  const button = $("#start-button");
  button.disabled = true;
  button.firstElementChild.textContent = "Preparing your test…";
  try {
    token = "";
    const { ok, data } = await api("/api/attempts", { method: "POST", body: JSON.stringify(details) });
    if (!ok) throw new Error(data.error || "The test could not be started. Please try again.");
    token = data.token;
    storeToken(token);
    loadAttempt(data);
  } catch (error) {
    startError.textContent = error.message === "Failed to fetch"
      ? "Could not reach the test server. Please inform the invigilator."
      : error.message;
  } finally {
    button.disabled = false;
    button.firstElementChild.textContent = "Start assessment";
  }
});

/* ---------------- rendering ---------------- */
function sectionIndexOf(question) {
  return test.sections.findIndex((section) => section.id === question.sectionId);
}

function renderSectionTabs() {
  const nav = $("#section-tabs");
  nav.replaceChildren(...test.sections.map((section, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "section-tab";
    button.dataset.section = section.id;
    const number = Object.assign(document.createElement("span"), { className: "tab-num", textContent: String(index + 1) });
    const title = Object.assign(document.createElement("span"), { className: "tab-title", textContent: section.title });
    const count = Object.assign(document.createElement("span"), { className: "tab-count" });
    button.append(number, title, count);
    button.addEventListener("click", () => {
      goTo(test.questions.findIndex((question) => question.sectionId === section.id));
    });
    return button;
  }));
}

function renderPalette() {
  const container = $("#palette-groups");
  container.replaceChildren(...test.sections.map((section, index) => {
    const group = document.createElement("div");
    group.className = "palette-group";
    group.append(Object.assign(document.createElement("h3"), { textContent: `${index + 1}. ${section.title}` }));
    const grid = document.createElement("div");
    grid.className = "palette-grid";
    for (const question of test.questions.filter((item) => item.sectionId === section.id)) {
      const questionIndex = test.questions.indexOf(question);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "pal-btn";
      button.dataset.index = String(questionIndex);
      button.textContent = String(questionIndex + 1);
      button.addEventListener("click", () => goTo(questionIndex));
      grid.append(button);
    }
    group.append(grid);
    return group;
  }));
}

function refreshStatus() {
  const total = test.questions.length;
  const answeredCount = Object.keys(answers).length;
  $("#answered-count").textContent = `${answeredCount} / ${total} answered`;
  $("#progress-fill").style.width = `${(answeredCount / total) * 100}%`;

  document.querySelectorAll(".pal-btn").forEach((button) => {
    const question = test.questions[Number(button.dataset.index)];
    const isAnswered = answers[question.id] !== undefined;
    button.classList.toggle("answered", isAnswered);
    button.classList.toggle("flagged", flagged.has(question.id));
    button.classList.toggle("current", Number(button.dataset.index) === current);
    button.setAttribute("aria-label", `Question ${Number(button.dataset.index) + 1}${isAnswered ? ", answered" : ", not answered"}${flagged.has(question.id) ? ", marked for review" : ""}`);
  });

  const activeSection = test.questions[current].sectionId;
  document.querySelectorAll(".section-tab").forEach((tab) => {
    const sectionQuestions = test.questions.filter((question) => question.sectionId === tab.dataset.section);
    const done = sectionQuestions.filter((question) => answers[question.id] !== undefined).length;
    tab.querySelector(".tab-count").textContent = `${done}/${sectionQuestions.length}`;
    tab.classList.toggle("done", done === sectionQuestions.length);
    tab.classList.toggle("active", tab.dataset.section === activeSection);
    tab.setAttribute("aria-current", tab.dataset.section === activeSection ? "step" : "false");
  });
}

const CHECK_SVG = '<svg class="option-check" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="currentColor"/><path d="m7.5 12.5 3 3 6-6.5" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function showQuestion() {
  const question = test.questions[current];
  const section = test.sections[sectionIndexOf(question)];
  $("#question-number").textContent = String(current + 1);
  $("#question-section").textContent = section.title;
  $("#question-text").textContent = question.text;

  const options = $("#answer-options");
  options.replaceChildren(Object.assign(document.createElement("legend"), { className: "sr-only", textContent: "Choose one answer" }));
  question.options.forEach((option, index) => {
    const label = document.createElement("label");
    label.className = "option";
    if (answers[question.id] === index) label.classList.add("selected");
    const input = document.createElement("input");
    input.type = "radio";
    input.name = `q-${question.id}`;
    input.value = String(index);
    input.checked = answers[question.id] === index;
    input.addEventListener("change", () => selectAnswer(index));
    const letter = Object.assign(document.createElement("span"), { className: "option-letter", textContent: String.fromCharCode(65 + index) });
    const text = Object.assign(document.createElement("span"), { textContent: option });
    label.append(input, letter, text);
    label.insertAdjacentHTML("beforeend", CHECK_SVG);
    options.append(label);
  });

  const flagButton = $("#flag-question");
  flagButton.setAttribute("aria-pressed", String(flagged.has(question.id)));
  flagButton.querySelector("span").textContent = flagged.has(question.id) ? "Marked for review" : "Mark for review";
  $("#clear-answer").disabled = answers[question.id] === undefined;
  $("#previous-question").disabled = current === 0;
  const isLast = current === test.questions.length - 1;
  $("#next-question").firstElementChild.textContent = isLast ? "Review & finish" : "Save & next";
  refreshStatus();
}

function goTo(index) {
  if (index < 0 || index >= test.questions.length) return;
  current = index;
  showQuestion();
  if (window.innerWidth < 1080) $(".question-card").scrollIntoView({ behavior: "smooth", block: "start" });
}

function selectAnswer(index) {
  if (finished) return;
  answers[test.questions[current].id] = index;
  showQuestion();
  scheduleSave();
}

/* ---------------- saving ---------------- */
function setSaveStatus(text, state = "") {
  const element = $("#save-status");
  element.textContent = text;
  element.classList.toggle("is-saving", state === "saving");
  element.classList.toggle("is-error", state === "error");
}

function progressBody() {
  return JSON.stringify({ answers, flagged: [...flagged], tabSwitches });
}

function scheduleSave(delay = 600) {
  setSaveStatus("Saving…", "saving");
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(saveProgress, delay);
}

async function saveProgress() {
  if (finished || !token) return;
  if (saveInFlight) { pendingSave = true; return; }
  saveInFlight = true;
  try {
    const { ok, status, data } = await api("/api/attempts/current/progress", { method: "PUT", body: progressBody() });
    if (ok) {
      endsAt = Date.now() + data.remainingMs;
      setSaveStatus("All changes saved");
    } else if (status === 410) {
      handleClosed(data);
    } else {
      setSaveStatus("Not saved — retrying", "error");
      scheduleSave(4000);
    }
  } catch {
    setSaveStatus("Offline — will retry", "error");
    scheduleSave(4000);
  } finally {
    saveInFlight = false;
    if (pendingSave) { pendingSave = false; saveProgress(); }
  }
}

function handleClosed(data) {
  if (data.code === "submitted") return showFinished(data.name, data.message);
  finished = true;
  window.clearInterval(timerInterval);
  storeToken("");
  token = "";
  showView("intro");
  startError.textContent = data.error || "This assessment is no longer available.";
}

/* ---------------- timer ---------------- */
function startTimer() {
  window.clearInterval(timerInterval);
  updateTimer();
  timerInterval = window.setInterval(updateTimer, 500);
}

function updateTimer() {
  const remaining = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
  const minutes = Math.floor(remaining / 60);
  const seconds = remaining % 60;
  $("#time-remaining").textContent = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  const timer = $("#timer");
  timer.classList.toggle("is-warn", remaining <= 10 * 60 && remaining > 2 * 60);
  timer.classList.toggle("is-low", remaining <= 2 * 60);
  timer.setAttribute("aria-label", `${minutes} minutes ${seconds} seconds remaining`);
  if (remaining === 300 && !updateTimer.warned5) { updateTimer.warned5 = true; toast("5 minutes remaining.", true); }
  if (remaining === 0 && !finished) {
    window.clearInterval(timerInterval);
    toast("Time is up — submitting your answers…", true, 8000);
    submitTest(true);
  }
}

/* ---------------- review & submit ---------------- */
function openReview() {
  const total = test.questions.length;
  const answeredCount = Object.keys(answers).length;
  const unanswered = total - answeredCount;
  $("#review-answered").textContent = answeredCount;
  $("#review-unanswered").textContent = unanswered;
  $("#review-flagged").textContent = flagged.size;
  $("#review-message").textContent = unanswered > 0
    ? `You still have ${unanswered} unanswered question${unanswered === 1 ? "" : "s"}. You can go back, or submit now. Once submitted, answers cannot be changed.`
    : "All questions are answered. Once submitted, answers cannot be changed.";
  $("#review-error").textContent = "";
  $("#review-rows").replaceChildren(...test.sections.map((section) => {
    const sectionQuestions = test.questions.filter((question) => question.sectionId === section.id);
    const row = document.createElement("tr");
    for (const value of [
      section.title,
      `${sectionQuestions.filter((question) => answers[question.id] !== undefined).length} / ${sectionQuestions.length}`,
      String(sectionQuestions.filter((question) => flagged.has(question.id)).length)
    ]) row.append(Object.assign(document.createElement("td"), { textContent: value }));
    return row;
  }));
  reviewDialog.showModal();
}

async function submitTest(auto = false) {
  if (submitting || !token) return;
  submitting = true;
  window.clearTimeout(saveTimer);
  const button = $("#review-submit");
  button.disabled = true;
  button.firstElementChild.textContent = "Submitting…";
  try {
    const { ok, status, data } = await api("/api/attempts/current/submit", { method: "POST", body: progressBody() });
    if (ok) return showFinished(data.name, data.message);
    if (status === 410) return handleClosed(data);
    throw new Error(data.error || "Your test could not be submitted.");
  } catch (error) {
    const message = error.message === "Failed to fetch" ? "Could not reach the server. Check the network and try again." : error.message;
    if (auto) {
      toast(`${message} Retrying…`, true, 5000);
      window.setTimeout(() => submitTest(true), 5000);
    } else {
      $("#review-error").textContent = message;
    }
  } finally {
    submitting = false;
    button.disabled = false;
    button.firstElementChild.textContent = "Submit assessment";
  }
}

/* ---------------- events ---------------- */
$("#previous-question").addEventListener("click", () => goTo(current - 1));
$("#next-question").addEventListener("click", () => {
  if (current === test.questions.length - 1) openReview();
  else goTo(current + 1);
});
$("#flag-question").addEventListener("click", () => {
  const id = test.questions[current].id;
  if (flagged.has(id)) flagged.delete(id); else flagged.add(id);
  showQuestion();
  scheduleSave();
});
$("#clear-answer").addEventListener("click", () => {
  delete answers[test.questions[current].id];
  showQuestion();
  scheduleSave();
});
$("#open-review").addEventListener("click", openReview);
$("#review-back").addEventListener("click", () => reviewDialog.close());
$("#review-submit").addEventListener("click", () => submitTest(false));
$("#new-candidate").addEventListener("click", () => {
  startForm.reset();
  $("#candidate-date").value = formatLocalDate(new Date());
  startError.textContent = "";
  showView("intro");
  $("#candidate-name").focus();
});

document.addEventListener("keydown", (event) => {
  if (views.test.hidden || finished || reviewDialog.open) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const key = event.key.toLowerCase();
  const optionCount = test.questions[current].options.length;
  const letterIndex = "abcd".indexOf(key);
  const numberIndex = "1234".indexOf(key);
  const choice = letterIndex >= 0 ? letterIndex : numberIndex;
  if (choice >= 0 && choice < optionCount) { event.preventDefault(); selectAnswer(choice); }
  else if (event.key === "ArrowRight") { event.preventDefault(); goTo(current + 1); }
  else if (event.key === "ArrowLeft") { event.preventDefault(); goTo(current - 1); }
  else if (key === "f") { event.preventDefault(); $("#flag-question").click(); }
});

// Light exam integrity: record tab/window switches and discourage copying.
document.addEventListener("visibilitychange", () => {
  if (views.test.hidden || finished) return;
  if (document.visibilityState === "hidden") {
    tabSwitches += 1;
    saveProgress();
  } else {
    toast(`Leaving the test window is recorded (${tabSwitches} time${tabSwitches === 1 ? "" : "s"}).`, true, 5000);
  }
});
for (const type of ["copy", "cut", "contextmenu"]) {
  views.test.addEventListener(type, (event) => event.preventDefault());
}
window.addEventListener("beforeunload", (event) => {
  if (!views.test.hidden && !finished) {
    saveProgress();
    event.preventDefault();
  }
});
window.setInterval(() => { if (!views.test.hidden && !finished) saveProgress(); }, 30000);

boot();

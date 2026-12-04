require("dotenv").config();

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const os = require("node:os");
const { MongoClient, ObjectId } = require("mongodb");

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "127.0.0.1";
const PUBLIC_DIR = path.join(__dirname, "public");
const MAX_BODY_BYTES = 16 * 1024;
const ADMIN_SESSION_IDLE_MS = 30 * 60 * 1000;
const ADMIN_SESSION_MAX_MS = 8 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 5;
const MONGODB_URI = process.env.MONGODB_URI;
const MONGODB_DB = process.env.MONGODB_DB || "precon_recruitment";
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || "";
const ADMIN_PASSWORD_HASH = process.env.ADMIN_PASSWORD_HASH || "";
const ADMIN_COOKIE_SECURE = process.env.ADMIN_COOKIE_SECURE === "true";
const TRUST_PROXY = process.env.TRUST_PROXY === "true";

const sections = [
  {
    id: "quantitative",
    title: "Quantitative Aptitude",
    description: "Test your basic mathematical and calculation skills.",
    questions: [
      ["What is 20% of 500?", ["50", "100", "150", "200"], 1],
      ["Find the next number: 3, 6, 12, 24, ___.", ["36", "42", "48", "52"], 2],
      ["What is 15 × 12?", ["160", "170", "180", "190"], 2],
      ["A worker completes a job in 10 days. What percentage of work is completed per day?", ["5%", "10%", "15%", "20%"], 1],
      ["What is the square root of 144?", ["10", "11", "12", "14"], 2],
      ["A product costs ₹1,000. After a 10% discount, what is the price?", ["₹800", "₹850", "₹900", "₹950"], 2],
      ["Convert 2.5 metres into millimetres.", ["250 mm", "2,500 mm", "25,000 mm", "250,000 mm"], 1],
      ["What is the average of 10, 20, 30, 40 and 50?", ["20", "25", "30", "35"], 2],
      ["If 5 workers complete a job in 10 days, how many days will 10 workers take (at the same rate)?", ["2 days", "5 days", "10 days", "20 days"], 1],
      ["What is 3/4 expressed as a percentage?", ["25%", "50%", "75%", "80%"], 2]
    ]
  },
  {
    id: "reasoning",
    title: "Logical Reasoning",
    description: "Test your logical thinking and problem-solving ability.",
    questions: [
      ["Find the odd one out.", ["Square", "Rectangle", "Triangle", "Apple"], 3],
      ["If CAT = DBU, then DOG = ?", ["EPH", "FPH", "EOG", "DPH"], 0],
      ["Find the next number: 5, 10, 15, 20, ___.", ["22", "25", "30", "35"], 1],
      ["Ravi is taller than Kumar. Kumar is taller than Arun. Who is the shortest?", ["Ravi", "Kumar", "Arun", "Cannot determine"], 2],
      ["If today is Monday, what day will it be after 10 days?", ["Wednesday", "Thursday", "Friday", "Saturday"], 1],
      ["Complete the series: 1, 4, 9, 16, ___.", ["20", "25", "30", "36"], 1],
      ["Which number is different?", ["16", "25", "36", "45"], 3],
      ["If A = 1, B = 2, C = 3, what is the value of CAB?", ["5", "6", "7", "8"], 1],
      ["Complete the series: 2, 5, 10, 17, 26, ___.", ["35", "36", "37", "38"], 2],
      ["A clock shows 3:00. What is the angle between the hour and minute hands?", ["45°", "90°", "120°", "180°"], 1]
    ]
  },
  {
    id: "english",
    title: "English & Communication",
    description: "Test your basic English grammar, vocabulary and communication skills.",
    questions: [
      ["Choose the correct spelling.", ["Engeneering", "Engineering", "Enginering", "Engeneeringg"], 1],
      ["Choose the correct sentence.", ["He go to office.", "He going to office.", "He goes to office.", "He gone to office."], 2],
      ["What is the opposite of “Increase”?", ["Improve", "Decrease", "Develop", "Expand"], 1],
      ["What is the synonym of “Quick”?", ["Slow", "Fast", "Weak", "Late"], 1],
      ["Fill in the blank: I ___ working in an engineering company.", ["Is", "Are", "Am", "Be"], 2],
      ["Choose the plural form of “Analysis”.", ["Analysises", "Analysis", "Analyses", "Analys"], 2],
      ["Choose the correct past tense of “Build”.", ["Builded", "Built", "Building", "Builds"], 1],
      ["Fill in the blank: She is good ___ mathematics.", ["In", "On", "At", "By"], 2],
      ["What does “Deadline” mean?", ["Starting time", "Final time limit", "Break time", "Meeting time"], 1],
      ["Choose the correct sentence.", ["I have completed the drawing.", "I has completed the drawing.", "I completing the drawing.", "I completes the drawing."], 0]
    ]
  },
  {
    id: "engineering",
    title: "General Engineering Knowledge",
    description: "Test your basic engineering concepts, measurements and technical awareness.",
    questions: [
      ["What is the SI unit of force?", ["Joule", "Newton", "Watt", "Pascal"], 1],
      ["What is the full form of CAD?", ["Computer Aided Design", "Computer Automatic Drawing", "Central Aided Design", "Computer Analysis Data"], 0],
      ["Which software is commonly used for structural steel detailing?", ["Photoshop", "Tekla Structures", "MS Paint", "PowerPoint"], 1],
      ["What is the SI unit of pressure?", ["Newton", "Pascal", "Joule", "Metre"], 1],
      ["How many millimetres are there in one metre?", ["10", "100", "1,000", "10,000"], 2],
      ["What is the standard angle of a straight line?", ["45°", "60°", "90°", "180°"], 3],
      ["Which instrument is used to measure external and internal dimensions accurately?", ["Hammer", "Vernier Caliper", "Screwdriver", "Spanner"], 1],
      ["What is the main purpose of a structural beam?", ["To support loads", "To decorate buildings", "To paint structures", "To reduce building height"], 0],
      ["What is the SI unit of stress?", ["Pascal", "Newton", "Watt", "Metre"], 0],
      ["Which material is commonly used for structural steel construction?", ["Wood", "Glass", "Steel", "Plastic"], 2]
    ]
  },
  {
    id: "strength",
    title: "Strength of Materials (Mechanical)",
    description: "Choose the correct answer for each basic Strength of Materials question.",
    questions: [
      ["What is stress?", ["Force per unit area", "Force × Area", "Length per unit area", "Mass × Volume"], 0],
      ["What is strain?", ["Change in length / Original length", "Load / Area", "Force / Length", "Area / Load"], 0],
      ["Which type of stress occurs when a material is pulled?", ["Compressive stress", "Tensile stress", "Shear stress", "Bending stress"], 1],
      ["Which type of stress occurs when a material is compressed?", ["Tensile stress", "Shear stress", "Compressive stress", "Torsional stress"], 2],
      ["Which beam is fixed at one end and free at the other end?", ["Simply Supported Beam", "Cantilever Beam", "Fixed Beam", "Continuous Beam"], 1],
      ["What is the SI unit of bending moment?", ["Newton", "Newton-metre", "Pascal", "Kilogram"], 1],
      ["Which property allows a material to return to its original shape after removing the load?", ["Hardness", "Elasticity", "Plasticity", "Brittleness"], 1],
      ["Which instrument is used to measure the diameter of a shaft accurately?", ["Steel Rule", "Micrometer", "Hammer", "Spanner"], 1],
      ["What is the neutral axis in a beam?", ["Axis of maximum stress", "Axis where bending stress is zero", "Axis of maximum load", "Axis of maximum deflection"], 1],
      ["What is the main purpose of a factor of safety?", ["Reduce material strength", "Ensure safety in design", "Increase material weight", "Increase deformation"], 1]
    ]
  }
];

const questions = sections.flatMap((section, sectionIndex) =>
  section.questions.map(([text, options, answer], questionIndex) => ({
    id: sectionIndex * 10 + questionIndex + 1,
    sectionId: section.id,
    sectionTitle: section.title,
    text,
    options,
    answer
  }))
);

const TEST_DURATION_MS = 60 * 60 * 1000;
const SUBMIT_GRACE_MS = 2 * 60 * 1000;
const ATTEMPT_SWEEP_MS = 30 * 1000;

let mongoClient;
let database;
let submissionsCollection;
let attemptsCollection;
let countersCollection;
let testSections = sections;
let testQuestions = questions;
let questionById = new Map();
let sectionBaseOrder = new Map();
const adminSessions = new Map();
const loginAttempts = new Map();

function getPasswordHashParts() {
  const match = /^scrypt\$([a-f0-9]{32})\$([a-f0-9]{128})$/i.exec(ADMIN_PASSWORD_HASH);
  if (!match) {
    throw new Error("Admin login is not configured. Run npm.cmd run admin:setup to set a username and password.");
  }
  if (!ADMIN_USERNAME || ADMIN_USERNAME.length > 64) {
    throw new Error("Admin login is not configured. Run npm.cmd run admin:setup to set a username and password.");
  }
  return { salt: Buffer.from(match[1], "hex"), hash: Buffer.from(match[2], "hex") };
}

function safeEqualStrings(left, right) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function verifyPassword(password, salt, expectedHash) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, expectedHash.length, { N: 16384, r: 8, p: 1 }, (error, derivedKey) => {
      if (error) return reject(error);
      return resolve(crypto.timingSafeEqual(derivedKey, expectedHash));
    });
  });
}

function getCookie(request, name) {
  const cookies = request.headers.cookie || "";
  const entry = cookies.split(";").map((cookie) => cookie.trim()).find((cookie) => cookie.startsWith(`${name}=`));
  return entry ? entry.slice(name.length + 1) : "";
}

function setSessionCookie(response, token) {
  const secure = ADMIN_COOKIE_SECURE ? "; Secure" : "";
  response.setHeader("Set-Cookie", `precon_admin=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${ADMIN_SESSION_MAX_MS / 1000}${secure}`);
}

function clearSessionCookie(response) {
  const secure = ADMIN_COOKIE_SECURE ? "; Secure" : "";
  response.setHeader("Set-Cookie", `precon_admin=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`);
}

function getAdminSession(request) {
  const token = getCookie(request, "precon_admin");
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const session = adminSessions.get(tokenHash);
  if (!session) return null;
  const now = Date.now();
  if (now >= session.idleExpiresAt || now >= session.absoluteExpiresAt) {
    adminSessions.delete(tokenHash);
    return null;
  }
  session.idleExpiresAt = Math.min(now + ADMIN_SESSION_IDLE_MS, session.absoluteExpiresAt);
  return { tokenHash, session };
}

function hasSameOrigin(request) {
  const origin = request.headers.origin;
  if (!origin || !request.headers.host) return false;
  try {
    const url = new URL(origin);
    const forwardedProtocol = TRUST_PROXY && typeof request.headers["x-forwarded-proto"] === "string"
      ? request.headers["x-forwarded-proto"].split(",")[0].trim()
      : "";
    if (TRUST_PROXY && ADMIN_COOKIE_SECURE && forwardedProtocol !== "https") return false;
    const protocol = forwardedProtocol === "https" || forwardedProtocol === "http"
      ? `${forwardedProtocol}:`
      : request.socket.encrypted ? "https:" : "http:";
    return url.host === request.headers.host && url.protocol === protocol;
  } catch {
    return false;
  }
}

function getLoginAttempt(ip) {
  const now = Date.now();
  for (const [address, attempts] of loginAttempts) {
    if (now >= attempts.resetAt) loginAttempts.delete(address);
  }
  let attempts = loginAttempts.get(ip);
  if (!attempts || now >= attempts.resetAt) {
    attempts = { count: 0, resetAt: now + LOGIN_WINDOW_MS };
    loginAttempts.set(ip, attempts);
  }
  return attempts;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/* ------------------------------------------------------------------ */
/* Randomised question layout                                          */
/* ------------------------------------------------------------------ */

function cryptoShuffle(list) {
  const copy = [...list];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = crypto.randomInt(index + 1);
    [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
  }
  return copy;
}

function rotate(list, by) {
  if (list.length === 0) return [];
  const shift = ((by % list.length) + list.length) % list.length;
  return [...list.slice(shift), ...list.slice(0, shift)];
}

// A fresh random base order per section every time the server starts.
function buildBaseOrders() {
  sectionBaseOrder = new Map(testSections.map((section) => [
    section.id,
    cryptoShuffle(testQuestions.filter((question) => question.sectionId === section.id).map((question) => question.id))
  ]));
}

// Each new attempt gets the next sequence number. The section order and the question
// order inside every section are rotated by that number, so candidates who start one
// after another (e.g. side-by-side systems) never see the same question at the same
// position — guaranteed for any 10 consecutive candidates. Answer options are also
// shuffled independently for every candidate.
function buildAttemptLayout(seq) {
  const sectionOrder = rotate(testSections.map((section) => section.id), seq);
  const order = sectionOrder.flatMap((sectionId) => rotate(sectionBaseOrder.get(sectionId) || [], seq));
  const optionOrders = {};
  for (const questionId of order) {
    optionOrders[questionId] = cryptoShuffle(questionById.get(String(questionId)).options.map((_, index) => index));
  }
  return { sectionOrder, order, optionOrders };
}

async function nextAttemptSequence() {
  const counter = await countersCollection.findOneAndUpdate(
    { _id: "attempt_seq" },
    { $inc: { value: 1 } },
    { upsert: true, returnDocument: "after" }
  );
  return counter.value;
}

/* ------------------------------------------------------------------ */
/* Database                                                            */
/* ------------------------------------------------------------------ */

async function connectToDatabase() {
  getPasswordHashParts();
  if (!MONGODB_URI) {
    throw new Error("MONGODB_URI is not set. Copy .env.example to .env and add your MongoDB Atlas connection string.");
  }

  mongoClient = new MongoClient(MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  await mongoClient.connect();
  database = mongoClient.db(MONGODB_DB);
  const sectionsCollection = database.collection("test_sections");
  const questionsCollection = database.collection("test_questions");
  submissionsCollection = database.collection("test_submissions");
  attemptsCollection = database.collection("test_attempts");
  countersCollection = database.collection("counters");

  if (await sectionsCollection.countDocuments() === 0) {
    await sectionsCollection.insertMany(sections.map((section, index) => ({
      id: section.id,
      title: section.title,
      description: section.description,
      startQuestion: index * 10 + 1,
      questionCount: section.questions.length
    })));
  }
  if (await questionsCollection.countDocuments() === 0) {
    await questionsCollection.insertMany(questions);
  }

  testSections = await sectionsCollection.find({}, { projection: { _id: 0 } }).sort({ startQuestion: 1 }).toArray();
  testQuestions = await questionsCollection.find({}, { projection: { _id: 0 } }).sort({ id: 1 }).toArray();

  const sectionIds = new Set(testSections.map((section) => section.id));
  if (testSections.length !== 5 || testQuestions.length !== 50 ||
      testSections.some((section) => !section.id || !section.title || !section.description) ||
      testQuestions.some((question) =>
        !Number.isInteger(question.id) ||
        !sectionIds.has(question.sectionId) ||
        typeof question.text !== "string" ||
        !Array.isArray(question.options) ||
        question.options.length !== 4 ||
        !Number.isInteger(question.answer) ||
        question.answer < 0 ||
        question.answer >= question.options.length
      )) {
    throw new Error("MongoDB question data must contain 5 valid sections and 50 valid questions.");
  }

  questionById = new Map(testQuestions.map((question) => [String(question.id), question]));
  buildBaseOrders();

  await Promise.all([
    submissionsCollection.createIndex({ submittedAt: -1 }),
    submissionsCollection.createIndex({ name: 1, college: 1, department: 1 }),
    submissionsCollection.createIndex({ department: 1 }),
    submissionsCollection.createIndex({ attemptId: 1 }, { unique: true, partialFilterExpression: { attemptId: { $exists: true } } }),
    attemptsCollection.createIndex({ tokenHash: 1 }, { unique: true }),
    attemptsCollection.createIndex({ status: 1, endsAt: 1 })
  ]);
}

/* ------------------------------------------------------------------ */
/* HTTP helpers                                                        */
/* ------------------------------------------------------------------ */

function sendJson(response, statusCode, data) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer"
  });
  response.end(JSON.stringify(data));
}

function readRequestBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
      if (Buffer.byteLength(body) > MAX_BODY_BYTES) {
        reject(new Error("Request body is too large."));
        request.destroy();
      }
    });
    request.on("end", () => resolve(body));
    request.on("error", reject);
  });
}

async function readJson(request) {
  const body = await readRequestBody(request);
  try {
    const value = JSON.parse(body);
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

/* ------------------------------------------------------------------ */
/* Candidate attempts                                                  */
/* ------------------------------------------------------------------ */

function validateCandidate(details) {
  const name = typeof details.name === "string" ? details.name.trim() : "";
  if (!name || name.length > 100) return { error: "Enter a name of 1 to 100 characters." };
  const college = typeof details.college === "string" ? details.college.trim() : "";
  if (!college || college.length > 150) return { error: "Enter a college name of 1 to 150 characters." };
  const department = typeof details.department === "string" ? details.department.trim() : "";
  if (!department || department.length > 100) return { error: "Enter a department of 1 to 100 characters." };
  const date = typeof details.date === "string" ? details.date : "";
  const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00.000Z`) : null;
  if (!parsedDate || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) {
    return { error: "Enter a valid assessment date." };
  }
  return { value: { name, college, department, date } };
}

function attemptPayload(attempt) {
  const sectionsById = new Map(testSections.map((section) => [section.id, section]));
  const answers = {};
  for (const [questionId, original] of Object.entries(attempt.answers || {})) {
    const order = attempt.optionOrders[questionId];
    if (order) answers[questionId] = order.indexOf(original);
  }
  return {
    status: attempt.status,
    candidate: { name: attempt.name, college: attempt.college, department: attempt.department, date: attempt.date },
    sections: attempt.sectionOrder.map((sectionId) => {
      const section = sectionsById.get(sectionId);
      return { id: section.id, title: section.title, description: section.description };
    }),
    questions: attempt.order.map((questionId) => {
      const question = questionById.get(String(questionId));
      return {
        id: question.id,
        sectionId: question.sectionId,
        text: question.text,
        options: attempt.optionOrders[questionId].map((index) => question.options[index])
      };
    }),
    answers,
    flagged: attempt.flagged || [],
    tabSwitches: attempt.tabSwitches || 0,
    durationMs: TEST_DURATION_MS,
    remainingMs: Math.max(0, attempt.endsAt.getTime() - Date.now())
  };
}

// Converts answers sent by the browser (displayed option index) into original option indexes.
function parseProgress(attempt, body) {
  const update = {};
  if (body.answers !== undefined) {
    if (!body.answers || typeof body.answers !== "object" || Array.isArray(body.answers)) {
      return { error: "Please submit valid answers." };
    }
    const answers = {};
    for (const [questionId, shown] of Object.entries(body.answers)) {
      const order = attempt.optionOrders[questionId];
      if (!order || !Number.isInteger(shown) || shown < 0 || shown >= order.length) {
        return { error: "One or more submitted answers are invalid." };
      }
      answers[questionId] = order[shown];
    }
    update.answers = answers;
  }
  if (Array.isArray(body.flagged)) {
    update.flagged = [...new Set(body.flagged.filter((id) => Number.isInteger(id) && attempt.optionOrders[id]))];
  }
  if (Number.isInteger(body.tabSwitches) && body.tabSwitches >= 0 && body.tabSwitches <= 100000) {
    update.tabSwitches = Math.max(attempt.tabSwitches || 0, body.tabSwitches);
  }
  return { update };
}

async function getRequestAttempt(request) {
  const token = request.headers["x-attempt-token"];
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) return null;
  return attemptsCollection.findOne({ tokenHash: hashToken(token) });
}

function isPastGrace(attempt) {
  return Date.now() > attempt.endsAt.getTime() + SUBMIT_GRACE_MS;
}

function closedAttemptResponse(response, attempt) {
  if (attempt.status === "cancelled") {
    return sendJson(response, 410, { code: "cancelled", error: "This assessment was closed by the recruitment team. Please contact the invigilator." });
  }
  return sendJson(response, 410, { code: "submitted", name: attempt.name, message: SUBMITTED_MESSAGE });
}

const SUBMITTED_MESSAGE = "Thank you for taking the time to complete the PRECON recruitment assessment. Our recruitment team will review your submission and contact you about the next steps.";

async function finalizeAttempt(attemptId, submittedBy) {
  const now = new Date();
  const attempt = await attemptsCollection.findOneAndUpdate(
    { _id: attemptId, status: "in_progress" },
    { $set: { status: "submitted", submittedAt: now, submittedBy } },
    { returnDocument: "after" }
  );
  if (!attempt) return null;

  const answers = attempt.answers || {};
  let score = 0;
  const sectionScores = testSections.map((section) => {
    const sectionQuestions = testQuestions.filter((question) => question.sectionId === section.id);
    const correct = sectionQuestions.reduce((total, question) =>
      total + (answers[String(question.id)] === question.answer ? 1 : 0), 0);
    score += correct;
    return { id: section.id, title: section.title, score: correct, total: sectionQuestions.length };
  });
  const finishedAt = Math.min(now.getTime(), attempt.endsAt.getTime());
  const submission = {
    name: attempt.name,
    college: attempt.college,
    department: attempt.department,
    date: attempt.date,
    score,
    total: testQuestions.length,
    percentage: Math.round((score / testQuestions.length) * 100),
    sectionScores,
    answers,
    flagged: attempt.flagged || [],
    tabSwitches: attempt.tabSwitches || 0,
    startedAt: attempt.startedAt,
    durationSeconds: Math.max(0, Math.round((finishedAt - attempt.startedAt.getTime()) / 1000)),
    submittedBy,
    attemptId: attempt._id,
    attemptSeq: attempt.seq,
    submittedAt: now
  };
  try {
    const result = await submissionsCollection.insertOne(submission);
    await attemptsCollection.updateOne({ _id: attempt._id }, { $set: { submissionId: result.insertedId } });
  } catch (error) {
    await attemptsCollection.updateOne(
      { _id: attempt._id },
      { $set: { status: "in_progress" }, $unset: { submittedAt: "", submittedBy: "" } }
    );
    throw error;
  }
  return submission;
}

async function sweepExpiredAttempts() {
  const cutoff = new Date(Date.now() - SUBMIT_GRACE_MS);
  const expired = await attemptsCollection.find(
    { status: "in_progress", endsAt: { $lt: cutoff } },
    { projection: { _id: 1 } }
  ).limit(200).toArray();
  for (const attempt of expired) {
    await finalizeAttempt(attempt._id, "timeout").catch((error) => console.error("Unable to auto-submit attempt:", error));
  }
}

async function handleCandidateApi(request, response, url) {
  if (request.method === "POST" && url.pathname === "/api/attempts") {
    const body = await readJson(request);
    if (!body) return sendJson(response, 400, { error: "Please enter your details." });
    const candidate = validateCandidate(body);
    if (candidate.error) return sendJson(response, 400, { error: candidate.error });

    const seq = await nextAttemptSequence();
    const token = crypto.randomBytes(32).toString("hex");
    const now = new Date();
    const attempt = {
      ...candidate.value,
      ...buildAttemptLayout(seq),
      tokenHash: hashToken(token),
      seq,
      status: "in_progress",
      answers: {},
      flagged: [],
      tabSwitches: 0,
      startedAt: now,
      endsAt: new Date(now.getTime() + TEST_DURATION_MS),
      lastSeenAt: now,
      ip: request.socket.remoteAddress || ""
    };
    await attemptsCollection.insertOne(attempt);
    return sendJson(response, 201, { token, ...attemptPayload(attempt) });
  }

  if (!url.pathname.startsWith("/api/attempts/current")) return false;
  const attempt = await getRequestAttempt(request);
  if (!attempt) return sendJson(response, 404, { code: "not_found", error: "This assessment session could not be found." });

  if (attempt.status === "in_progress" && isPastGrace(attempt)) {
    await finalizeAttempt(attempt._id, "timeout");
    return closedAttemptResponse(response, { ...attempt, status: "submitted" });
  }
  if (attempt.status !== "in_progress") return closedAttemptResponse(response, attempt);

  if (request.method === "GET" && url.pathname === "/api/attempts/current") {
    await attemptsCollection.updateOne({ _id: attempt._id }, { $set: { lastSeenAt: new Date() } });
    return sendJson(response, 200, attemptPayload(attempt));
  }

  if ((request.method === "PUT" && url.pathname === "/api/attempts/current/progress") ||
      (request.method === "POST" && url.pathname === "/api/attempts/current/submit")) {
    const body = await readJson(request);
    if (!body) return sendJson(response, 400, { error: "Please submit valid test data." });
    const progress = parseProgress(attempt, body);
    if (progress.error) return sendJson(response, 400, { error: progress.error });
    await attemptsCollection.updateOne(
      { _id: attempt._id, status: "in_progress" },
      { $set: { ...progress.update, lastSeenAt: new Date() } }
    );
    if (url.pathname.endsWith("/progress")) {
      return sendJson(response, 200, { saved: true, remainingMs: Math.max(0, attempt.endsAt.getTime() - Date.now()) });
    }
    await finalizeAttempt(attempt._id, Date.now() >= attempt.endsAt.getTime() ? "timeout" : "candidate");
    return sendJson(response, 200, { name: attempt.name, message: SUBMITTED_MESSAGE });
  }
  return sendJson(response, 404, { error: "Endpoint not found." });
}

/* ------------------------------------------------------------------ */
/* Admin                                                               */
/* ------------------------------------------------------------------ */

async function handleAdminLogin(request, response) {
  if (!hasSameOrigin(request)) return sendJson(response, 403, { error: "This sign-in request could not be verified." });
  const ip = request.socket.remoteAddress || "unknown";
  const attempts = getLoginAttempt(ip);
  if (attempts.count >= MAX_LOGIN_ATTEMPTS) {
    response.setHeader("Retry-After", String(Math.ceil((attempts.resetAt - Date.now()) / 1000)));
    return sendJson(response, 429, { error: "Too many sign-in attempts. Please try again in 15 minutes." });
  }
  attempts.count += 1;

  const credentials = await readJson(request);
  if (!credentials) return sendJson(response, 400, { error: "Please enter your username and password." });
  const username = typeof credentials.username === "string" ? credentials.username : "";
  const password = typeof credentials.password === "string" ? credentials.password : "";
  if (username.length > 64 || password.length > 256) {
    return sendJson(response, 401, { error: "Incorrect username or password." });
  }

  const { salt, hash } = getPasswordHashParts();
  const passwordMatches = await verifyPassword(password, salt, hash);
  if (!safeEqualStrings(username, ADMIN_USERNAME) || !passwordMatches) {
    return sendJson(response, 401, { error: "Incorrect username or password." });
  }

  attempts.count = 0;
  const now = Date.now();
  for (const [token, session] of adminSessions) {
    if (now >= session.idleExpiresAt || now >= session.absoluteExpiresAt) adminSessions.delete(token);
  }
  if (adminSessions.size >= 1000) {
    return sendJson(response, 503, { error: "Administrator sessions are temporarily full. Please try again shortly." });
  }

  const token = crypto.randomBytes(32).toString("hex");
  adminSessions.set(hashToken(token), {
    idleExpiresAt: now + ADMIN_SESSION_IDLE_MS,
    absoluteExpiresAt: now + ADMIN_SESSION_MAX_MS
  });
  setSessionCookie(response, token);
  return sendJson(response, 200, { authenticated: true });
}

function parseSubmissionFilter(params) {
  const filter = {};
  const query = (params.get("search") || "").trim().slice(0, 100);
  if (query) {
    filter.$or = ["name", "college", "department"].map((field) => ({
      [field]: { $regex: escapeRegex(query), $options: "i" }
    }));
  }
  const department = (params.get("department") || "").trim().slice(0, 100);
  if (department) filter.department = department;
  const from = params.get("from") || "";
  const to = params.get("to") || "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(from) || /^\d{4}-\d{2}-\d{2}$/.test(to)) {
    filter.date = {};
    if (/^\d{4}-\d{2}-\d{2}$/.test(from)) filter.date.$gte = from;
    if (/^\d{4}-\d{2}-\d{2}$/.test(to)) filter.date.$lte = to;
  }
  return filter;
}

const SORTS = {
  recent: { submittedAt: -1 },
  score: { percentage: -1, submittedAt: -1 },
  lowest: { percentage: 1, submittedAt: -1 },
  name: { name: 1, submittedAt: -1 }
};

function csvCell(value) {
  const text = value === null || value === undefined ? "" : String(value);
  const safeText = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safeText.replace(/"/g, '""')}"`;
}

function waitForCsvDrain(response) {
  return new Promise((resolve) => {
    const onDrain = () => { cleanup(); resolve(true); };
    const onClose = () => { cleanup(); resolve(false); };
    const cleanup = () => {
      response.removeListener("drain", onDrain);
      response.removeListener("close", onClose);
    };
    response.once("drain", onDrain);
    response.once("close", onClose);
  });
}

async function exportSubmissionsCsv(response, params) {
  const filter = parseSubmissionFilter(params);
  const sort = SORTS[params.get("sort")] || SORTS.recent;
  const columns = ["Candidate name", "College", "Department", "Assessment date", "Submitted at", "Score", "Total", "Percentage",
    ...testSections.map((section) => section.title), "Time taken (min)", "Tab switches", "Submitted by"];
  response.writeHead(200, {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": 'attachment; filename="precon-submissions.csv"',
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  response.write(`﻿${columns.map(csvCell).join(",")}\r\n`);
  const cursor = submissionsCollection.find(filter, {
    projection: { answers: 0 }
  }).sort(sort);
  try {
    for await (const submission of cursor) {
      const sectionScoreById = new Map((submission.sectionScores || []).map((section) => [section.id, `${section.score}/${section.total}`]));
      const values = [
        submission.name,
        submission.college,
        submission.department,
        submission.date,
        submission.submittedAt instanceof Date ? submission.submittedAt.toISOString() : submission.submittedAt,
        submission.score,
        submission.total,
        submission.percentage,
        ...testSections.map((section) => sectionScoreById.get(section.id) || ""),
        Number.isFinite(submission.durationSeconds) ? (submission.durationSeconds / 60).toFixed(1) : "",
        submission.tabSwitches ?? "",
        submission.submittedBy || ""
      ];
      if (!response.write(`${values.map(csvCell).join(",")}\r\n`)) {
        const writable = await waitForCsvDrain(response);
        if (!writable) {
          await cursor.close();
          return;
        }
      }
    }
    response.end();
  } catch (error) {
    await cursor.close();
    throw error;
  }
}

async function listSubmissions(response, params) {
  const pageValue = Number.parseInt(params.get("page") || "1", 10);
  const limitValue = Number.parseInt(params.get("limit") || "12", 10);
  const requestedPage = Number.isInteger(pageValue) ? Math.max(1, pageValue) : 1;
  const limit = Number.isInteger(limitValue) ? Math.max(1, Math.min(limitValue, 100)) : 12;
  const filter = parseSubmissionFilter(params);
  const sort = SORTS[params.get("sort")] || SORTS.recent;
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const [facets] = await submissionsCollection.aggregate([
    { $match: filter },
    {
      $facet: {
        summary: [{
          $group: {
            _id: null,
            total: { $sum: 1 },
            average: { $avg: "$percentage" },
            highest: { $max: "$percentage" },
            today: { $sum: { $cond: [{ $gte: ["$submittedAt", startOfToday] }, 1, 0] } },
            lastSevenDays: { $sum: { $cond: [{ $gte: ["$submittedAt", since] }, 1, 0] } }
          }
        }],
        sections: [
          { $unwind: "$sectionScores" },
          { $group: { _id: "$sectionScores.id", score: { $sum: "$sectionScores.score" }, total: { $sum: "$sectionScores.total" } } }
        ],
        bands: [{
          $bucket: { groupBy: "$percentage", boundaries: [0, 40, 60, 80, 101], default: "other", output: { count: { $sum: 1 } } }
        }]
      }
    }
  ]).toArray();

  const summary = facets.summary[0] || { total: 0, average: 0, highest: 0, today: 0, lastSevenDays: 0 };
  const total = summary.total;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(requestedPage, totalPages);
  const offset = (page - 1) * limit;

  const [submissions, departments, live] = await Promise.all([
    submissionsCollection.find(filter, {
      projection: { name: 1, college: 1, department: 1, date: 1, score: 1, total: 1, percentage: 1, submittedAt: 1, sectionScores: 1, tabSwitches: 1, durationSeconds: 1, submittedBy: 1 }
    }).sort(sort).skip(offset).limit(limit).toArray(),
    submissionsCollection.distinct("department"),
    attemptsCollection.countDocuments({ status: "in_progress" })
  ]);

  const sectionTotals = new Map(facets.sections.map((section) => [section._id, section]));
  return sendJson(response, 200, {
    submissions: submissions.map((submission) => ({
      id: submission._id.toString(),
      name: submission.name,
      college: submission.college || "",
      department: submission.department || "",
      date: submission.date || "",
      score: submission.score,
      total: submission.total,
      percentage: submission.percentage,
      submittedAt: submission.submittedAt,
      sectionScores: submission.sectionScores || [],
      tabSwitches: submission.tabSwitches ?? null,
      durationSeconds: submission.durationSeconds ?? null,
      submittedBy: submission.submittedBy || ""
    })),
    stats: {
      total,
      today: summary.today,
      lastSevenDays: summary.lastSevenDays,
      averagePercentage: Math.round(summary.average || 0),
      highestPercentage: summary.highest || 0,
      live,
      sections: testSections.map((section) => {
        const totals = sectionTotals.get(section.id);
        return { id: section.id, title: section.title, percentage: totals && totals.total ? Math.round((totals.score / totals.total) * 100) : 0 };
      }),
      bands: [0, 40, 60, 80].map((boundary) => facets.bands.find((band) => band._id === boundary)?.count || 0)
    },
    departments: departments.filter((department) => typeof department === "string" && department).sort((a, b) => a.localeCompare(b)).slice(0, 300),
    page,
    limit,
    total,
    totalPages,
    start: total ? offset + 1 : 0,
    end: Math.min(offset + submissions.length, total)
  });
}

async function getSubmissionDetail(response, id) {
  const submission = await submissionsCollection.findOne({ _id: new ObjectId(id) });
  if (!submission) return sendJson(response, 404, { error: "This submission could not be found." });
  const selectedAnswers = submission.answers || {};
  const flagged = new Set(submission.flagged || []);
  const answers = testQuestions.map((question) => {
    const selectedOption = Object.prototype.hasOwnProperty.call(selectedAnswers, String(question.id))
      ? selectedAnswers[String(question.id)]
      : null;
    return {
      id: question.id,
      sectionId: question.sectionId,
      sectionTitle: question.sectionTitle,
      text: question.text,
      options: question.options,
      selectedOption,
      correctOption: question.answer,
      flagged: flagged.has(question.id)
    };
  });
  return sendJson(response, 200, {
    id,
    name: submission.name,
    college: submission.college || "",
    department: submission.department || "",
    date: submission.date || "",
    score: submission.score,
    total: submission.total,
    percentage: submission.percentage,
    submittedAt: submission.submittedAt,
    startedAt: submission.startedAt || null,
    durationSeconds: submission.durationSeconds ?? null,
    tabSwitches: submission.tabSwitches ?? null,
    submittedBy: submission.submittedBy || "",
    sectionScores: submission.sectionScores || [],
    answers
  });
}

async function listLiveAttempts(response) {
  const attempts = await attemptsCollection.find(
    { status: "in_progress" },
    { projection: { name: 1, college: 1, department: 1, seq: 1, startedAt: 1, endsAt: 1, lastSeenAt: 1, tabSwitches: 1, answers: 1, flagged: 1, ip: 1 } }
  ).sort({ startedAt: -1 }).limit(300).toArray();
  const now = Date.now();
  return sendJson(response, 200, {
    serverTime: new Date(now),
    attempts: attempts.map((attempt) => ({
      id: attempt._id.toString(),
      name: attempt.name,
      college: attempt.college,
      department: attempt.department,
      seq: attempt.seq,
      startedAt: attempt.startedAt,
      lastSeenAt: attempt.lastSeenAt,
      remainingMs: Math.max(0, attempt.endsAt.getTime() - now),
      answered: Object.keys(attempt.answers || {}).length,
      flagged: (attempt.flagged || []).length,
      total: testQuestions.length,
      tabSwitches: attempt.tabSwitches || 0,
      ip: (attempt.ip || "").replace(/^::ffff:/, "")
    }))
  });
}

function getCandidateUrl() {
  if (HOST !== "0.0.0.0" && HOST !== "::") return `http://${HOST}:${PORT}/`;
  for (const addresses of Object.values(os.networkInterfaces())) {
    for (const address of addresses || []) {
      if (address.family === "IPv4" && !address.internal) return `http://${address.address}:${PORT}/`;
    }
  }
  return `http://localhost:${PORT}/`;
}

async function handleAdminApi(request, response, url) {
  if (request.method === "GET" && url.pathname === "/api/admin/session") {
    if (!getAdminSession(request)) return sendJson(response, 200, { authenticated: false });
    return sendJson(response, 200, { authenticated: true, username: ADMIN_USERNAME, candidateUrl: getCandidateUrl() });
  }
  if (request.method === "POST" && url.pathname === "/api/admin/login") {
    return handleAdminLogin(request, response);
  }
  if (request.method === "POST" && url.pathname === "/api/admin/logout") {
    if (!hasSameOrigin(request)) return sendJson(response, 403, { error: "This sign-out request could not be verified." });
    const session = getAdminSession(request);
    if (session) adminSessions.delete(session.tokenHash);
    clearSessionCookie(response);
    return sendJson(response, 200, { authenticated: false });
  }

  const session = getAdminSession(request);
  if (!session) return sendJson(response, 401, { error: "Please sign in again to continue." });
  if (request.method !== "GET" && !hasSameOrigin(request)) {
    return sendJson(response, 403, { error: "This request could not be verified." });
  }

  if (request.method === "GET" && url.pathname === "/api/admin/submissions.csv") {
    return exportSubmissionsCsv(response, url.searchParams);
  }
  if (request.method === "GET" && url.pathname === "/api/admin/submissions") {
    return listSubmissions(response, url.searchParams);
  }
  if (request.method === "GET" && url.pathname === "/api/admin/live") {
    return listLiveAttempts(response);
  }
  if (request.method === "GET" && url.pathname === "/api/admin/questions") {
    return sendJson(response, 200, {
      sections: testSections.map(({ id, title, description }) => ({ id, title, description })),
      questions: testQuestions.map(({ id, sectionId, text, options, answer }) => ({ id, sectionId, text, options, answer }))
    });
  }

  const submissionMatch = /^\/api\/admin\/submissions\/([a-f0-9]{24})$/i.exec(url.pathname);
  if (submissionMatch && request.method === "GET") return getSubmissionDetail(response, submissionMatch[1]);
  if (submissionMatch && request.method === "DELETE") {
    const result = await submissionsCollection.deleteOne({ _id: new ObjectId(submissionMatch[1]) });
    if (!result.deletedCount) return sendJson(response, 404, { error: "This submission could not be found." });
    return sendJson(response, 200, { deleted: true });
  }

  const attemptMatch = /^\/api\/admin\/attempts\/([a-f0-9]{24})(\/submit)?$/i.exec(url.pathname);
  if (attemptMatch && request.method === "POST" && attemptMatch[2]) {
    const submission = await finalizeAttempt(new ObjectId(attemptMatch[1]), "admin");
    if (!submission) return sendJson(response, 409, { error: "This assessment is no longer in progress." });
    return sendJson(response, 200, { submitted: true });
  }
  if (attemptMatch && request.method === "DELETE" && !attemptMatch[2]) {
    const result = await attemptsCollection.updateOne(
      { _id: new ObjectId(attemptMatch[1]), status: "in_progress" },
      { $set: { status: "cancelled", cancelledAt: new Date() } }
    );
    if (!result.modifiedCount) return sendJson(response, 409, { error: "This assessment is no longer in progress." });
    return sendJson(response, 200, { cancelled: true });
  }
  return sendJson(response, 404, { error: "Admin endpoint not found." });
}

/* ------------------------------------------------------------------ */
/* Static files and server                                             */
/* ------------------------------------------------------------------ */

const STATIC_FILES = {
  "/": [path.join(PUBLIC_DIR, "index.html"), "text/html; charset=utf-8"],
  "/index.html": [path.join(PUBLIC_DIR, "index.html"), "text/html; charset=utf-8"],
  "/styles.css": [path.join(PUBLIC_DIR, "styles.css"), "text/css; charset=utf-8"],
  "/app.js": [path.join(PUBLIC_DIR, "app.js"), "text/javascript; charset=utf-8"],
  "/admin": [path.join(PUBLIC_DIR, "admin.html"), "text/html; charset=utf-8"],
  "/admin/": [path.join(PUBLIC_DIR, "admin.html"), "text/html; charset=utf-8"],
  "/admin/index.html": [path.join(PUBLIC_DIR, "admin.html"), "text/html; charset=utf-8"],
  "/admin.css": [path.join(PUBLIC_DIR, "admin.css"), "text/css; charset=utf-8"],
  "/admin.js": [path.join(PUBLIC_DIR, "admin.js"), "text/javascript; charset=utf-8"],
  "/logo.png": [path.join(__dirname, "LOGO", "Logo.png"), "image/png"]
};

function serveStatic(pathname, response) {
  const file = STATIC_FILES[pathname];
  if (!file) {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return response.end("Not found");
  }

  fs.readFile(file[0], (error, content) => {
    if (error) {
      console.error(`Unable to read ${file[0]}:`, error);
      response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      return response.end("Unable to load the page.");
    }
    response.writeHead(200, {
      "Content-Type": file[1],
      "Cache-Control": file[1].startsWith("image/") ? "public, max-age=86400" : "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "X-Frame-Options": "DENY",
      "Content-Security-Policy": "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; script-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
    });
    response.end(content);
  });
}

const server = http.createServer((request, response) => {
  const handleRequest = async () => {
    const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
    if (url.pathname.startsWith("/api/admin/")) {
      const handled = await handleAdminApi(request, response, url);
      if (handled !== false) return;
    }
    if (url.pathname.startsWith("/api/attempts")) {
      const handled = await handleCandidateApi(request, response, url);
      if (handled !== false) return;
    }
    if (url.pathname.startsWith("/api/")) {
      return sendJson(response, 404, { error: "Endpoint not found." });
    }
    if (request.method === "GET") return serveStatic(url.pathname, response);
    response.writeHead(405, { Allow: "GET", "Content-Type": "text/plain; charset=utf-8" });
    response.end("Method not allowed");
  };

  handleRequest().catch((error) => {
    console.error("Unable to process request:", error);
    if (!response.headersSent && !response.destroyed) {
      sendJson(response, 500, { error: "The request could not be completed. Please try again." });
    } else if (!response.destroyed) {
      response.destroy(error);
    }
  });
});

connectToDatabase().then(() => {
  server.listen(PORT, HOST, () => {
    const localHost = HOST === "0.0.0.0" || HOST === "::" ? "localhost" : HOST;
    console.log(`PRECON Recruitment Aptitude Test is running at http://${localHost}:${PORT}`);
    if (HOST === "0.0.0.0" || HOST === "::") {
      for (const addresses of Object.values(os.networkInterfaces())) {
        for (const address of addresses || []) {
          if (address.family === "IPv4" && !address.internal) {
            console.log(`Network access (share with candidates): http://${address.address}:${PORT}`);
            console.log(`Admin dashboard: http://${address.address}:${PORT}/admin`);
          }
        }
      }
    }
    console.log(`MongoDB connected: ${MONGODB_DB}`);
  });
  const sweeper = setInterval(() => {
    sweepExpiredAttempts().catch((error) => console.error("Unable to check expired attempts:", error));
  }, ATTEMPT_SWEEP_MS);
  sweeper.unref();
}).catch(async (error) => {
  console.error(`MongoDB startup failed: ${error.message}`);
  if (mongoClient) await mongoClient.close();
  process.exitCode = 1;
});

server.on("close", () => {
  if (mongoClient) mongoClient.close().catch((error) => {
    console.error("Unable to close MongoDB connection:", error);
  });
});

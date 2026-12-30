// Tests the Vercel functions with a mocked network: node tests/api.test.mjs  (exit code 0 = pass)
import assert from "node:assert/strict";
import fs from "node:fs";
const facts = fs.readFileSync(new URL("../public/data/facts.json", import.meta.url), "utf8");
let reply = "", seenFacts = "";
globalThis.fetch = async (u, o) => {
  u = String(u);
  if (u.endsWith("/data/facts.json")) return new Response(facts);
  if (u.includes("generativelanguage")) { seenFacts = JSON.parse(o.body).contents[0].parts[0].text; return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ answer: reply }) }] } }] }); }
  throw new Error("unexpected fetch " + u);
};
const { default: ask } = await import("../api/ask.js");
const { default: health } = await import("../api/health.js");
const post = (body, origin = "https://x.vercel.app") => ask.fetch(new Request("https://x.vercel.app/api/ask", { method: "POST", headers: { "content-type": "application/json", origin, "x-forwarded-for": String(Math.random()) }, body: JSON.stringify(body) }));

delete process.env.GEMINI_API_KEY; delete process.env.GROQ_API_KEY;
assert.equal((await (await ask.fetch(new Request("https://x.vercel.app/api/ask"))).json()).enabled, false);
assert.equal((await post({ question: "hi" })).status, 503);
assert.equal((await (await health.fetch()).json()).ok, true);

process.env.GEMINI_API_KEY = "test";
reply = "Payback is about 3.4 months in the typical case.";
let j = await (await post({ question: "payback?" })).json();
assert.ok(j.answer, "grounded demo answer passes");
reply = "Payback is 1.1 months.";
j = await (await post({ question: "payback?" })).json();
assert.equal(j.fallback, true, "invented number rejected");
assert.equal((await post({ question: "x" }, "https://evil.example")).status, 403);

// the user's own plant: facts come from the request, and grounding uses them
const mine = { latest_day: { date: "2026-12-15", heats: 9, kwh_per_t: 642, furnace_cost_rs: 21877 } };
reply = "On 2026-12-15 you ran 9 heats at 642 kWh/t, costing Rs 21877.";
j = await (await post({ question: "today?", facts: mine })).json();
assert.ok(j.answer && seenFacts.includes("21877") && !seenFacts.includes("payback"), "own facts used");
reply = "You used 700 kWh/t.";
assert.equal((await (await post({ question: "today?", facts: mine })).json()).fallback, true);
assert.equal((await post({ question: "x", facts: { big: "x".repeat(9000) } })).status, 413);
console.log("api tests passed");

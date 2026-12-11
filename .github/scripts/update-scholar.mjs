import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { updateStaticScholarMetric } from "./scholar-data.mjs";

const authorId = "JB81MwsAAAAJ";
const defaultDataFile = new URL("../../scholar.json", import.meta.url);
const defaultIndexFile = new URL("../../index.html", import.meta.url);
const defaultEndpoint = "https://serpapi.com/search.json";

export function extractCitationCount(payload) {
  if (!payload || typeof payload !== "object" || payload.error) throw new Error("SerpApi returned an API error");
  const table = payload.cited_by?.table;
  const citationRow = Array.isArray(table) ? table.find((row) => row?.citations) : undefined;
  const total = citationRow?.citations?.all;
  const citations = typeof total === "string" && /^\d+$/.test(total.trim()) ? Number(total) : total;
  if (!Number.isSafeInteger(citations) || citations < 0) throw new Error("SerpApi did not return a valid citation count");
  return citations;
}

export function updateStaticCitationFallback(html, citations) {
  return updateStaticScholarMetric(html, { citations, source: "Google Scholar via SerpApi", live: true, checkedAt: new Date().toISOString() });
}

export async function updateScholar({ apiKey = process.env.SERPAPI_KEY, dataFile = defaultDataFile, indexFile = defaultIndexFile, endpoint = defaultEndpoint, fetchImpl = fetch, now = () => new Date() } = {}) {
  if (!apiKey) throw new Error("SERPAPI_KEY is not configured");
  const indexHtml = await readFile(indexFile, "utf8");
  const requestUrl = new URL(endpoint);
  requestUrl.searchParams.set("engine", "google_scholar_author");
  requestUrl.searchParams.set("author_id", authorId);
  requestUrl.searchParams.set("hl", "en");
  requestUrl.searchParams.set("api_key", apiKey);
  const response = await fetchImpl(requestUrl, { signal: AbortSignal.timeout(20000), headers: { accept: "application/json" } });
  if (!response.ok) throw new Error(`SerpApi returned HTTP ${response.status}`);
  let payload; try { payload = await response.json(); } catch { throw new Error("SerpApi returned invalid JSON"); }
  const citations = extractCitationCount(payload);
  const next = { citations, source: "Google Scholar via SerpApi", live: true, checkedAt: now().toISOString() };
  const updatedIndex = updateStaticScholarMetric(indexHtml, next);
  await Promise.all([writeFile(dataFile, JSON.stringify(next, null, 2) + "\n"), writeFile(indexFile, updatedIndex)]);
  return citations;
}

const invokedDirectly = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  try { console.log(`Google Scholar citations via SerpApi: ${await updateScholar()}`); }
  catch (error) { console.error(`Scholar update failed; keeping the existing citation count: ${error.message}`); process.exitCode = 1; }
}

import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { extractCitationCount, updateScholar, updateStaticCitationFallback } from "./update-scholar.mjs";

const responseData = (citations) => ({ cited_by: { table: [{ citations: { all: citations } }] } });
const metric = (citations = 108) => `<a class="scholar-metric" aria-label="${citations} citations on Google Scholar" title="Last verified Google Scholar count"><strong>${citations}</strong><span>citations<small>Google Scholar </small></span></a>`;
async function temporarySite(citations = 108) {
  const directory = await mkdtemp(join(tmpdir(), "scholar-update-"));
  const dataPath = join(directory, "scholar.json"), indexPath = join(directory, "index.html");
  await Promise.all([writeFile(dataPath, JSON.stringify({ citations }) + "\n"), writeFile(indexPath, `<!doctype html>${metric(citations)}`)]);
  return { dataFile: pathToFileURL(dataPath), indexFile: pathToFileURL(indexPath) };
}
test("extracts citations", () => assert.equal(extractCitationCount(responseData(109)), 109));
test("accepts a count returned as a decimal string", () => assert.equal(extractCitationCount(responseData("0")), 0));
test("updates the static fallback", () => assert.match(updateStaticCitationFallback(metric(108), 1000), /<strong>1,000<\/strong>/));
test("adds the live marker to the static fallback", () => assert.match(updateStaticCitationFallback(metric(108), 108), />live<\/i>/));
test("writes SerpApi data and index together", async () => {
  const files = await temporarySite();
  await updateScholar({ ...files, apiKey: "test", fetchImpl: async () => new Response(JSON.stringify(responseData(109))), now: () => new Date("2026-08-17T00:00:00Z") });
  assert.equal(JSON.parse(await readFile(files.dataFile, "utf8")).citations, 109);
  assert.match(await readFile(files.indexFile, "utf8"), /<strong>109<\/strong>/);
});
test("publishes a lower valid count to both files", async () => {
  const files = await temporarySite();
  await updateScholar({ ...files, apiKey: "test", fetchImpl: async () => new Response(JSON.stringify(responseData(107))) });
  assert.equal(JSON.parse(await readFile(files.dataFile, "utf8")).citations, 107);
  assert.match(await readFile(files.indexFile, "utf8"), /<strong>107<\/strong>/);
});
test("keeps both files when the response does not contain a valid count", async () => {
  const files = await temporarySite();
  await assert.rejects(updateScholar({ ...files, apiKey: "test", fetchImpl: async () => new Response(JSON.stringify(responseData(null))) }), /valid citation count/);
  assert.equal(await readFile(files.dataFile, "utf8"), '{"citations":108}\n');
  assert.equal(await readFile(files.indexFile, "utf8"), `<!doctype html>${metric()}`);
});

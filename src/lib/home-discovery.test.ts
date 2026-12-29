import { expect, it } from "vitest";
import { activeHome, discoveryFacts, needsScoreEvidence } from "./home-discovery";
import { assembleHomeRecord } from "./home-record";
import { evaluateHome } from "./signals";
import { en } from "./i18n/en";
import { es } from "./i18n/es";

const address = "1 Test St, Miami, FL 33101";
const detail = { yearBuilt: 1990, sqft: 1500 };
const record = assembleHomeRecord({ address, detail });

it("keeps the active home's recorded facts without inventing missing sale or permits", () => {
  expect(activeHome(address, record.property)).toBe(record.property);
  expect(discoveryFacts(record)).toEqual({ year: 1990, area: 1500, sale: null, permits: null });
});

it.each([null, "", address + " Unit 2"])(
  "rejects stale intel and welcome data for %s",
  (active) => {
    expect(activeHome(active, { address, detail })).toBeNull();
    expect(activeHome(active, record.property)).toBeNull();
  },
);

it("omits invalid values on both surfaces", () => {
  const invalid = assembleHomeRecord({
    detail: { yearBuilt: new Date().getFullYear() + 1, sqft: Infinity },
    sales: { lastSalePrice: 0 },
  });
  expect(discoveryFacts(invalid)).toEqual(discoveryFacts(null));
});

it("withholds scores without evidence, even when assumed ages carry no penalty", () => {
  expect(needsScoreEvidence(null)).toBe(true);
  for (const yearBuilt of [1990, new Date().getFullYear()]) {
    const home = assembleHomeRecord({ detail: { yearBuilt } });
    expect(needsScoreEvidence(evaluateHome(home, { assumedAges: "neutral" }).score)).toBe(true);
  }
});

it("allows the engine's score with a confirmed system", () => {
  const home = assembleHomeRecord({
    detail,
    serviceLog: [{ id: "c1", componentKey: "roof", action: "confirmed", installedYear: 2015 }],
  });
  expect(needsScoreEvidence(evaluateHome(home, { assumedAges: "neutral" }).score)).toBe(false);
});

it("keeps the score headline and distinct review prompts in both languages", () => {
  expect(en["insight.score.title"]).toBe("Your Home Score could be higher!");
  for (const dict of [en, es]) {
    expect(dict["qw.reviewed"]).not.toEqual(dict["care.review_systems"]);
  }
});

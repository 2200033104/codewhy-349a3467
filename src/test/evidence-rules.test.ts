import { describe, expect, it } from "vitest";
import { isEvidenceSufficient } from "@/lib/graph-types";
import { retrieveFromSample } from "@/lib/sample-data";
import { detectDecisions, detectSupersessions } from "@/lib/graph-heuristics";

const item = { id: "x", type: "Commit", title: "t", detail: "d", contributors: [], relations: [] };

describe("evidence rules", () => {
  it("refuses with no evidence", () => expect(isEvidenceSufficient({ evidence: [], confidence: 0.9 })).toBe(false));
  it("refuses below the 0.3 confidence threshold", () => expect(isEvidenceSufficient({ evidence: [item, item], confidence: 0.29 })).toBe(false));
  it("accepts two items at threshold", () => expect(isEvidenceSufficient({ evidence: [item, item], confidence: 0.3 })).toBe(true));
  it("sample evidence is labeled sample", () => {
    const r = retrieveFromSample("why switch cache redis valkey");
    expect(r.sufficient).toBe(true);
    expect(r.evidence.every((e) => e.sample)).toBe(true);
  });
  it("unrelated question is refused", () => expect(retrieveFromSample("kubernetes helm charts quantum").sufficient).toBe(false));
  it("detects supersession between decisions", () => {
    const d = detectDecisions([
      { id: "1", kind: "commit", title: "decision: use Redis for order caching" },
      { id: "2", kind: "commit", title: "decision: adopt Valkey, supersedes Redis order caching" },
    ]);
    expect(detectSupersessions(d).length).toBe(1);
  });
});

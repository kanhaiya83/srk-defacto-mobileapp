import { describe, expect, it } from "vitest";
import { wbiOfGrn } from "./grn-wbi";

const wbis = [{ _id: "aaa", wbi_id: "1" }, { _id: "bbb", wbi_id: "2" }];

describe("wbiOfGrn", () => {
  it("matches the visible number, and the database id for old rows", () => {
    expect(wbiOfGrn(wbis, { wbi_id: "2" })?._id).toBe("bbb");
    expect(wbiOfGrn(wbis, { wbi_id: "aaa" })?.wbi_id).toBe("1");
  });
  it("finds nothing without a link", () => {
    expect(wbiOfGrn(wbis, undefined)).toBeUndefined();
    expect(wbiOfGrn([{ _id: "x", wbi_id: "" }], { wbi_id: "" })).toBeUndefined();
    expect(wbiOfGrn(undefined, { wbi_id: "1" })).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";
import { defaultIdFrom, defaultOf, pinnedFirst, pinnedThen } from "./master-flags";

interface Item { _id: string; name: string; is_pinned?: boolean; is_default?: boolean }
const item = (name: string, flags: Partial<Item> = {}): Item => ({ _id: name, name, ...flags });

describe("pinnedFirst", () => {
  it("puts pinned entries first and keeps the order inside each group", () => {
    const list = [item("a"), item("b", { is_pinned: true }), item("c"), item("d", { is_pinned: true })];
    expect(pinnedFirst(list).map((i) => i.name)).toEqual(["b", "d", "a", "c"]);
  });

  it("does not change the list it is given", () => {
    const list = [item("a"), item("b", { is_pinned: true })];
    pinnedFirst(list);
    expect(list.map((i) => i.name)).toEqual(["a", "b"]);
  });
});

describe("pinnedThen", () => {
  const byName = pinnedThen<Item>((a, b) => a.name.localeCompare(b.name));

  it("sorts pinned entries first, then by the given order inside each group", () => {
    const list = [item("d"), item("b", { is_pinned: true }), item("a"), item("c", { is_pinned: true })];
    expect(list.sort(byName).map((i) => i.name)).toEqual(["b", "c", "a", "d"]);
  });

  it("treats entries without flags (sub-locations, say) as unpinned", () => {
    const list = [{ name: "z" }, { name: "a" }].sort(pinnedThen<{ name: string }>((a, b) => a.name.localeCompare(b.name)));
    expect(list.map((i) => i.name)).toEqual(["a", "z"]);
  });
});

describe("default entry", () => {
  it("finds the default", () => {
    expect(defaultOf([item("a"), item("b", { is_default: true })])?.name).toBe("b");
    expect(defaultOf([item("a")])).toBeUndefined();
    expect(defaultOf(undefined)).toBeUndefined();
  });

  it("gives an id only when the default is among the options offered", () => {
    const all = [item("a"), item("b", { is_default: true })];
    expect(defaultIdFrom(all)).toBe("b");
    // a dependent dropdown (grades of the chosen commodity) that does not offer it
    expect(defaultIdFrom(all.filter((i) => i.name !== "b"))).toBeUndefined();
  });
});

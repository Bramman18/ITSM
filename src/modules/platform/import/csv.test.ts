import { describe, expect, it } from "vitest";
import { IMPORT_MAX_ROWS, parseCsv, parseDate, readTable, toCsv } from "./csv";

const COLUMNS = [
  { key: "id", label: "Employee ID", required: true, aliases: ["Staff number"] },
  { key: "name", label: "Name", required: true },
  { key: "note", label: "Note" },
] as const;
const read = (text: string) => readTable(text, COLUMNS);

describe("reading CSV files (US-217)", () => {
  it("handles quotes, line breaks in cells and every line ending", () => {
    expect(parseCsv('a,"b, ""c""\nd",e\r\nf,,\rg')).toEqual([
      ["a", 'b, "c"\nd', "e"],
      ["f", "", ""],
      ["g"],
    ]);
    expect(parseCsv('a,"b')).toBeNull();
    // A quotation mark inside a value is just a character.
    expect(parseCsv('5" pipe,x')).toEqual([['5" pipe', "x"]]);
  });

  it("finds the separator, also after a byte order mark", () => {
    expect(parseCsv("\uFEFFa;b,c;d\n1;2;3")).toEqual([
      ["a", "b,c", "d"],
      ["1", "2", "3"],
    ]);
    expect(parseCsv("a\tb")).toEqual([["a", "b"]]);
  });

  it("matches headings in any order and spelling, and keeps spreadsheet row numbers", () => {
    expect(read("name,Shoe size,STAFF_NUMBER\nAsha,38,7\n,,\n Tom ,44\n")).toEqual({
      ok: true,
      ignored: ["Shoe size"],
      rows: [
        { row: 2, values: { id: "7", name: "Asha", note: "" } },
        { row: 4, values: { id: "", name: "Tom", note: "" } },
      ],
    });
  });

  it("explains files it cannot use", () => {
    const messages = (text: string) => {
      const t = read(text);
      return t.ok ? [] : t.problems.map((p) => p.message);
    };
    expect(messages(" \n")).toEqual(["The file is empty."]);
    expect(messages("Employee ID\n1")[0]).toContain("“Name” is missing");
    expect(messages("Name,Employee ID,Staff number\n")[0]).toContain("there twice");
    expect(messages("Name,Employee ID\n")[0]).toContain("no rows");
    expect(messages(`Name,Employee ID\n${"a,1\n".repeat(IMPORT_MAX_ROWS + 1)}`)[0]).toContain(
      "split the file",
    );
  });

  it("reads dates only as the person said", () => {
    expect(parseDate("03/04/2024", "dmy")).toBe("2024-04-03");
    expect(parseDate("03/04/2024", "mdy")).toBe("2024-03-04");
    expect(parseDate("03/04/2024", "iso")).toBeNull();
    expect(parseDate("2024-4-3", "dmy")).toBe("2024-04-03");
    expect(parseDate("31.12.2024", "dmy")).toBe("2024-12-31");
    expect(parseDate("12/31/2024", "dmy")).toBeNull();
    expect(parseDate("2023-02-29", "iso")).toBeNull();
    expect(parseDate("soon", "iso")).toBeNull();
  });

  it("writes an example it can read back", () => {
    const rows = [
      ["Employee ID", "Name"],
      ["1", 'Iyer, "M"'],
    ];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });
});

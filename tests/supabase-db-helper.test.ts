import { describe, expect, it, vi } from "vitest";

// db.ts imports the driver; replace it so no real client can exist in this file.
vi.mock("pg", () => ({ Client: class {} }));

import { GuardError } from "./supabase/support/guards";
import {
  assertMigrationHistory,
  assertNoTestResidue,
  captureQueryError,
  listLocalMigrationVersions,
  ResidueError,
  withRollback,
  type TxClient,
} from "./supabase/support/db";

type Call = { text: string; values?: unknown[] };
type Responder = (text: string, values?: unknown[]) => { rows: Record<string, unknown>[] } | Error;

function fakeClient(respond: Responder = () => ({ rows: [] })) {
  const calls: Call[] = [];
  const end = vi.fn(async () => undefined);
  const client: TxClient = {
    query: async (text, values) => {
      calls.push({ text, values });
      const out = respond(text, values);
      if (out instanceof Error) throw out;
      return out;
    },
    end,
  };
  return { client, calls, end };
}

const RUN_ID = "11111111-2222-4333-8444-555555555555";

// A tiny fake database: tables hold rows rendered to text, as the row cast would.
function residueDatabase(tables: Record<string, string[]>, sees_all = true): Responder {
  return (text, values) => {
    if (text.includes("pg_roles")) return { rows: [{ sees_all }] };
    if (text.includes("pg_class")) return { rows: Object.keys(tables).map((table_name) => ({ table_name })) };
    const match = /from public\."((?:[^"]|"")+)" r where strpos/.exec(text);
    if (match) {
      const table = match[1].replace(/""/g, '"');
      const hit = tables[table].some((row) => row.includes(String(values?.[0])));
      return { rows: hit ? [{ "?column?": 1 }] : [] };
    }
    return { rows: [] };
  };
}

describe("assertNoTestResidue", () => {
  it("passes on clean data and runs read-only inside a rolled-back transaction", async () => {
    const { client, calls } = fakeClient(residueDatabase({ a: ["x", "y"], b: ["z"] }));
    await expect(assertNoTestResidue(client, RUN_ID)).resolves.toBeUndefined();
    const texts = calls.map((c) => c.text);
    expect(texts[0]).toBe("BEGIN");
    expect(texts).toContain("SET LOCAL transaction_read_only = on");
    expect(texts[texts.length - 1]).toBe("ROLLBACK");
  });

  it("detects the id embedded in the middle of a longer text value", async () => {
    const { client } = fakeClient(residueDatabase({ a: ["clean"], notes: [`name-${RUN_ID}-suffix`] }));
    await expect(assertNoTestResidue(client, RUN_ID)).rejects.toMatchObject({ table: "notes" });
  });

  it("detects the id inside a json or array row rendering", async () => {
    const json = fakeClient(residueDatabase({ docs: [`(1,"{""k"": ""${RUN_ID}""}")`] }));
    await expect(assertNoTestResidue(json.client, RUN_ID)).rejects.toBeInstanceOf(ResidueError);
    const array = fakeClient(residueDatabase({ tags: [`(1,"{a,${RUN_ID}}")`] }));
    await expect(assertNoTestResidue(array.client, RUN_ID)).rejects.toBeInstanceOf(ResidueError);
  });

  it("reports the table and id but no row contents", async () => {
    const secret = "customer-private-value";
    const { client } = fakeClient(residueDatabase({ people: [`${secret} ${RUN_ID}`] }));
    const error = (await assertNoTestResidue(client, RUN_ID).catch((e: unknown) => e)) as ResidueError;
    expect(error).toBeInstanceOf(ResidueError);
    expect(error.message).toContain("public.people");
    expect(error.message).toContain(RUN_ID);
    expect(JSON.stringify(error)).not.toContain(secret);
    expect(error.message).not.toContain(secret);
  });

  it("binds the id as a parameter and never concatenates it into SQL", async () => {
    const { client, calls } = fakeClient(residueDatabase({ a: ["x"] }));
    await assertNoTestResidue(client, RUN_ID);
    const scan = calls.find((c) => c.text.includes("strpos"));
    expect(scan?.values).toEqual([RUN_ID]);
    expect(calls.every((c) => !c.text.includes(RUN_ID))).toBe(true);
  });

  it("scans base tables only and quotes unusual table names", async () => {
    const { client, calls } = fakeClient(residueDatabase({ 'we"ird': ["x"] }));
    await assertNoTestResidue(client, RUN_ID);
    const catalog = calls.find((c) => c.text.includes("pg_class"));
    expect(catalog?.text).toContain("relkind in ('r','p')");
    expect(catalog?.text).not.toMatch(/relkind in \([^)]*'v'/);
    expect(calls.some((c) => c.text.includes('public."we""ird"'))).toBe(true);
  });

  it("fails closed when the role cannot be shown to see every row", async () => {
    const { client, calls } = fakeClient(residueDatabase({ a: ["x"] }, false));
    await expect(assertNoTestResidue(client, RUN_ID)).rejects.toMatchObject({ code: "residue-visibility" });
    expect(calls.some((c) => c.text.includes("strpos"))).toBe(false);
  });
});

describe("listLocalMigrationVersions / assertMigrationHistory", () => {
  const fsError = (code: string) => Object.assign(new Error("fs"), { code });

  it("accepts valid names, ignores non-sql files and keeps versions", () => {
    const versions = listLocalMigrationVersions(() => [
      "20260101000000_create_profiles.sql",
      "20260102000000_rls.sql",
      ".gitkeep",
      "README.md",
    ]);
    expect(versions).toEqual(["20260101000000", "20260102000000"]);
  });

  it("aborts when the directory is absent (documented fail-closed interpretation)", () => {
    expect(() =>
      listLocalMigrationVersions(() => {
        throw fsError("ENOENT");
      }),
    ).toThrowError(expect.objectContaining({ code: "migration-directory-unreadable" }));
  });

  it("aborts on permission and other I/O errors", () => {
    for (const code of ["EACCES", "EIO", "ENOTDIR"]) {
      expect(() =>
        listLocalMigrationVersions(() => {
          throw fsError(code);
        }),
      ).toThrowError(expect.objectContaining({ code: "migration-directory-unreadable" }));
    }
  });

  it("aborts on malformed .sql names", () => {
    for (const bad of ["create_profiles.sql", "2026_.sql", "abc_1.sql", "20260101000000.sql", "_x.sql"]) {
      expect(() => listLocalMigrationVersions(() => ["20260101000000_ok.sql", bad])).toThrowError(
        expect.objectContaining({ code: "migration-filename-invalid" }),
      );
    }
  });

  it("matches remote history regardless of directory order and rejects any difference", async () => {
    const dir = () => ["20260102000000_b.sql", "20260101000000_a.sql"];
    const match = fakeClient(() => ({ rows: [{ version: "20260101000000" }, { version: "20260102000000" }] }));
    await expect(assertMigrationHistory(match.client, dir)).resolves.toBeUndefined();

    const extra = fakeClient(() => ({ rows: [{ version: "20260101000000" }] }));
    await expect(assertMigrationHistory(extra.client, dir)).rejects.toMatchObject({
      code: "migration-history-mismatch",
    });
    const missing = fakeClient(() => ({ rows: [] }));
    await expect(assertMigrationHistory(missing.client, () => [])).resolves.toBeUndefined();
  });

  it("does not query the database when the local directory is unreadable", async () => {
    const { client, calls } = fakeClient();
    await expect(
      assertMigrationHistory(client, () => {
        throw fsError("EACCES");
      }),
    ).rejects.toBeInstanceOf(GuardError);
    expect(calls).toHaveLength(0);
  });
});

describe("withRollback", () => {
  const pgError = Object.assign(new Error("duplicate key value violates unique constraint"), { code: "23505" });

  it("returns the result and rolls back on success", async () => {
    const { client, calls, end } = fakeClient();
    await expect(withRollback(client, async () => 42)).resolves.toBe(42);
    expect(calls[calls.length - 1].text).toBe("ROLLBACK");
    expect(end).not.toHaveBeenCalled();
  });

  it("rethrows the original error (with its code) after a clean rollback", async () => {
    const { client, end } = fakeClient();
    const error = await withRollback(client, async () => {
      throw pgError;
    }).catch((e: unknown) => e);
    expect(error).toBe(pgError);
    expect(end).not.toHaveBeenCalled();
  });

  it("keeps the original error when the rollback also fails, and ends the client", async () => {
    const { client, end } = fakeClient((text) => (text === "ROLLBACK" ? new Error("connection lost: secret-detail") : { rows: [] }));
    const error = await withRollback(client, async () => {
      throw pgError;
    }).catch((e: unknown) => e);
    expect(error).toBe(pgError);
    expect((error as { code: string }).code).toBe("23505");
    expect(end).toHaveBeenCalledTimes(1);
  });

  it("throws a sanitized GuardError when only the rollback fails, and ends the client", async () => {
    const { client, end } = fakeClient((text) => (text === "ROLLBACK" ? new Error("connection lost: secret-detail") : { rows: [] }));
    const error = (await withRollback(client, async () => 1).catch((e: unknown) => e)) as GuardError;
    expect(error).toBeInstanceOf(GuardError);
    expect(error.code).toBe("rollback-failed");
    expect(error.message).not.toContain("secret-detail");
    expect(end).toHaveBeenCalledTimes(1);
  });

  it("still succeeds in reporting the original error if ending the client also fails", async () => {
    const { client, end } = fakeClient((text) => (text === "ROLLBACK" ? new Error("x") : { rows: [] }));
    end.mockRejectedValueOnce(new Error("end failed"));
    const error = await withRollback(client, async () => {
      throw pgError;
    }).catch((e: unknown) => e);
    expect(error).toBe(pgError);
  });
});

describe("captureQueryError", () => {
  it("recovers the transaction after a failed query and preserves its SQLSTATE", async () => {
    const permissionError = Object.assign(new Error("permission denied"), { code: "42501" });
    let aborted = false;
    const { client, calls } = fakeClient((text) => {
      if (text === "denied query") {
        aborted = true;
        return permissionError;
      }
      if (text === "ROLLBACK TO SAVEPOINT expected_query_error") {
        aborted = false;
        return { rows: [] };
      }
      if (aborted) return Object.assign(new Error("transaction is aborted"), { code: "25P02" });
      return { rows: [] };
    });

    await withRollback(client, async (tx) => {
      expect(await captureQueryError(tx, "denied query")).toBe(permissionError);
      await expect(tx.query("subsequent query")).resolves.toEqual({ rows: [] });
    });

    expect(calls.map(({ text }) => text)).toEqual([
      "BEGIN",
      "SET LOCAL lock_timeout = '5s'",
      "SET LOCAL statement_timeout = '30s'",
      "SET LOCAL idle_in_transaction_session_timeout = '60s'",
      "SAVEPOINT expected_query_error",
      "denied query",
      "ROLLBACK TO SAVEPOINT expected_query_error",
      "RELEASE SAVEPOINT expected_query_error",
      "subsequent query",
      "ROLLBACK",
    ]);
  });

  it("rolls back the outer transaction when the expected SQLSTATE assertion fails", async () => {
    const unexpectedError = Object.assign(new Error("unexpected SQL error"), { code: "23505" });
    const { client, calls } = fakeClient((text) => (text === "query" ? unexpectedError : { rows: [] }));

    await expect(
      withRollback(client, async (tx) => {
        expect(await captureQueryError(tx, "query")).toMatchObject({ code: "42501" });
      }),
    ).rejects.toThrow();
    expect(calls[calls.length - 1]?.text).toBe("ROLLBACK");
  });

  it("rolls back a query that unexpectedly succeeds before returning no error", async () => {
    let changed = false;
    const { client } = fakeClient((text) => {
      if (text === "query") changed = true;
      if (text === "ROLLBACK TO SAVEPOINT expected_query_error") changed = false;
      return { rows: [] };
    });

    await withRollback(client, async (tx) => {
      expect(await captureQueryError(tx, "query")).toBeUndefined();
      expect(changed).toBe(false);
    });
  });
});

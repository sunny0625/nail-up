// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  asRole,
  captureQueryError,
  openGuardedClient,
  withRollback,
} from "./support/db";

let client: Awaited<ReturnType<typeof openGuardedClient>>;

beforeAll(async () => {
  client = await openGuardedClient();
});

afterAll(async () => {
  await client.end();
});

describe("admin registry", () => {
  it("creates the expected table structure, constraints, index and RLS", async () => {
    await withRollback(client, async (tx) => {
      const columns = await tx.query(`
        select column_name, data_type, is_nullable, column_default
        from information_schema.columns
        where table_schema = 'public' and table_name = 'admin_users'
        order by ordinal_position
      `);
      expect(columns.rows).toEqual([
        {
          column_name: "user_id",
          data_type: "uuid",
          is_nullable: "NO",
          column_default: null,
        },
        {
          column_name: "created_at",
          data_type: "timestamp with time zone",
          is_nullable: "NO",
          column_default: expect.stringMatching(/now\(\)/),
        },
        {
          column_name: "created_by",
          data_type: "uuid",
          is_nullable: "YES",
          column_default: null,
        },
      ]);

      const rls = await tx.query(`
        select relrowsecurity
        from pg_catalog.pg_class
        where oid = 'public.admin_users'::regclass
      `);
      expect(rls.rows).toEqual([{ relrowsecurity: true }]);

      const constraints = await tx.query(`
        select conname, contype, pg_get_constraintdef(oid) as definition
        from pg_catalog.pg_constraint
        where conrelid = 'public.admin_users'::regclass
        order by conname
      `);
      expect(constraints.rows).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            contype: "p",
            definition: expect.stringContaining("(user_id)"),
          }),
          expect.objectContaining({
            contype: "f",
            definition: expect.stringMatching(/auth\.users.*ON DELETE CASCADE/i),
          }),
          expect.objectContaining({
            contype: "f",
            definition: expect.stringMatching(/auth\.users.*ON DELETE SET NULL/i),
          }),
        ]),
      );

      const index = await tx.query(`
        select indexdef
        from pg_catalog.pg_indexes
        where schemaname = 'public'
          and tablename = 'admin_users'
          and indexname = 'admin_users_created_by_idx'
      `);
      expect(index.rows).toHaveLength(1);
      expect(index.rows[0]?.indexdef).toContain("(created_by)");
    });
  });

  it("has the exact policies and API-role grants", async () => {
    await withRollback(client, async (tx) => {
      const policies = await tx.query(`
        select policyname, cmd, roles, qual
        from pg_catalog.pg_policies
        where schemaname = 'public' and tablename = 'admin_users'
        order by policyname
      `);
      expect(policies.rows).toEqual([
        expect.objectContaining({
          policyname: "administrators can read all admin rows",
          cmd: "SELECT",
          roles: ["authenticated"],
          qual: expect.stringContaining("(private.is_admin())"),
        }),
        expect.objectContaining({
          policyname: "users can read own admin row",
          cmd: "SELECT",
          roles: ["authenticated"],
          qual: expect.stringMatching(/user_id\s*=\s*\(select auth\.uid\(\)\)/),
        }),
      ]);

      const grants = await tx.query(`
        select privilege_type
        from information_schema.role_table_grants
        where table_schema = 'public'
          and table_name = 'admin_users'
          and grantee in ('anon', 'authenticated')
        order by grantee, privilege_type
      `);
      expect(grants.rows).toEqual([{ privilege_type: "SELECT" }]);

      const noWriteGrants = await tx.query(`
        select grantee, privilege_type
        from information_schema.role_table_grants
        where table_schema = 'public'
          and table_name = 'admin_users'
          and grantee in ('anon', 'authenticated')
          and privilege_type in ('INSERT', 'UPDATE', 'DELETE')
      `);
      expect(noWriteGrants.rows).toEqual([]);

      const privateUsage = await tx.query(`
        select
          has_schema_privilege('authenticated', 'private', 'USAGE') as authenticated_usage,
          has_schema_privilege('anon', 'private', 'USAGE') as anon_usage
      `);
      expect(privateUsage.rows).toEqual([
        { authenticated_usage: true, anon_usage: false },
      ]);
    });
  });

  it("defines private.is_admin as a secure, executable helper", async () => {
    await withRollback(client, async (tx) => {
      const functionRow = await tx.query(`
        select
          p.prosecdef,
          p.provolatile,
          p.proconfig,
          has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
          has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute
        from pg_catalog.pg_proc p
        join pg_catalog.pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'private'
          and p.proname = 'is_admin'
          and pg_get_function_identity_arguments(p.oid) = ''
      `);
      expect(functionRow.rows).toHaveLength(1);
      expect(functionRow.rows[0]).toEqual(
        expect.objectContaining({
          prosecdef: true,
          provolatile: "s",
          authenticated_execute: true,
          anon_execute: false,
        }),
      );
      expect(functionRow.rows[0]?.proconfig).toEqual(
        expect.arrayContaining(["search_path="]),
      );
    });
  });

  it("returns true only for a registered user and revokes API writes", async () => {
    await withRollback(client, async (tx) => {
      const adminId = randomUUID();
      const nonAdminId = randomUUID();
      await tx.query("insert into auth.users (id) values ($1), ($2)", [adminId, nonAdminId]);
      await tx.query(
        "insert into public.admin_users (user_id, created_by) values ($1, null)",
        [adminId],
      );

      await asRole(tx, "authenticated", adminId);
      const adminResult = await tx.query("select private.is_admin() as is_admin");
      expect(adminResult.rows).toEqual([{ is_admin: true }]);

      const ownRows = await tx.query(
        "select user_id from public.admin_users where user_id = $1",
        [adminId],
      );
      expect(ownRows.rows).toEqual([{ user_id: adminId }]);

      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ role: "authenticated", sub: nonAdminId }),
      ]);
      const nonAdminResult = await tx.query("select private.is_admin() as is_admin");
      expect(nonAdminResult.rows).toEqual([{ is_admin: false }]);

      const noRegistryRows = await tx.query(
        "select user_id from public.admin_users",
      );
      expect(noRegistryRows.rows).toEqual([]);

      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ role: "authenticated" }),
      ]);
      const missingClaimResult = await tx.query("select private.is_admin() as is_admin");
      expect(missingClaimResult.rows).toEqual([{ is_admin: false }]);

      expect(
        await captureQueryError(
          tx,
          "insert into public.admin_users (user_id, created_by) values ($1, $1)",
          [nonAdminId],
        ),
      ).toMatchObject({ code: "42501" });
      expect(
        await captureQueryError(
          tx,
          "update public.admin_users set created_by = $1 where user_id = $1",
          [nonAdminId],
        ),
      ).toMatchObject({ code: "42501" });
      expect(
        await captureQueryError(
          tx,
          "delete from public.admin_users where user_id = $1",
          [nonAdminId],
        ),
      ).toMatchObject({ code: "42501" });

      await tx.query("reset role");
      await tx.query("delete from public.admin_users where user_id = $1", [adminId]);
      await asRole(tx, "authenticated", adminId);
      const revokedResult = await tx.query("select private.is_admin() as is_admin");
      expect(revokedResult.rows).toEqual([{ is_admin: false }]);

      await asRole(tx, "anon");
      expect(await captureQueryError(tx, "select private.is_admin() as is_admin")).toMatchObject({
        code: "42501",
      });
      const anonRows = await tx.query("select user_id from public.admin_users");
      expect(anonRows.rows).toEqual([]);
      expect(
        await captureQueryError(
          tx,
          "insert into public.admin_users (user_id, created_by) values ($1, null)",
          [nonAdminId],
        ),
      ).toMatchObject({ code: "42501" });
    });
  });
});

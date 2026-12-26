/**
 * Creates the staff workspace if needed and adds or updates a member.
 *
 *   DATABASE_ADMIN_URL=… npm run staff:add -- <auth-user-uuid> <admin|reception|viewer> "Display name"
 *
 * The user must already exist in Supabase Auth. No password is handled here.
 */
import postgres from 'postgres';

export async function addStaff(url: string, user: string, role: string, name: string) {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await sql.begin(async (tx) => {
      const [existing] =
        await tx`select id from velora.workspaces where kind = 'staff' order by created_at limit 1`;
      const [created] = existing
        ? [existing]
        : await tx`select velora.create_staff_workspace('Staff workspace') as id`;
      await tx`
        insert into velora.staff_memberships (auth_user_id, workspace_id, role, display_name)
        values (${user}, ${created!.id}, ${role}, ${name})
        on conflict (auth_user_id, workspace_id) do update set role = excluded.role, display_name = excluded.display_name, active = true`;
    });
  } finally {
    await sql.end();
  }
}

if (process.argv[1]?.endsWith('staff.ts')) {
  const [user, role, name] = process.argv.slice(2);
  const url = process.env.DATABASE_ADMIN_URL;
  if (!url || !user || !role || !name) {
    console.error('Usage: DATABASE_ADMIN_URL=… npm run staff:add -- <auth-user-uuid> <role> "Display name"');
    process.exit(1);
  }
  await addStaff(url, user, role, name);
  console.log(`${name} is now ${role}`);
}

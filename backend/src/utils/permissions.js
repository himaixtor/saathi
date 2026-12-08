/**
 * Single source of truth for Role permission columns.
 * Keep in sync with the Role model in database/prisma/schema.prisma.
 */
const PERMISSION_FIELDS = [
  'can_view_all_chats',
  'can_download',
  'can_manage_users',
  'can_access_dashboard',
  'can_access_train_ai',
  'can_access_token_usage',
  'can_access_scheduler',
  'can_access_license_management',
  'can_view_all_admin_chats',
];

/**
 * Check a single boolean permission column for a given role name.
 * Returns false (not throws) if the role doesn't exist.
 */
async function hasPermission(prisma, roleName, field) {
  if (!PERMISSION_FIELDS.includes(field)) return false;
  const role = await prisma.role.findUnique({
    where: { role_name: roleName },
    select: { [field]: true },
  });
  return !!role?.[field];
}

module.exports = { PERMISSION_FIELDS, hasPermission };

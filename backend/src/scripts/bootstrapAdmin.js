/**
 * Creates the first SAATHI admin account on an empty database.
 * Does nothing if any user already exists, so it is safe to run on every start.
 *
 * Env: SAATHI_ADMIN_EMAIL (default admin@saathi.local)
 *      SAATHI_ADMIN_PASSWORD (default ChangeMe@123 - change it after first login)
 */
require('dotenv').config();
const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const SUPER_ADMIN_ROLE = {
  role_name: 'super_admin',
  can_view_all_chats: true,
  can_download: true,
  can_manage_users: true,
  can_access_dashboard: true,
  can_access_train_ai: true,
  can_access_token_usage: true,
  can_access_scheduler: true,
  can_access_license_management: true,
};

async function main() {
  const userCount = await prisma.user.count();
  if (userCount > 0) {
    console.log('SAATHI: users already exist, skipping admin bootstrap.');
    return;
  }

  await prisma.role.upsert({
    where: { role_name: SUPER_ADMIN_ROLE.role_name },
    update: {},
    create: SUPER_ADMIN_ROLE,
  });

  const email = process.env.SAATHI_ADMIN_EMAIL || 'admin@saathi.local';
  const password = process.env.SAATHI_ADMIN_PASSWORD || 'ChangeMe@123';

  await prisma.user.create({
    data: {
      email,
      name: 'SAATHI Administrator',
      password_hash: await bcrypt.hash(password, 12),
      role: SUPER_ADMIN_ROLE.role_name,
      is_active: true,
    },
  });
  console.log(`SAATHI: first admin account created (${email}). Change the password after first login.`);
}

main()
  .catch((e) => {
    // Never block the API from starting because of the bootstrap step.
    console.error('SAATHI: admin bootstrap failed:', e.message);
  })
  .finally(() => prisma.$disconnect());

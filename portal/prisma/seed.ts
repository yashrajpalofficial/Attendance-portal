import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const db = new PrismaClient();

async function main() {
  const email = process.env.SEED_ADMIN_EMAIL ?? 'admin@example.com';
  const password = process.env.SEED_ADMIN_PASSWORD ?? 'change-me-now-please';
  const displayName = process.env.SEED_ADMIN_NAME ?? 'Site Admin';
  const passwordHash = await bcrypt.hash(password, 12);

  const admin = await db.user.upsert({
    where: { email },
    update: {},
    create: { email, displayName, role: 'ADMIN', passwordHash },
  });
  console.log(`✓ Admin seeded: ${admin.email}`);
  console.log(`  Password: ${password}`);
  console.log(`  (Change this in the UI or in SEED_ADMIN_PASSWORD before running again.)`);
}

main()
  .then(() => db.$disconnect())
  .catch((e) => {
    console.error(e);
    return db.$disconnect().finally(() => process.exit(1));
  });

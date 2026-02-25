/**
 * Seed script — creates one demo user + two tasks.
 * Run with: npm run seed
 *
 * The demo user credentials are: demo@example.com / password123
 * (Never use demo credentials in production.)
 */
import { PrismaClient, TaskStatus } from '@prisma/client';
import argon2 from 'argon2';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding database...');

  // Upsert so re-running is idempotent
  const user = await prisma.user.upsert({
    where: { email: 'demo@example.com' },
    update: {},
    create: {
      email: 'demo@example.com',
      passwordHash: await argon2.hash('password123'),
    },
  });

  console.log(`   Created user: ${user.email} (id: ${user.id})`);

  await prisma.task.createMany({
    data: [
      {
        userId: user.id,
        title: 'Read the learning notes',
        description: 'Check docs/learning-notes.md to understand the codebase',
        status: TaskStatus.todo,
      },
      {
        userId: user.id,
        title: 'Run the full curl flow',
        description: 'Follow the README curl examples end-to-end',
        status: TaskStatus.doing,
      },
    ],
    skipDuplicates: true,
  });

  console.log('   Created 2 demo tasks');
  console.log('✅ Seed complete');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const updates: Array<{
  username: string;
  employeeCode: string;
  fullName?: string;
}> = [
  { username: 'admin', employeeCode: 'ADM001' },
  { username: 'nhanvien', employeeCode: 'EOFF002' },
  { username: 'vanthu', employeeCode: 'EOFF005' },
  { username: 'tuanpa', employeeCode: 'NV001', fullName: 'Phạm Anh Tuấn' },
  {
    username: 'nghiagt',
    employeeCode: 'NV002',
    fullName: 'Giang Thanh Nghĩa',
  },
];

async function main() {
  console.log('Fixing local employee codes to align with Bravo ERP...\n');

  for (const item of updates) {
    const user = await prisma.user.findFirst({
      where: { username: item.username, deletedAt: null },
      select: { id: true, username: true, employeeCode: true, fullName: true },
    });

    if (!user) {
      console.log(`- skip ${item.username}: user not found`);
      continue;
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        employeeCode: item.employeeCode,
        ...(item.fullName ? { fullName: item.fullName } : {}),
      },
      select: {
        username: true,
        employeeCode: true,
        fullName: true,
        email: true,
      },
    });

    console.log(
      `- ${updated.username}: ${user.employeeCode} -> ${updated.employeeCode} (${updated.fullName})`,
    );
  }

  const bravoCodes = ['NV001', 'NV002', 'NV005'];
  const conflicts = await prisma.user.findMany({
    where: {
      deletedAt: null,
      employeeCode: { in: bravoCodes },
      username: { notIn: ['tuanpa', 'nghiagt'] },
    },
    select: { username: true, employeeCode: true, fullName: true },
  });

  if (conflicts.length > 0) {
    console.warn('\nRemaining Bravo code conflicts:');
    for (const row of conflicts) {
      console.warn(`  ! ${row.employeeCode} still used by ${row.username} (${row.fullName})`);
    }
  } else {
    console.log('\nNo remaining NV001/NV002/NV005 conflicts outside Bravo-linked accounts.');
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

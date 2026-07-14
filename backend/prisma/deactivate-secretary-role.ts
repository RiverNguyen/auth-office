/**
 * Ngừng sử dụng ROLE_SECRETARY (Văn thư):
 * - Chuyển user đang gắn role này sang ROLE_EMPLOYEE
 * - Đổi bước workflow assignee role Văn thư → ROLE_DIRECTOR
 * - Đặt status = inactive + gỡ permissions
 *
 * Chạy: npx ts-node prisma/deactivate-secretary-role.ts
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const secretaries = await prisma.role.findMany({
    where: { code: 'ROLE_SECRETARY' },
  });

  if (!secretaries.length) {
    console.log('Không tìm thấy ROLE_SECRETARY — không cần xử lý.');
    return;
  }

  for (const secretary of secretaries) {
    const employee = await prisma.role.findFirst({
      where: {
        code: 'ROLE_EMPLOYEE',
        ...(secretary.branchId != null ? { branchId: secretary.branchId } : {}),
      },
    });
    const director = await prisma.role.findFirst({
      where: {
        code: 'ROLE_DIRECTOR',
        ...(secretary.branchId != null ? { branchId: secretary.branchId } : {}),
      },
    });

    if (!employee) {
      throw new Error(
        `Không tìm thấy ROLE_EMPLOYEE (branchId=${secretary.branchId}) để chuyển user.`,
      );
    }

    const movedUsers = await prisma.userOrg.updateMany({
      where: { roleId: secretary.id },
      data: { roleId: employee.id },
    });

    let movedSteps = { count: 0 };
    if (director) {
      movedSteps = await prisma.workflowStep.updateMany({
        where: {
          assigneeType: 'role',
          assigneeId: String(secretary.id),
        },
        data: { assigneeId: String(director.id) },
      });
    }

    await prisma.rolePermission.deleteMany({ where: { roleId: secretary.id } });
    await prisma.role.update({
      where: { id: secretary.id },
      data: {
        status: 'inactive',
        description: 'Đã ngừng sử dụng — không còn vai trò Văn thư',
      },
    });

    console.log(
      `✅ ROLE_SECRETARY id=${secretary.id}: chuyển ${movedUsers.count} user → EMPLOYEE, ${movedSteps.count} workflow step → DIRECTOR, status=inactive`,
    );
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

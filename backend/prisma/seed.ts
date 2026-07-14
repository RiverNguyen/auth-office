import { PrismaClient } from '@prisma/client';
import { purgeNonAdminUsers } from '../scripts/purge-non-admin-users';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding database...');

  // 1. Branch
  const branch = await prisma.branch.upsert({
    where: { code: 'BATECO_HQ' },
    update: {},
    create: {
      name: 'Tổng công ty Bateco',
      code: 'BATECO_HQ',
      region: 'Miền Bắc',
      address: 'Số 1 Liễu Giai, Ba Đình, Hà Nội',
      status: 'active',
    },
  });
  console.log('✅ Branch:', branch.code);

  // Helper: find-or-create pattern (avoids compound unique upsert complexity)
  async function findOrCreate<T>(
    findFn: () => Promise<T | null>,
    createFn: () => Promise<T>,
  ): Promise<T> {
    return (await findFn()) ?? (await createFn());
  }

  // 2. Roles
  const roles = [
    {
      code: 'ROLE_ADMIN',
      name: 'Quản trị hệ thống',
      description: 'Toàn quyền quản trị',
    },
    {
      code: 'ROLE_EMPLOYEE',
      name: 'Nhân viên',
      description: 'Soạn thảo văn bản',
    },
    {
      code: 'ROLE_MANAGER',
      name: 'Trưởng phòng',
      description: 'Ký duyệt cấp phòng',
    },
    {
      code: 'ROLE_DIRECTOR',
      name: 'Lãnh đạo',
      description: 'Ký và ban hành văn bản',
    },
    {
      code: 'ROLE_CUSTOMER',
      name: 'Người dùng ngoài',
      description: 'Người dùng bên ngoài gửi đơn',
    },
  ];

  const roleMap: Record<string, any> = {};
  for (const r of roles) {
    roleMap[r.code] = await prisma.role.upsert({
      where: { branchId_code: { branchId: branch.id, code: r.code } },
      update: {
        name: r.name,
        description: r.description,
        status: 'active',
        isSystem: true,
      },
      create: { branchId: branch.id, ...r, status: 'active', isSystem: true },
    });
  }

  const roleAdmin = roleMap['ROLE_ADMIN'];
  const roleEmployee = roleMap['ROLE_EMPLOYEE'];
  const roleManager = roleMap['ROLE_MANAGER'];
  const roleDirector = roleMap['ROLE_DIRECTOR'];
  const roleCustomer = roleMap['ROLE_CUSTOMER'];

  // Ngừng ROLE_SECRETARY nếu còn tồn tại từ bản seed cũ
  const legacySecretary = await prisma.role.findFirst({
    where: { branchId: branch.id, code: 'ROLE_SECRETARY' },
  });
  if (legacySecretary) {
    await prisma.userOrg.updateMany({
      where: { roleId: legacySecretary.id },
      data: { roleId: roleEmployee.id },
    });
    await prisma.workflowStep.updateMany({
      where: {
        assigneeType: 'role',
        assigneeId: String(legacySecretary.id),
      },
      data: { assigneeId: String(roleDirector.id) },
    });
    await prisma.rolePermission.deleteMany({
      where: { roleId: legacySecretary.id },
    });
    await prisma.role.update({
      where: { id: legacySecretary.id },
      data: {
        status: 'inactive',
        description: 'Đã ngừng sử dụng — không còn vai trò Văn thư',
      },
    });
    console.log('✅ Legacy ROLE_SECRETARY deactivated');
  }

  console.log('✅ Roles synchronized:', Object.keys(roleMap).join(', '));

  // 2.1 Domains (Visibility Management)
  const DOMAIN_DATA = [
    { name: 'Kinh doanh', code: 'DOMAIN_KD' },
    { name: 'Nhân sự', code: 'DOMAIN_NS' },
    { name: 'Marketing & Thương hiệu', code: 'DOMAIN_MARCOM' },
    { name: 'Công nghệ thông tin', code: 'DOMAIN_IT' },
    { name: 'Cung ứng - Đấu thầu', code: 'DOMAIN_CU_DT' },
    { name: 'Kế toán', code: 'DOMAIN_KT_TC' },
    { name: 'Tài chính', code: 'DOMAIN_TC' },
    { name: 'Pháp chế và Quản trị rủi ro', code: 'DOMAIN_PC_RR' },
    { name: 'Hành chính', code: 'DOMAIN_HC' },
  ];

  const domains: Record<string, any> = {};
  for (const d of DOMAIN_DATA) {
    const domain = await prisma.domain.upsert({
      where: { branchId_code: { branchId: branch.id, code: d.code } },
      update: { name: d.name },
      create: { branchId: branch.id, ...d, status: 'active' },
    });
    domains[d.code] = domain;
  }
  console.log('✅ Domains created:', Object.keys(domains).length);

  // 3. Departments
  // Legacy departments (old tree) are intentionally retired.
  // Keep records for historical references, then mark inactive below.

  // New Organizational Hierarchy from Chart
  // Level 0: Hội đồng Quản trị
  const deptHDQT = await findOrCreate(
    () =>
      prisma.department.findFirst({
        where: { branchId: branch.id, code: 'DEPT_HDQT' },
      }),
    () =>
      prisma.department.create({
        data: {
          branchId: branch.id,
          name: 'HỘI ĐỒNG QUẢN TRỊ',
          code: 'DEPT_HDQT',
          type: 'board',
          description: 'Cơ quan quyền lực cao nhất',
          status: 'active',
          sortOrder: 1,
        },
      }),
  );

  // Level 1: Tổng Giám đốc
  const deptTGD = await findOrCreate(
    () =>
      prisma.department.findFirst({
        where: { branchId: branch.id, code: 'DEPT_TGD' },
      }),
    () =>
      prisma.department.create({
        data: {
          branchId: branch.id,
          name: 'Tổng Giám đốc',
          code: 'DEPT_TGD',
          type: 'board',
          parentId: deptHDQT.id,
          description: 'Cấp điều hành cao nhất',
          status: 'active',
          sortOrder: 1,
        },
      }),
  );

  // Level 2: Phó Tổng Giám đốc
  const deptPTGD_1 = await findOrCreate(
    () =>
      prisma.department.findFirst({
        where: { branchId: branch.id, code: 'DEPT_PTGD_1' },
      }),
    () =>
      prisma.department.create({
        data: {
          branchId: branch.id,
          name: 'Phó Tổng Giám đốc (Cung ứng)',
          code: 'DEPT_PTGD_1',
          type: 'board',
          parentId: deptTGD.id,
          description: 'Phó TGĐ phụ trách nhánh Cung ứng - Đấu thầu',
          status: 'active',
          sortOrder: 1,
        },
      }),
  );

  // Dọn phòng ban PTGD dư từ dữ liệu cũ (nếu có)
  const legacyPtgd = await prisma.department.findFirst({
    where: { branchId: branch.id, code: 'DEPT_PTGD_PT' },
    select: { id: true },
  });
  if (legacyPtgd) {
    await prisma.department.updateMany({
      where: { branchId: branch.id, parentId: legacyPtgd.id },
      data: { parentId: deptTGD.id },
    });
    await prisma.department.delete({ where: { id: legacyPtgd.id } });
  }

  const deptPTGD_2 = await findOrCreate(
    () =>
      prisma.department.findFirst({
        where: { branchId: branch.id, code: 'DEPT_PTGD_2' },
      }),
    () =>
      prisma.department.create({
        data: {
          branchId: branch.id,
          name: 'Phó Tổng Giám đốc (Nhân sự)',
          code: 'DEPT_PTGD_2',
          type: 'board',
          parentId: deptTGD.id,
          description: 'Phó TGĐ (Nhân sự & Dịch vụ TH)',
          status: 'active',
          sortOrder: 3,
        },
      }),
  );

  // Level 3: Các Khối lớn
  const deptCU_DT = await findOrCreate(
    () =>
      prisma.department.findFirst({
        where: { branchId: branch.id, code: 'DEPT_CU_DT' },
      }),
    () =>
      prisma.department.create({
        data: {
          branchId: branch.id,
          name: 'Khối Cung ứng - Đấu thầu',
          code: 'DEPT_CU_DT',
          type: 'block',
          parentId: deptPTGD_1.id,
          description: 'Phó TGĐ điều hành',
          status: 'active',
          sortOrder: 1,
        },
      }),
  );
  const deptKT_TC = await findOrCreate(
    () =>
      prisma.department.findFirst({
        where: { branchId: branch.id, code: 'DEPT_KT_TC' },
      }),
    () =>
      prisma.department.create({
        data: {
          branchId: branch.id,
          name: 'Khối Kế toán - Tài chính',
          code: 'DEPT_KT_TC',
          type: 'block',
          parentId: deptTGD.id,
          description: 'TGĐ trực tiếp chỉ đạo',
          status: 'active',
          sortOrder: 2,
        },
      }),
  );
  const deptNS_DV = await findOrCreate(
    () =>
      prisma.department.findFirst({
        where: { branchId: branch.id, code: 'DEPT_NS_DV' },
      }),
    () =>
      prisma.department.create({
        data: {
          branchId: branch.id,
          name: 'Khối Nhân sự & Dịch vụ TH',
          code: 'DEPT_NS_DV',
          type: 'block',
          parentId: deptPTGD_2.id,
          description: 'Phó TGĐ điều hành',
          status: 'active',
          sortOrder: 3,
        },
      }),
  );

  // Force update parentId for existing blocks
  await prisma.department.update({
    where: { id: deptCU_DT.id },
    data: { parentId: deptPTGD_1.id },
  });
  await prisma.department.update({
    where: { id: deptKT_TC.id },
    data: { parentId: deptTGD.id },
  });
  await prisma.department.update({
    where: { id: deptNS_DV.id },
    data: { parentId: deptPTGD_2.id },
  });

  // Thứ tự con của TGD: PTGD Cung ứng (1) → Khối KT-TC (2) → PTGD Nhân sự (3)
  await prisma.department.update({
    where: { id: deptPTGD_1.id },
    data: {
      parentId: deptTGD.id,
      sortOrder: 1,
      name: 'Phó Tổng Giám đốc (Cung ứng)',
      description: 'Phó TGĐ phụ trách nhánh Cung ứng - Đấu thầu',
    },
  });
  await prisma.department.update({
    where: { id: deptKT_TC.id },
    data: { parentId: deptTGD.id, sortOrder: 2 },
  });
  await prisma.department.update({
    where: { id: deptPTGD_2.id },
    data: { parentId: deptTGD.id, sortOrder: 3 },
  });

  // Level 4: Các Mảng nghiệp vụ
  // - Cung ứng
  const deptNV_DT = await findOrCreate(
    () =>
      prisma.department.findFirst({
        where: { branchId: branch.id, code: 'DEPT_NV_DT' },
      }),
    () =>
      prisma.department.create({
        data: {
          branchId: branch.id,
          name: 'QL Nghiệp vụ Đấu thầu',
          code: 'DEPT_NV_DT',
          parentId: deptCU_DT.id,
          status: 'active',
          sortOrder: 1,
        },
      }),
  );
  const deptNV_MH = await findOrCreate(
    () =>
      prisma.department.findFirst({
        where: { branchId: branch.id, code: 'DEPT_NV_MH' },
      }),
    () =>
      prisma.department.create({
        data: {
          branchId: branch.id,
          name: 'QL Nghiệp vụ Mua hàng',
          code: 'DEPT_NV_MH',
          parentId: deptCU_DT.id,
          status: 'active',
          sortOrder: 2,
        },
      }),
  );
  // - Kế toán
  const deptNV_KT = await findOrCreate(
    () =>
      prisma.department.findFirst({
        where: { branchId: branch.id, code: 'DEPT_NV_KT' },
      }),
    () =>
      prisma.department.create({
        data: {
          branchId: branch.id,
          name: 'QL Nghiệp vụ Kế toán',
          code: 'DEPT_NV_KT',
          parentId: deptKT_TC.id,
          status: 'active',
          sortOrder: 1,
        },
      }),
  );
  const deptNV_TC = await findOrCreate(
    () =>
      prisma.department.findFirst({
        where: { branchId: branch.id, code: 'DEPT_NV_TC' },
      }),
    () =>
      prisma.department.create({
        data: {
          branchId: branch.id,
          name: 'QL Nghiệp vụ Tài chính',
          code: 'DEPT_NV_TC',
          parentId: deptKT_TC.id,
          status: 'active',
          sortOrder: 2,
        },
      }),
  );
  // - Nhân sự
  const deptQTNS = await findOrCreate(
    () =>
      prisma.department.findFirst({
        where: { branchId: branch.id, code: 'DEPT_QTNS' },
      }),
    () =>
      prisma.department.create({
        data: {
          branchId: branch.id,
          name: 'Quản trị Nguồn nhân lực',
          code: 'DEPT_QTNS',
          parentId: deptNS_DV.id,
          status: 'active',
          sortOrder: 1,
        },
      }),
  );
  const deptHCVF = await findOrCreate(
    () =>
      prisma.department.findFirst({
        where: { branchId: branch.id, code: 'DEPT_HCVF' },
      }),
    () =>
      prisma.department.create({
        data: {
          branchId: branch.id,
          name: 'Hành chính - Văn phòng',
          code: 'DEPT_HCVF',
          parentId: deptNS_DV.id,
          status: 'active',
          sortOrder: 2,
        },
      }),
  );
  const deptCNTT = await findOrCreate(
    () =>
      prisma.department.findFirst({
        where: { branchId: branch.id, code: 'DEPT_CNTT' },
      }),
    () =>
      prisma.department.create({
        data: {
          branchId: branch.id,
          name: 'Công nghệ TT',
          code: 'DEPT_CNTT',
          parentId: deptNS_DV.id,
          status: 'active',
          sortOrder: 3,
        },
      }),
  );
  const deptPC = await findOrCreate(
    () =>
      prisma.department.findFirst({
        where: { branchId: branch.id, code: 'DEPT_PC' },
      }),
    () =>
      prisma.department.create({
        data: {
          branchId: branch.id,
          name: 'Pháp chế',
          code: 'DEPT_PC',
          parentId: deptNS_DV.id,
          status: 'active',
          sortOrder: 4,
        },
      }),
  );
  const deptMAR = await findOrCreate(
    () =>
      prisma.department.findFirst({
        where: { branchId: branch.id, code: 'DEPT_MAR' },
      }),
    () =>
      prisma.department.create({
        data: {
          branchId: branch.id,
          name: 'Phòng Marketing',
          code: 'DEPT_MAR',
          parentId: deptNS_DV.id,
          status: 'active',
          sortOrder: 5,
        },
      }),
  );

  // 3.1 Link Departments to Domains
  const DEPT_DOMAIN_MAPPINGS = [
    { deptCode: 'DEPT_CU_DT', domainCodes: ['DOMAIN_CU_DT'] },
    { deptCode: 'DEPT_KT_TC', domainCodes: ['DOMAIN_KT_TC', 'DOMAIN_TC'] },
    {
      deptCode: 'DEPT_NS_DV',
      domainCodes: [
        'DOMAIN_NS',
        'DOMAIN_MARCOM',
        'DOMAIN_IT',
        'DOMAIN_PC_RR',
        'DOMAIN_HC',
      ],
    },
    { deptCode: 'DEPT_MAR', domainCodes: ['DOMAIN_MARCOM'] },
    // Khối Cung ứng - Đấu thầu
    { deptCode: 'DEPT_NV_DT', domainCodes: ['DOMAIN_CU_DT'] },
    { deptCode: 'DEPT_NV_MH', domainCodes: ['DOMAIN_CU_DT'] },
    // Khối Kế toán - Tài chính
    { deptCode: 'DEPT_NV_KT', domainCodes: ['DOMAIN_KT_TC'] },
    { deptCode: 'DEPT_NV_TC', domainCodes: ['DOMAIN_TC'] },
    // Khối Nhân sự & Dịch vụ TH
    { deptCode: 'DEPT_QTNS', domainCodes: ['DOMAIN_NS'] },
    { deptCode: 'DEPT_HCVF', domainCodes: ['DOMAIN_HC'] },
    { deptCode: 'DEPT_CNTT', domainCodes: ['DOMAIN_IT'] },
    { deptCode: 'DEPT_PC', domainCodes: ['DOMAIN_PC_RR'] },
  ];

  for (const m of DEPT_DOMAIN_MAPPINGS) {
    const dept = await prisma.department.findFirst({
      where: { branchId: branch.id, code: m.deptCode },
    });
    if (dept) {
      // Clean old associations to ensure fresh mapping
      await prisma.departmentDomain.deleteMany({
        where: { departmentId: dept.id },
      });
      for (const dCode of m.domainCodes) {
        if (domains[dCode]) {
          await prisma.departmentDomain.create({
            data: { departmentId: dept.id, domainId: domains[dCode].id },
          });
        }
      }
    }
  }
  console.log('✅ Department-Domain mappings updated');

  // ─────────────────────────────────────────────────────────────
  // Seed nhóm/tiểu nhóm dưới phòng ban (để hiển thị đúng như ảnh)
  // Quy ước mới:
  // - Nhóm là bảng riêng: department_groups
  // - Liên kết nhân viên nhiều-nhiều: department_group_members
  async function upsertGroup(
    department: { id: number; branchId: number },
    code: string,
    name: string,
    tone: 'teal' | 'mustard' | 'purple',
    sortOrder: number,
  ) {
    const existing = await prisma.departmentGroup.findFirst({
      where: {
        branchId: branch.id,
        code,
      },
    });
    if (existing) {
      return prisma.departmentGroup.update({
        where: { id: existing.id },
        data: {
          departmentId: department.id,
          code,
          name,
          tone,
          status: 'active',
          sortOrder,
        },
      });
    }
    return prisma.departmentGroup.create({
      data: {
        branchId: branch.id,
        departmentId: department.id,
        code,
        name,
        tone,
        status: 'active',
        sortOrder,
      },
    });
  }

  // Đấu thầu
  await upsertGroup(
    { id: deptNV_DT.id, branchId: branch.id },
    'GRP_DT_CV',
    'Chuyên viên đấu thầu (2)',
    'mustard',
    1,
  );

  // Mua hàng
  await upsertGroup(
    { id: deptNV_MH.id, branchId: branch.id },
    'GRP_MH_TN',
    'Trưởng nhóm mua hàng (2)',
    'teal',
    1,
  );
  await upsertGroup(
    { id: deptNV_MH.id, branchId: branch.id },
    'GRP_MH_CV_1',
    'Chuyên viên mua hàng (1)',
    'mustard',
    2,
  );
  await upsertGroup(
    { id: deptNV_MH.id, branchId: branch.id },
    'GRP_MH_CV_2',
    'Chuyên viên mua hàng (2)',
    'mustard',
    3,
  );
  await upsertGroup(
    { id: deptNV_MH.id, branchId: branch.id },
    'GRP_LOGISTICS',
    'Nhân viên Logistics (1)',
    'purple',
    4,
  );

  // Kế toán
  await upsertGroup(
    { id: deptNV_KT.id, branchId: branch.id },
    'GRP_KT_TN',
    'Trưởng nhóm kế toán',
    'teal',
    1,
  );
  await upsertGroup(
    { id: deptNV_KT.id, branchId: branch.id },
    'GRP_KT_CV',
    'Chuyên viên kế toán (2)',
    'mustard',
    2,
  );

  // Tài chính
  await upsertGroup(
    { id: deptNV_TC.id, branchId: branch.id },
    'GRP_TC_CV',
    'Chuyên viên Tài chính (1)',
    'mustard',
    1,
  );

  // QTNS
  await upsertGroup(
    { id: deptQTNS.id, branchId: branch.id },
    'GRP_QTNS_TN',
    'Trưởng nhóm điều phối',
    'teal',
    1,
  );
  await upsertGroup(
    { id: deptQTNS.id, branchId: branch.id },
    'GRP_QTNS_CV',
    'Chuyên viên Nhân sự (1)',
    'mustard',
    2,
  );
  await upsertGroup(
    { id: deptQTNS.id, branchId: branch.id },
    'GRP_DRIVER',
    'Lái xe (3)',
    'purple',
    3,
  );

  // HCVP
  await upsertGroup(
    { id: deptHCVF.id, branchId: branch.id },
    'GRP_HC_CV',
    'Chuyên viên hành chính (1)',
    'mustard',
    1,
  );
  await upsertGroup(
    { id: deptHCVF.id, branchId: branch.id },
    'GRP_HC_NV',
    'Nhân viên hành chính (1)',
    'purple',
    2,
  );

  // CNTT
  await upsertGroup(
    { id: deptCNTT.id, branchId: branch.id },
    'GRP_IT_KS',
    'Kỹ sư công nghệ TT (1)',
    'mustard',
    1,
  );
  await upsertGroup(
    { id: deptCNTT.id, branchId: branch.id },
    'GRP_IT_CV',
    'Chuyên viên kỹ thuật (2)',
    'mustard',
    2,
  );
  await upsertGroup(
    { id: deptCNTT.id, branchId: branch.id },
    'GRP_HELPDESK',
    'IT Helpdesk (1)',
    'purple',
    3,
  );

  // Pháp chế
  await upsertGroup(
    { id: deptPC.id, branchId: branch.id },
    'GRP_PC_CV',
    'Chuyên viên pháp chế (2)',
    'mustard',
    1,
  );

  // Nếu DB cũ đang có Department.type='group' thì migrate sang bảng mới để tránh nhầm lẫn.
  // - tạo DepartmentGroup từ department group cũ (parentId = phòng ban)
  // - chuyển member: user.departmentId == oldGroupDept.id → department_group_members
  // - trả user.departmentId về parent department để dữ liệu phòng ban không bị “lẫn”
  const legacyGroupDepts = await prisma.department.findMany({
    where: { branchId: branch.id, type: 'group', status: 'active' },
    select: {
      id: true,
      parentId: true,
      code: true,
      name: true,
      description: true,
      sortOrder: true,
    },
  });
  for (const gd of legacyGroupDepts) {
    if (!gd.parentId) continue;
    const tone =
      (gd.description?.match(/tone=(teal|mustard|purple)/)?.[1] as any) ??
      'mustard';
    const grp = await upsertGroup(
      { id: gd.parentId, branchId: branch.id },
      gd.code,
      gd.name,
      tone,
      gd.sortOrder ?? 0,
    );

    const usersInLegacy = await prisma.userOrg.findMany({
      where: {
        branchId: branch.id,
        departmentId: gd.id,
        status: 'active',
        deletedAt: null,
      },
      select: { username: true },
    });

    // reset user.departmentId -> parent department
    if (usersInLegacy.length) {
      await prisma.userOrg.updateMany({
        where: { username: { in: usersInLegacy.map((u) => u.username) } },
        data: { departmentId: gd.parentId },
      });
      await prisma.departmentGroupMember.createMany({
        data: usersInLegacy.map((u) => ({
          groupId: grp.id,
          username: u.username,
        })),
        skipDuplicates: true,
      });
    }
  }

  // Sau khi migrate, khóa các record group cũ để tránh lẫn dữ liệu (không còn dùng Department.type='group')
  if (legacyGroupDepts.length) {
    await prisma.department.updateMany({
      where: { id: { in: legacyGroupDepts.map((g) => g.id) } },
      data: { status: 'inactive', type: 'department' },
    });
  }

  await prisma.department.updateMany({
    where: {
      branchId: branch.id,
      code: { in: ['DEPT_BGD', 'DEPT_HC', 'DEPT_KD'] },
    },
    data: { status: 'inactive', type: 'department' },
  });

  console.log(
    '✅ Departments: New hierarchy only (legacy departments retired)',
  );

  // 4. Positions
  // Chức danh không seed dữ liệu nội bộ; danh mục này chỉ lấy từ Bravo sync.
  console.log('✅ Positions: skipped local seed (Bravo sync only)');

  // 5. Permissions
  const permissionDefs = [
    { code: 'USER_VIEW', name: 'Xem danh sách người dùng', module: 'users' },
    { code: 'USER_CREATE', name: 'Tạo người dùng', module: 'users' },
    { code: 'USER_UPDATE', name: 'Cập nhật người dùng', module: 'users' },
    { code: 'USER_DELETE', name: 'Xóa người dùng', module: 'users' },
    { code: 'DEPT_VIEW', name: 'Xem phòng ban', module: 'departments' },
    { code: 'DEPT_MANAGE', name: 'Quản lý phòng ban', module: 'departments' },
    { code: 'ROLE_VIEW', name: 'Xem vai trò', module: 'roles' },
    { code: 'ROLE_MANAGE', name: 'Quản lý vai trò', module: 'roles' },
    { code: 'PERM_MANAGE', name: 'Phân quyền', module: 'permissions' },
    { code: 'settings:view', name: 'Xem cài đặt hệ thống', module: 'settings' },
    {
      code: 'settings:edit',
      name: 'Chỉnh sửa cài đặt hệ thống',
      module: 'settings',
    },
    { code: 'DOC_VIEW', name: 'Xem văn bản', module: 'documents' },
    { code: 'DOC_CREATE', name: 'Tạo văn bản', module: 'documents' },
    { code: 'DOC_APPROVE', name: 'Duyệt văn bản', module: 'documents' },
    { code: 'DOC_SIGN', name: 'Ký văn bản', module: 'documents' },
    { code: 'DOC_PUBLISH', name: 'Ban hành văn bản', module: 'documents' },
    { code: 'DOC_TYPE_CREATE', name: 'Tạo loại văn bản', module: 'documents' },
    { code: 'DOC_TYPE_UPDATE', name: 'Chỉnh sửa loại văn bản', module: 'documents' },
    { code: 'DOC_TYPE_DELETE', name: 'Xóa loại văn bản', module: 'documents' },
    {
      code: 'WORKFLOW_MANAGE',
      name: 'Quản lý luồng phê duyệt',
      module: 'workflows',
    },
    {
      code: 'ADMIN_DASHBOARD',
      name: 'Xem dashboard quản trị',
      module: 'admin',
    },
    { code: 'SYSTEM_LOG', name: 'Xem nhật ký hệ thống', module: 'admin' },
    { code: 'REPORT_VIEW', name: 'Xem báo cáo thống kê', module: 'analytics' },
  ];

  for (const perm of permissionDefs) {
    await prisma.permission.upsert({
      where: { code: perm.code },
      update: {},
      create: perm,
    });
  }
  const allPerms = await prisma.permission.findMany();
  console.log('✅ Permissions:', allPerms.length, 'total');

  // ROLE_ADMIN: toàn bộ quyền (gồm văn bản) — đồng bộ với seed-prod
  await prisma.rolePermission.deleteMany({ where: { roleId: roleAdmin.id } });
  await prisma.rolePermission.createMany({
    data: allPerms.map((p) => ({ roleId: roleAdmin.id, permissionId: p.id })),
  });
  // Assign document permissions to ROLE_EMPLOYEE
  const employeePermCodes = ['DOC_VIEW', 'DOC_CREATE'];
  const employeePerms = allPerms.filter((p) =>
    employeePermCodes.includes(p.code),
  );
  await prisma.rolePermission.deleteMany({
    where: { roleId: roleEmployee.id },
  });
  await prisma.rolePermission.createMany({
    data: employeePerms.map((p) => ({
      roleId: roleEmployee.id,
      permissionId: p.id,
    })),
  });
  // External customer: giống nhân viên nhưng chỉ để nộp và theo dõi đơn
  await prisma.rolePermission.deleteMany({
    where: { roleId: roleCustomer.id },
  });
  await prisma.rolePermission.createMany({
    data: employeePerms.map((p) => ({
      roleId: roleCustomer.id,
      permissionId: p.id,
    })),
  });
  // Manager: view + create + sign docs (Trưởng phòng ký duyệt, không duyệt văn bản)
  const managerPermCodes = [
    'DOC_VIEW',
    'DOC_CREATE',
    'DOC_SIGN',
    'DOC_PUBLISH',
    'REPORT_VIEW',
  ];
  const managerPerms = allPerms.filter((p) =>
    managerPermCodes.includes(p.code),
  );
  await prisma.rolePermission.deleteMany({ where: { roleId: roleManager.id } });
  await prisma.rolePermission.createMany({
    data: managerPerms.map((p) => ({
      roleId: roleManager.id,
      permissionId: p.id,
    })),
  });
  // Director: sign + create (Giám đốc ký duyệt, không duyệt văn bản)
  const directorPermCodes = [
    'DOC_VIEW',
    'DOC_SIGN',
    'DOC_PUBLISH',
    'DOC_CREATE',
    'REPORT_VIEW',
  ];
  const directorPerms = allPerms.filter((p) =>
    directorPermCodes.includes(p.code),
  );
  await prisma.rolePermission.deleteMany({
    where: { roleId: roleDirector.id },
  });
  await prisma.rolePermission.createMany({
    data: directorPerms.map((p) => ({
      roleId: roleDirector.id,
      permissionId: p.id,
    })),
  });
  console.log('✅ Role-Permission assignments done');
  console.log(
    '   MANAGER perms explicitly assigned:',
    managerPerms.map((p) => p.code).sort(),
  );
  console.log(
    '   DIRECTOR perms explicitly assigned:',
    directorPerms.map((p) => p.code).sort(),
  );

  // 6. Users (UserOrg — username PK, no local password)
  const usersData = [
    {
      employeeCode: 'ADM001',
      fullName: 'Nguyễn Văn Admin',
      username: 'admin',
      email: 'admin@bateco.vn',
      phone: '0912345678',
      departmentId: deptCNTT.id,
      positionId: null,
      roleId: roleAdmin.id,
      certActivated: true,
    },
  ];

  for (const u of usersData) {
    await prisma.userOrg.upsert({
      where: { username: u.username },
      update: {
        departmentId: u.departmentId,
        positionId: u.positionId,
        roleId: u.roleId,
        fullName: u.fullName,
        employeeCode: u.employeeCode,
        email: u.email,
        phone: u.phone,
        status: 'active',
        certActivated: u.certActivated,
      },
      create: {
        branchId: branch.id,
        status: 'active',
        ...u,
      },
    });
  }
  const purgeResult = await purgeNonAdminUsers(prisma);
  console.log(
    `✅ Users: admin only (removed ${purgeResult.deletedUsers} demo accounts)`,
  );
  console.log('   Employee list: Bravo ERP (vB20Employee_HrmExplore)');

  await prisma.departmentGroupMember.deleteMany({});
  await prisma.department.updateMany({ data: { managerUsername: null } });
  console.log('✅ Department group members & managers cleared');

  const adminUser = await prisma.userOrg.findFirstOrThrow({
    where: { username: 'admin' },
  });

  // 7. Document Types (need workflows first — create without defaultWorkflowId, link later)
  const dtCV = await findOrCreate(
    () =>
      prisma.documentType.findFirst({
        where: { branchId: branch.id, code: 'CV' },
      }),
    () =>
      prisma.documentType.create({
        data: {
          branchId: branch.id,
          name: 'Công văn',
          code: 'CV',
          description: 'Văn bản hành chính đi/đến',
          status: 'active',
        },
      }),
  );
  const dtQD = await findOrCreate(
    () =>
      prisma.documentType.findFirst({
        where: { branchId: branch.id, code: 'QD' },
      }),
    () =>
      prisma.documentType.create({
        data: {
          branchId: branch.id,
          name: 'Quyết định',
          code: 'QD',
          description: 'Văn bản quyết định nội bộ',
          status: 'active',
        },
      }),
  );
  const dtTT = await findOrCreate(
    () =>
      prisma.documentType.findFirst({
        where: { branchId: branch.id, code: 'TT' },
      }),
    () =>
      prisma.documentType.create({
        data: {
          branchId: branch.id,
          name: 'Tờ trình',
          code: 'TT',
          description: 'Văn bản tờ trình lãnh đạo',
          status: 'active',
        },
      }),
  );
  const dtDON = await findOrCreate(
    () =>
      prisma.documentType.findFirst({
        where: { branchId: branch.id, code: 'DON' },
      }),
    () =>
      prisma.documentType.create({
        data: {
          branchId: branch.id,
          name: 'Đơn từ bên ngoài',
          code: 'DON',
          description: 'Đơn/kiến nghị do người dùng ngoài gửi vào công ty',
          status: 'active',
        },
      }),
  );
  console.log(
    '✅ DocumentTypes:',
    [dtCV, dtQD, dtTT, dtDON].map((d) => d.code).join(', '),
  );

  // 8. Workflows
  const wfCV = await findOrCreate(
    () =>
      prisma.workflow.findFirst({
        where: { branchId: branch.id, code: 'WF_CV' },
      }),
    () =>
      prisma.workflow.create({
        data: {
          branchId: branch.id,
          name: 'Luồng phê duyệt Công văn',
          code: 'WF_CV',
          description: 'Quy trình duyệt công văn đi',
          documentTypeId: dtCV.id,
          status: 'active',
          version: 1,
          createdByUsername: adminUser.username,
        },
      }),
  );
  const wfQD = await findOrCreate(
    () =>
      prisma.workflow.findFirst({
        where: { branchId: branch.id, code: 'WF_QD' },
      }),
    () =>
      prisma.workflow.create({
        data: {
          branchId: branch.id,
          name: 'Luồng phê duyệt Quyết định',
          code: 'WF_QD',
          description: 'Quy trình duyệt quyết định nội bộ',
          documentTypeId: dtQD.id,
          status: 'active',
          version: 1,
          createdByUsername: adminUser.username,
        },
      }),
  );
  const wfTT = await findOrCreate(
    () =>
      prisma.workflow.findFirst({
        where: { branchId: branch.id, code: 'WF_TT' },
      }),
    () =>
      prisma.workflow.create({
        data: {
          branchId: branch.id,
          name: 'Luồng phê duyệt Tờ trình',
          code: 'WF_TT',
          description: 'Quy trình xét duyệt tờ trình',
          documentTypeId: dtTT.id,
          status: 'active',
          version: 1,
          createdByUsername: adminUser.username,
        },
      }),
  );
  const wfDON = await findOrCreate(
    () =>
      prisma.workflow.findFirst({
        where: { branchId: branch.id, code: 'WF_DON' },
      }),
    () =>
      prisma.workflow.create({
        data: {
          branchId: branch.id,
          name: 'Luồng xử lý đơn từ bên ngoài',
          code: 'WF_DON',
          description:
            'Người dùng ngoài nộp đơn → Nhân viên tiếp nhận → Trưởng phòng/Giám đốc xử lý',
          documentTypeId: dtDON.id,
          status: 'active',
          version: 1,
          createdByUsername: adminUser.username,
        },
      }),
  );
  console.log(
    '✅ Workflows:',
    [wfCV, wfQD, wfTT, wfDON].map((w) => w.code).join(', '),
  );

  // --- Specialized Test Workflows (Phase 16/17) ---
  const wfKD = await (prisma as any).workflow.upsert({
    where: { branchId_code: { branchId: branch.id, code: 'TEST_KD_01' } },
    update: { DomainId: domains['DOMAIN_KD'].id },
    create: {
      branchId: branch.id,
      name: 'Quy trình thử nghiệm Kinh doanh',
      code: 'TEST_KD_01',
      description: 'Luồng mẫu cho lĩnh vực Kinh doanh',
      documentTypeId: dtCV.id,
      status: 'active',
      version: 1,
      createdByUsername: adminUser.username,
      DomainId: domains['DOMAIN_KD'].id,
    },
  });

  const wfNS = await (prisma as any).workflow.upsert({
    where: { branchId_code: { branchId: branch.id, code: 'TEST_NS_01' } },
    update: { DomainId: domains['DOMAIN_NS'].id },
    create: {
      branchId: branch.id,
      name: 'Quy trình thử nghiệm Nhân sự',
      code: 'TEST_NS_01',
      description: 'Luồng mẫu cho lĩnh vực Nhân sự',
      documentTypeId: dtCV.id,
      status: 'active',
      version: 1,
      createdByUsername: adminUser.username,
      DomainId: domains['DOMAIN_NS'].id,
    },
  });

  const wfMAR = await (prisma as any).workflow.upsert({
    where: { branchId_code: { branchId: branch.id, code: 'TEST_MAR_01' } },
    update: { DomainId: domains['DOMAIN_MARCOM'].id },
    create: {
      branchId: branch.id,
      name: 'Quy trình thử nghiệm Marketing',
      code: 'TEST_MAR_01',
      description: 'Luồng mẫu cho lĩnh vực Marketing',
      documentTypeId: dtCV.id,
      status: 'active',
      version: 1,
      createdByUsername: adminUser.username,
      DomainId: domains['DOMAIN_MARCOM'].id,
    },
  });

  const wfIT = await (prisma as any).workflow.upsert({
    where: { branchId_code: { branchId: branch.id, code: 'TEST_IT_01' } },
    update: { DomainId: domains['DOMAIN_IT'].id },
    create: {
      branchId: branch.id,
      name: 'Quy trình thử nghiệm CNTT',
      code: 'TEST_IT_01',
      description: 'Luồng mẫu cho lĩnh vực CNTT',
      documentTypeId: dtCV.id,
      status: 'active',
      version: 1,
      createdByUsername: adminUser.username,
      DomainId: domains['DOMAIN_IT'].id,
    },
  });

  const wfGen = await (prisma as any).workflow.upsert({
    where: { branchId_code: { branchId: branch.id, code: 'TEST_GEN_01' } },
    update: { DomainId: null },
    create: {
      branchId: branch.id,
      name: 'Quy trình thử nghiệm Chung (Toàn hệ thống)',
      code: 'TEST_GEN_01',
      description: 'Luồng mẫu không gắn lĩnh vực cụ thể',
      documentTypeId: dtCV.id,
      status: 'active',
      version: 1,
      createdByUsername: adminUser.username,
      DomainId: null,
    },
  });
  console.log('✅ Specialized Workflows created');

  // 8.1. Domain-based Signing Workflows (Requested)
  console.log('🌱 Seeding domain-based workflows...');

  const DOMAIN_DEPT_MAP: Record<string, number> = {
    DOMAIN_KD: deptNV_MH.id,
    DOMAIN_KT_TC: deptNV_KT.id,
    DOMAIN_TC: deptNV_TC.id,
    DOMAIN_HC: deptHCVF.id,
    DOMAIN_NS: deptQTNS.id,
    DOMAIN_MARCOM: deptMAR.id,
    DOMAIN_IT: deptCNTT.id,
    DOMAIN_PC_RR: deptPC.id,
    DOMAIN_CU_DT: deptNV_DT.id,
  };

  for (const d of DOMAIN_DATA) {
    const domain = domains[d.code];
    if (!domain) continue;

    const domainSuffix = d.code.replace('DOMAIN_', '');
    const targetDeptId = DOMAIN_DEPT_MAP[d.code];

    // Workflow 1: NV trình ký (Employee Submits)
    const wfNV = await (prisma as any).workflow.upsert({
      where: {
        branchId_code: { branchId: branch.id, code: `WF_NV_${domainSuffix}` },
      },
      update: { DomainId: domain.id },
      create: {
        branchId: branch.id,
        name: `Trình ký nhân viên - ${d.name}`,
        code: `WF_NV_${domainSuffix}`,
        description: `Luồng trình ký cho nhân viên lĩnh vực ${d.name}`,
        documentTypeId: dtCV.id,
        status: 'active',
        version: 1,
        createdByUsername: adminUser.username,
        DomainId: domain.id,
      },
    });

    await Promise.all([
      upsertStep(wfNV.id, 1, {
        stepName: 'Nộp văn bản',
        actionType: 'submit',
        assigneeType: 'role',
        assigneeId: String(roleEmployee.id),
        deadlineHours: 24,
        allowDelegate: false,
      }),
      upsertStep(wfNV.id, 2, {
        stepName: 'Trưởng phòng phê duyệt',
        actionType: 'approve',
        assigneeType: 'department_head',
        assigneeId: String(targetDeptId),
        deadlineHours: 48,
        allowDelegate: true,
        sendBackToStep: 1,
      }),
      upsertStep(wfNV.id, 3, {
        stepName: 'Lãnh đạo ký duyệt',
        actionType: 'sign',
        assigneeType: 'role',
        assigneeId: String(roleDirector.id),
        deadlineHours: 48,
        allowDelegate: true,
        sendBackToStep: 1,
      }),
      upsertStep(wfNV.id, 4, {
        stepName: 'Lãnh đạo ban hành',
        actionType: 'publish',
        assigneeType: 'role',
        assigneeId: String(roleDirector.id),
        deadlineHours: 24,
        allowDelegate: false,
        sendBackToStep: 1,
      }),
    ]);

    // Workflow 2: TP trình ký (Manager Submits)
    const wfTP = await (prisma as any).workflow.upsert({
      where: {
        branchId_code: { branchId: branch.id, code: `WF_TP_${domainSuffix}` },
      },
      update: { DomainId: domain.id },
      create: {
        branchId: branch.id,
        name: `Trình ký trưởng phòng - ${d.name}`,
        code: `WF_TP_${domainSuffix}`,
        description: `Luồng trình ký cho trưởng phòng lĩnh vực ${d.name}`,
        documentTypeId: dtCV.id,
        status: 'active',
        version: 1,
        createdByUsername: adminUser.username,
        DomainId: domain.id,
      },
    });

    await Promise.all([
      upsertStep(wfTP.id, 1, {
        stepName: 'Trình văn bản',
        actionType: 'submit',
        assigneeType: 'role',
        assigneeId: String(roleManager.id),
        deadlineHours: 24,
        allowDelegate: false,
      }),
      upsertStep(wfTP.id, 2, {
        stepName: 'Trưởng khối ký duyệt',
        actionType: 'approve',
        assigneeType: 'block_head',
        deadlineHours: 48,
        allowDelegate: true,
        sendBackToStep: 1,
      }),
      upsertStep(wfTP.id, 3, {
        stepName: 'PTGD ký số',
        actionType: 'sign',
        assigneeType: 'ptgd',
        deadlineHours: 48,
        allowDelegate: true,
        sendBackToStep: 1,
      }),
      upsertStep(wfTP.id, 4, {
        stepName: 'PTGD ban hành',
        actionType: 'publish',
        assigneeType: 'ptgd',
        deadlineHours: 24,
        allowDelegate: false,
        sendBackToStep: 1,
      }),
    ]);
  }
  console.log('✅ Domain-based Workflows created');

  const BLOCK_TO_DOMAINS = [
    {
      block: deptCU_DT,
      blockWfCode: 'WF_TK_CU_DT',
      domains: [
        { code: 'WF_TK_KD', name: 'Kinh doanh' },
        { code: 'WF_TK_CU_DT', name: 'Cung ứng' },
      ],
    },
    {
      block: deptKT_TC,
      blockWfCode: 'WF_TK_KT_TC',
      domains: [
        { code: 'WF_TK_KT_TC', name: 'Tài chính' },
        { code: 'WF_TK_KT', name: 'Kế toán' },
        { code: 'WF_TK_TC', name: 'Tài chính' },
      ],
    },
    {
      block: deptNS_DV,
      blockWfCode: 'WF_TK_NS_DV',
      domains: [
        { code: 'WF_TK_NS_DV', name: 'Nhân sự' },
        { code: 'WF_TK_NS', name: 'Nhân sự' },
        { code: 'WF_TK_HC', name: 'Hành chính' },
        { code: 'WF_TK_IT', name: 'Công nghệ thông tin' },
        { code: 'WF_TK_PC', name: 'Pháp chế và Quản trị rủi ro' },
        { code: 'WF_TK_MAR', name: 'Marketing & Thương hiệu' },
      ],
    },
  ];

  // --- Cleanup legacy domain-specific block head workflows ---
  const legacyTkCodes = [
    'WF_TK_KD',
    'WF_TK_CU_DT',
    'WF_TK_KT_TC',
    'WF_TK_KT',
    'WF_TK_TC',
    'WF_TK_NS_DV',
    'WF_TK_NS',
    'WF_TK_HC',
    'WF_TK_IT',
    'WF_TK_PC',
    'WF_TK_MAR',
  ];
  // Filter out the 3 primary codes we want to keep
  const activeTkCodes = ['WF_TK_CU_DT', 'WF_TK_KT_TC', 'WF_TK_NS_DV'];
  const obsoleteCodes = legacyTkCodes.filter((c) => !activeTkCodes.includes(c));

  await prisma.workflow.updateMany({
    where: {
      branchId: branch.id,
      code: { in: obsoleteCodes },
      status: 'active',
    },
    data: { status: 'inactive' },
  });

  for (const group of BLOCK_TO_DOMAINS) {
    const targetName = `Trình ký trưởng khối - ${group.block.name}`;
    const targetCode = group.blockWfCode;

    // 1. Tìm tất cả các ứng viên (theo mã hoặc tên)
    const candidates = await prisma.workflow.findMany({
      where: {
        branchId: branch.id,
        OR: [{ code: targetCode }, { name: targetName }],
      },
      orderBy: { id: 'asc' },
    });

    let targetId = candidates.length > 0 ? candidates[0].id : -1;

    // Nếu có nhiều hơn 1 bản ghi, thử xóa các bản ghi "thừa"
    if (candidates.length > 1) {
      for (let i = 1; i < candidates.length; i++) {
        try {
          await (prisma as any).workflow.delete({
            where: { id: candidates[i].id },
          });
        } catch (e) {
          await (prisma as any).workflow.update({
            where: { id: candidates[i].id },
            data: {
              status: 'inactive',
              code: `DUP_${candidates[i].id}_${targetCode}`,
            },
          });
        }
      }
    }

    const wf = await (prisma as any).workflow.upsert({
      where: { id: targetId },
      update: {
        name: targetName,
        code: targetCode,
        status: 'active',
        DomainId: null,
      },
      create: {
        branchId: branch.id,
        name: targetName,
        code: targetCode,
        description: `Luồng trình ký dành riêng cho Trưởng khối ${group.block.name}`,
        documentTypeId: dtCV.id,
        status: 'active',
        version: 1,
        createdByUsername: adminUser.username,
        DomainId: null,
      },
    });

    await Promise.all([
      upsertStep(wf.id, 1, {
        stepName: 'Trình văn bản',
        actionType: 'submit',
        assigneeType: 'block_head',
        assigneeId: String(group.block.id),
        deadlineHours: 24,
        allowDelegate: false,
      }),
      upsertStep(wf.id, 2, {
        stepName: 'PTGD ký duyệt',
        actionType: 'approve',
        assigneeType: 'ptgd',
        deadlineHours: 48,
        allowDelegate: true,
        sendBackToStep: 1,
      }),
      upsertStep(wf.id, 3, {
        stepName: 'TGD ký số',
        actionType: 'sign',
        assigneeType: 'tgd',
        deadlineHours: 48,
        allowDelegate: true,
        sendBackToStep: 1,
      }),
      upsertStep(wf.id, 4, {
        stepName: 'TGD ban hành',
        actionType: 'publish',
        assigneeType: 'tgd',
        deadlineHours: 24,
        allowDelegate: false,
        sendBackToStep: 1,
      }),
    ]);
  }
  console.log('✅ 3 block-level workflows synchronized (Step 1 = TK)');

  // WF_CV: Nộp → Trưởng phòng duyệt → Lãnh đạo ký → Lãnh đạo ban hành
  async function upsertStep(
    workflowId: number,
    stepOrder: number,
    data: object,
  ) {
    const existing = await prisma.workflowStep.findFirst({
      where: { workflowId, stepOrder },
    });
    if (existing) {
      return prisma.workflowStep.update({
        where: { id: existing.id },
        data: data as any,
      });
    }
    return prisma.workflowStep.create({
      data: { workflowId, stepOrder, ...data } as any,
    });
  }

  const [stepCV1, stepCV2, stepCV3, stepCV4] = await Promise.all([
    upsertStep(wfCV.id, 1, {
      stepName: 'Nộp văn bản',
      actionType: 'submit',
      assigneeType: 'role',
      assigneeId: String(roleEmployee.id),
      deadlineHours: 24,
      allowDelegate: false,
    }),
    upsertStep(wfCV.id, 2, {
      stepName: 'Trưởng phòng phê duyệt',
      actionType: 'approve',
      assigneeType: 'role',
      assigneeId: String(roleManager.id),
      deadlineHours: 48,
      allowDelegate: true,
    }),
    upsertStep(wfCV.id, 3, {
      stepName: 'Lãnh đạo ký duyệt',
      actionType: 'sign',
      assigneeType: 'role',
      assigneeId: String(roleDirector.id),
      deadlineHours: 48,
      allowDelegate: true,
    }),
    upsertStep(wfCV.id, 4, {
      stepName: 'Ban hành văn bản',
      actionType: 'publish',
      assigneeType: 'role',
      assigneeId: String(roleDirector.id),
      deadlineHours: 24,
      allowDelegate: false,
    }),
  ]);

  // WF_QD: Nộp → Lãnh đạo ký → Ban hành (Lãnh đạo ban hành)
  const [stepQD1, stepQD2, stepQD3] = await Promise.all([
    upsertStep(wfQD.id, 1, {
      stepName: 'Nộp quyết định',
      actionType: 'submit',
      assigneeType: 'role',
      assigneeId: String(roleEmployee.id),
      deadlineHours: 24,
      allowDelegate: false,
    }),
    upsertStep(wfQD.id, 2, {
      stepName: 'Lãnh đạo ký',
      actionType: 'sign',
      assigneeType: 'role',
      assigneeId: String(roleDirector.id),
      deadlineHours: 48,
      allowDelegate: true,
    }),
    upsertStep(wfQD.id, 3, {
      stepName: 'Ban hành văn bản',
      actionType: 'publish',
      assigneeType: 'role',
      assigneeId: String(roleDirector.id),
      deadlineHours: 24,
      allowDelegate: false,
    }),
  ]);

  // WF_TT: Nộp → Trưởng phòng xem xét → Lãnh đạo phê duyệt → Ban hành (Trưởng phòng ban hành)
  const [stepTT1, stepTT2, stepTT3, stepTT4] = await Promise.all([
    upsertStep(wfTT.id, 1, {
      stepName: 'Nộp tờ trình',
      actionType: 'submit',
      assigneeType: 'role',
      assigneeId: String(roleEmployee.id),
      deadlineHours: 24,
      allowDelegate: false,
    }),
    upsertStep(wfTT.id, 2, {
      stepName: 'Trưởng phòng xem xét',
      actionType: 'review',
      assigneeType: 'role',
      assigneeId: String(roleManager.id),
      deadlineHours: 48,
      allowDelegate: false,
    }),
    upsertStep(wfTT.id, 3, {
      stepName: 'Lãnh đạo phê duyệt',
      actionType: 'approve',
      assigneeType: 'role',
      assigneeId: String(roleDirector.id),
      deadlineHours: 48,
      allowDelegate: true,
    }),
    upsertStep(wfTT.id, 4, {
      stepName: 'Ban hành văn bản',
      actionType: 'publish',
      assigneeType: 'role',
      assigneeId: String(roleManager.id),
      deadlineHours: 24,
      allowDelegate: false,
    }),
  ]);
  // WF_DON: Người dùng ngoài nộp đơn → Nhân viên tiếp nhận → Trưởng phòng xem xét → Lãnh đạo ký
  const [stepDON1, stepDON2, stepDON3, stepDON4] = await Promise.all([
    upsertStep(wfDON.id, 1, {
      stepName: 'Người dùng nộp đơn',
      actionType: 'submit',
      assigneeType: 'role',
      assigneeId: String(roleCustomer.id),
      deadlineHours: 24,
      allowDelegate: false,
    }),
    upsertStep(wfDON.id, 2, {
      stepName: 'Nhân viên tiếp nhận đơn',
      actionType: 'review',
      assigneeType: 'role',
      assigneeId: String(roleEmployee.id),
      deadlineHours: 48,
      allowDelegate: false,
    }),
    upsertStep(wfDON.id, 3, {
      stepName: 'Trưởng phòng xem xét',
      actionType: 'approve',
      assigneeType: 'role',
      assigneeId: String(roleManager.id),
      deadlineHours: 48,
      allowDelegate: true,
    }),
    upsertStep(wfDON.id, 4, {
      stepName: 'Lãnh đạo ký',
      actionType: 'sign',
      assigneeType: 'role',
      assigneeId: String(roleDirector.id),
      deadlineHours: 48,
      allowDelegate: true,
    }),
  ]);

  // Steps for Specialized Workflows (Reusing Step 1 logic)
  const testWfIds = [wfKD.id, wfNS.id, wfMAR.id, wfIT.id, wfGen.id];
  for (const wfId of testWfIds) {
    await upsertStep(wfId, 1, {
      stepName: 'Nộp văn bản thử nghiệm',
      actionType: 'submit',
      assigneeType: 'role',
      assigneeId: String(roleEmployee.id),
      deadlineHours: 24,
      allowDelegate: false,
    });
  }

  console.log(
    '✅ WorkflowSteps: WF_CV(4 steps), WF_QD(3 steps), WF_TT(3 steps), WF_DON(4 steps), +5 Test Flows(1 step each)',
  );
  console.log(
    '✅ WorkflowSteps: WF_CV(4 steps), WF_QD(3 steps), WF_TT(3 steps), WF_DON(4 steps)',
  );

  // Link default workflows to document types
  await prisma.documentType.update({
    where: { id: dtCV.id },
    data: { defaultWorkflowId: wfCV.id },
  });
  await prisma.documentType.update({
    where: { id: dtQD.id },
    data: { defaultWorkflowId: wfQD.id },
  });
  await prisma.documentType.update({
    where: { id: dtTT.id },
    data: { defaultWorkflowId: wfTT.id },
  });
  await prisma.documentType.update({
    where: { id: dtDON.id },
    data: { defaultWorkflowId: wfDON.id },
  });
  console.log('✅ DocumentType ↔ Workflow links updated');

  // 10–14. Demo documents/notifications skipped (employees from Bravo ERP)

  // 15. System Settings (company defaults including logo)
  const companySettings = [
    { key: 'name', value: 'Tổng công ty Bateco' },
    { key: 'shortName', value: 'Bateco' },
    { key: 'taxId', value: '0100123456' },
    { key: 'address', value: 'Số 1 Liễu Giai, Ba Đình, Hà Nội' },
    { key: 'phone', value: '024 3456 7890' },
    { key: 'email', value: 'info@bateco.vn' },
    { key: 'website', value: 'https://bateco.vn' },
    { key: 'logo_url', value: '' },
  ];
  for (const s of companySettings) {
    const exists = await prisma.systemSetting.findFirst({
      where: { branchId: branch.id, group: 'company', key: s.key },
    });
    if (!exists) {
      await prisma.systemSetting.create({
        data: {
          branchId: branch.id,
          group: 'company',
          key: s.key,
          value: s.value,
        },
      });
    }
  }
  console.log('✅ System settings (company) seeded');

  console.log('\n🎉 Seed complete!');
  console.log('\n📋 Org identity:');
  console.log('   admin (ADM001) → Quản trị hệ thống — đăng nhập qua SSO');
  console.log('   Danh sách nhân viên: lấy từ Bravo ERP');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

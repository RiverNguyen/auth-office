import { PrismaClient } from '@prisma/client';
// @ts-ignore
import * as bcrypt from 'bcrypt';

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

  // Helper: Hàm giúp gán quyền cho Role (xóa cũ thêm mới để đồng bộ)
  async function assignPermissions(roleId: number, permissions: any[]) {
    await prisma.rolePermission.deleteMany({ where: { roleId } });
    if (permissions.length > 0) {
      await prisma.rolePermission.createMany({
        data: permissions.map(p => ({ roleId, permissionId: p.id })),
      });
    }
  }

  // 2. Roles
  const roles = [
    { code: 'ROLE_ADMIN', name: 'Quản trị hệ thống', description: 'Toàn quyền quản trị' },
    { code: 'ROLE_EMPLOYEE', name: 'Nhân viên', description: 'Soạn thảo văn bản' },
    { code: 'ROLE_MANAGER', name: 'Trưởng phòng', description: 'Ký duyệt cấp phòng' },
    { code: 'ROLE_DIRECTOR', name: 'Lãnh đạo', description: 'Ký và ban hành văn bản' },
    { code: 'ROLE_SECRETARY', name: 'Văn thư', description: 'Hành chính, sơ duyệt và ban hành' },
    { code: 'ROLE_CUSTOMER', name: 'Người dùng ngoài', description: 'Người dùng bên ngoài gửi đơn' },
  ];

  const roleMap: Record<string, any> = {};
  for (const r of roles) {
    roleMap[r.code] = await prisma.role.upsert({
      where: { branchId_code: { branchId: branch.id, code: r.code } },
      update: { name: r.name, description: r.description, status: 'active', isSystem: true },
      create: { branchId: branch.id, ...r, status: 'active', isSystem: true },
    });
  }
  
  const roleAdmin = roleMap['ROLE_ADMIN'];
  const roleEmployee = roleMap['ROLE_EMPLOYEE'];
  const roleManager = roleMap['ROLE_MANAGER'];
  const roleDirector = roleMap['ROLE_DIRECTOR'];
  const roleSecretary = roleMap['ROLE_SECRETARY'];
  const roleCustomer = roleMap['ROLE_CUSTOMER'];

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
    { name: 'Hành chính', code: 'DOMAIN_HC' }
  ];

  const domains: Record<string, any> = {};
  for (const d of DOMAIN_DATA) {
    const domain = await prisma.domain.upsert({
      where: { branchId_code: { branchId: branch.id, code: d.code } },
      update: { name: d.name },
      create: { branchId: branch.id, ...d, status: 'active' }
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
    () => prisma.department.findFirst({ where: { branchId: branch.id, code: 'DEPT_HDQT' } }),
    () => prisma.department.create({ data: { branchId: branch.id, name: 'HỘI ĐỒNG QUẢN TRỊ', code: 'DEPT_HDQT', type: 'board', description: 'Cơ quan quyền lực cao nhất', status: 'active', sortOrder: 1 } }),
  );

  // Level 1: Tổng Giám đốc
  const deptTGD = await findOrCreate(
    () => prisma.department.findFirst({ where: { branchId: branch.id, code: 'DEPT_TGD' } }),
    () => prisma.department.create({ data: { branchId: branch.id, name: 'Tổng Giám đốc', code: 'DEPT_TGD', type: 'board', parentId: deptHDQT.id, description: 'Cấp điều hành cao nhất', status: 'active', sortOrder: 1 } }),
  );

  // Level 2: Phó Tổng Giám đốc
  const deptPTGD_1 = await findOrCreate(
    () => prisma.department.findFirst({ where: { branchId: branch.id, code: 'DEPT_PTGD_1' } }),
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
    () => prisma.department.findFirst({ where: { branchId: branch.id, code: 'DEPT_PTGD_2' } }),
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
    () => prisma.department.findFirst({ where: { branchId: branch.id, code: 'DEPT_CU_DT' } }),
    () => prisma.department.create({ data: { branchId: branch.id, name: 'Khối Cung ứng - Đấu thầu', code: 'DEPT_CU_DT', type: 'block', parentId: deptPTGD_1.id, description: 'Phó TGĐ điều hành', status: 'active', sortOrder: 1 } }),
  );
  const deptKT_TC = await findOrCreate(
    () => prisma.department.findFirst({ where: { branchId: branch.id, code: 'DEPT_KT_TC' } }),
    () => prisma.department.create({ data: { branchId: branch.id, name: 'Khối Kế toán - Tài chính', code: 'DEPT_KT_TC', type: 'block', parentId: deptTGD.id, description: 'TGĐ trực tiếp chỉ đạo', status: 'active', sortOrder: 2 } }),
  );
  const deptNS_DV = await findOrCreate(
    () => prisma.department.findFirst({ where: { branchId: branch.id, code: 'DEPT_NS_DV' } }),
    () => prisma.department.create({ data: { branchId: branch.id, name: 'Khối Nhân sự & Dịch vụ TH', code: 'DEPT_NS_DV', type: 'block', parentId: deptPTGD_2.id, description: 'Phó TGĐ điều hành', status: 'active', sortOrder: 3 } }),
  );

  await prisma.department.update({ where: { id: deptCU_DT.id }, data: { parentId: deptPTGD_1.id } });
  await prisma.department.update({ where: { id: deptKT_TC.id }, data: { parentId: deptTGD.id } });
  await prisma.department.update({ where: { id: deptNS_DV.id }, data: { parentId: deptPTGD_2.id } });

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
  const deptNV_DT = await findOrCreate(
    () => prisma.department.findFirst({ where: { branchId: branch.id, code: 'DEPT_NV_DT' } }),
    () => prisma.department.create({ data: { branchId: branch.id, name: 'QL Nghiệp vụ Đấu thầu', code: 'DEPT_NV_DT', parentId: deptCU_DT.id, status: 'active', sortOrder: 1 } }),
  );
  const deptNV_MH = await findOrCreate(
    () => prisma.department.findFirst({ where: { branchId: branch.id, code: 'DEPT_NV_MH' } }),
    () => prisma.department.create({ data: { branchId: branch.id, name: 'QL Nghiệp vụ Mua hàng', code: 'DEPT_NV_MH', parentId: deptCU_DT.id, status: 'active', sortOrder: 2 } }),
  );
  const deptNV_KT = await findOrCreate(
    () => prisma.department.findFirst({ where: { branchId: branch.id, code: 'DEPT_NV_KT' } }),
    () => prisma.department.create({ data: { branchId: branch.id, name: 'QL Nghiệp vụ Kế toán', code: 'DEPT_NV_KT', parentId: deptKT_TC.id, status: 'active', sortOrder: 1 } }),
  );
  const deptNV_TC = await findOrCreate(
    () => prisma.department.findFirst({ where: { branchId: branch.id, code: 'DEPT_NV_TC' } }),
    () => prisma.department.create({ data: { branchId: branch.id, name: 'QL Nghiệp vụ Tài chính', code: 'DEPT_NV_TC', parentId: deptKT_TC.id, status: 'active', sortOrder: 2 } }),
  );
  const deptQTNS = await findOrCreate(
    () => prisma.department.findFirst({ where: { branchId: branch.id, code: 'DEPT_QTNS' } }),
    () => prisma.department.create({ data: { branchId: branch.id, name: 'Quản trị Nguồn nhân lực', code: 'DEPT_QTNS', parentId: deptNS_DV.id, status: 'active', sortOrder: 1 } }),
  );
  const deptHCVF = await findOrCreate(
    () => prisma.department.findFirst({ where: { branchId: branch.id, code: 'DEPT_HCVF' } }),
    () => prisma.department.create({ data: { branchId: branch.id, name: 'Hành chính - Văn phòng', code: 'DEPT_HCVF', parentId: deptNS_DV.id, status: 'active', sortOrder: 2 } }),
  );
  const deptCNTT = await findOrCreate(
    () => prisma.department.findFirst({ where: { branchId: branch.id, code: 'DEPT_CNTT' } }),
    () => prisma.department.create({ data: { branchId: branch.id, name: 'Công nghệ TT', code: 'DEPT_CNTT', parentId: deptNS_DV.id, status: 'active', sortOrder: 3 } }),
  );
  const deptPC = await findOrCreate(
    () => prisma.department.findFirst({ where: { branchId: branch.id, code: 'DEPT_PC' } }),
    () => prisma.department.create({ data: { branchId: branch.id, name: 'Pháp chế', code: 'DEPT_PC', parentId: deptNS_DV.id, status: 'active', sortOrder: 4 } }),
  );
  const deptMAR = await findOrCreate(
    () => prisma.department.findFirst({ where: { branchId: branch.id, code: 'DEPT_MAR' } }),
    () => prisma.department.create({ data: { branchId: branch.id, name: 'Phòng Marketing', code: 'DEPT_MAR', parentId: deptNS_DV.id, status: 'active', sortOrder: 5 } }),
  );

  // 3.1 Link Departments to Domains
  const DEPT_DOMAIN_MAPPINGS = [
    { deptCode: 'DEPT_CU_DT', domainCodes: ['DOMAIN_CU_DT'] },
    { deptCode: 'DEPT_KT_TC', domainCodes: ['DOMAIN_KT_TC', 'DOMAIN_TC'] },
    { deptCode: 'DEPT_NS_DV', domainCodes: ['DOMAIN_NS', 'DOMAIN_MARCOM', 'DOMAIN_IT', 'DOMAIN_PC_RR', 'DOMAIN_HC'] },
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
    const dept = await prisma.department.findFirst({ where: { branchId: branch.id, code: m.deptCode } });
    if (dept) {
      // Clean old associations to ensure fresh mapping
      await prisma.departmentDomain.deleteMany({ where: { departmentId: dept.id } });
      for (const dCode of m.domainCodes) {
        if (domains[dCode]) {
          await prisma.departmentDomain.create({
            data: { departmentId: dept.id, domainId: domains[dCode].id }
          });
        }
      }
    }
  }
  console.log('✅ Department-Domain mappings updated');

  await prisma.department.updateMany({
    where: { branchId: branch.id, code: { in: ['DEPT_BGD', 'DEPT_HC', 'DEPT_KD'] } },
    data: { status: 'inactive', type: 'department' },
  });

  console.log('✅ Departments: New hierarchy only (legacy departments retired)');

  // 4. Department Groups (for tab "Các nhóm")
  async function upsertGroup(
    department: { id: number; branchId: number },
    code: string,
    name: string,
    tone: 'teal' | 'mustard' | 'purple',
    sortOrder: number,
  ) {
    const existing = await prisma.departmentGroup.findFirst({
      where: { branchId: department.branchId, code },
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
        branchId: department.branchId,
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
  await upsertGroup({ id: deptNV_DT.id, branchId: branch.id }, 'GRP_DT_CV', 'Chuyên viên đấu thầu (2)', 'mustard', 1);

  // Mua hàng
  await upsertGroup({ id: deptNV_MH.id, branchId: branch.id }, 'GRP_MH_TN', 'Trưởng nhóm mua hàng (2)', 'teal', 1);
  await upsertGroup({ id: deptNV_MH.id, branchId: branch.id }, 'GRP_MH_CV_1', 'Chuyên viên mua hàng (1)', 'mustard', 2);
  await upsertGroup({ id: deptNV_MH.id, branchId: branch.id }, 'GRP_MH_CV_2', 'Chuyên viên mua hàng (2)', 'mustard', 3);
  await upsertGroup({ id: deptNV_MH.id, branchId: branch.id }, 'GRP_LOGISTICS', 'Nhân viên Logistics (1)', 'purple', 4);

  // Kế toán
  await upsertGroup({ id: deptNV_KT.id, branchId: branch.id }, 'GRP_KT_TN', 'Trưởng nhóm kế toán', 'teal', 1);
  await upsertGroup({ id: deptNV_KT.id, branchId: branch.id }, 'GRP_KT_CV', 'Chuyên viên kế toán (2)', 'mustard', 2);

  // Tài chính
  await upsertGroup({ id: deptNV_TC.id, branchId: branch.id }, 'GRP_TC_CV', 'Chuyên viên Tài chính (1)', 'mustard', 1);

  // QTNS
  await upsertGroup({ id: deptQTNS.id, branchId: branch.id }, 'GRP_QTNS_TN', 'Trưởng nhóm điều phối', 'teal', 1);
  await upsertGroup({ id: deptQTNS.id, branchId: branch.id }, 'GRP_QTNS_CV', 'Chuyên viên Nhân sự (1)', 'mustard', 2);
  await upsertGroup({ id: deptQTNS.id, branchId: branch.id }, 'GRP_DRIVER', 'Lái xe (3)', 'purple', 3);

  // HCVP
  await upsertGroup({ id: deptHCVF.id, branchId: branch.id }, 'GRP_HC_CV', 'Chuyên viên hành chính (1)', 'mustard', 1);
  await upsertGroup({ id: deptHCVF.id, branchId: branch.id }, 'GRP_HC_NV', 'Nhân viên hành chính (1)', 'purple', 2);

  // CNTT
  await upsertGroup({ id: deptCNTT.id, branchId: branch.id }, 'GRP_IT_KS', 'Kỹ sư công nghệ TT (1)', 'mustard', 1);
  await upsertGroup({ id: deptCNTT.id, branchId: branch.id }, 'GRP_IT_CV', 'Chuyên viên kỹ thuật (2)', 'mustard', 2);
  await upsertGroup({ id: deptCNTT.id, branchId: branch.id }, 'GRP_HELPDESK', 'IT Helpdesk (1)', 'purple', 3);

  // Pháp chế
  await upsertGroup({ id: deptPC.id, branchId: branch.id }, 'GRP_PC_CV', 'Chuyên viên pháp chế (2)', 'mustard', 1);

  // 5. Positions
  const posGD = await findOrCreate(
    () => prisma.position.findFirst({ where: { branchId: branch.id, code: 'POS_GD' } }),
    () => prisma.position.create({ data: { branchId: branch.id, name: 'Giám đốc', code: 'POS_GD', description: 'Giám đốc điều hành', level: 5, status: 'active' } }),
  );
  const posTP = await findOrCreate(
    () => prisma.position.findFirst({ where: { branchId: branch.id, code: 'POS_TP' } }),
    () => prisma.position.create({ data: { branchId: branch.id, name: 'Trưởng phòng', code: 'POS_TP', description: 'Trưởng đơn vị', level: 3, status: 'active' } }),
  );
  const posNV = await findOrCreate(
    () => prisma.position.findFirst({ where: { branchId: branch.id, code: 'POS_NV' } }),
    () => prisma.position.create({ data: { branchId: branch.id, name: 'Nhân viên', code: 'POS_NV', description: 'Chuyên viên nghiệp vụ', level: 1, status: 'active' } }),
  );
  const posVT = await findOrCreate(
    () => prisma.position.findFirst({ where: { branchId: branch.id, code: 'POS_VT' } }),
    () => prisma.position.create({ data: { branchId: branch.id, name: 'Văn thư', code: 'POS_VT', description: 'Chuyên viên văn thư', level: 1, status: 'active' } }),
  );

  // New Positions
  const posTGD = await findOrCreate(
    () => prisma.position.findFirst({ where: { branchId: branch.id, code: 'POS_TGD' } }),
    () => prisma.position.create({ data: { branchId: branch.id, name: 'Tổng Giám đốc', code: 'POS_TGD', description: 'Cấp điều hành cao nhất', level: 6, status: 'active' } }),
  );
  const posPTGD = await findOrCreate(
    () => prisma.position.findFirst({ where: { branchId: branch.id, code: 'POS_PTGD' } }),
    () => prisma.position.create({ data: { branchId: branch.id, name: 'Phó Tổng Giám đốc', code: 'POS_PTGD', description: 'Cấp quản lý trung gian', level: 5, status: 'active' } }),
  );
  const posTK = await findOrCreate(
    () => prisma.position.findFirst({ where: { branchId: branch.id, code: 'POS_TK' } }),
    () => prisma.position.create({ data: { branchId: branch.id, name: 'Trưởng khối', code: 'POS_TK', description: 'Trưởng các khối chuyên biệt', level: 4, status: 'active' } }),
  );
  const posQLNV = await findOrCreate(
    () => prisma.position.findFirst({ where: { branchId: branch.id, code: 'POS_QLNV' } }),
    () => prisma.position.create({ data: { branchId: branch.id, name: 'Quản lý nghiệp vụ', code: 'POS_QLNV', description: 'Quản lý mảng nghiệp vụ', level: 3, status: 'active' } }),
  );
  const posTN = await findOrCreate(
    () => prisma.position.findFirst({ where: { branchId: branch.id, code: 'POS_TN' } }),
    () => prisma.position.create({ data: { branchId: branch.id, name: 'Trưởng nhóm', code: 'POS_TN', description: 'Trưởng nhóm chuyên trách', level: 2, status: 'active' } }),
  );
  const posCV = await findOrCreate(
    () => prisma.position.findFirst({ where: { branchId: branch.id, code: 'POS_CV' } }),
    () => prisma.position.create({ data: { branchId: branch.id, name: 'Chuyên viên', code: 'POS_CV', description: 'Chuyên viên nghiệp vụ', level: 2, status: 'active' } }),
  );
  const posQTVHT = await findOrCreate(
    () => prisma.position.findFirst({ where: { branchId: branch.id, code: 'POS_QTVHT' } }),
    () =>
      prisma.position.create({
        data: {
          branchId: branch.id,
          name: 'Quản trị viên hệ thống',
          code: 'POS_QTVHT',
          description: 'Quản trị cấu hình, người dùng và vận hành hệ thống',
          level: 3,
          status: 'active',
        },
      }),
  );

  void posGD; // vẫn tạo POS_GD trong DB; seed hiện không gán user demo nào

  console.log('✅ Positions: Old + New Hierarchy added');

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
    { code: 'settings:edit', name: 'Chỉnh sửa cài đặt hệ thống', module: 'settings' },
    { code: 'DOC_VIEW', name: 'Xem văn bản', module: 'documents' },
    { code: 'DOC_CREATE', name: 'Tạo văn bản', module: 'documents' },
    { code: 'DOC_APPROVE', name: 'Duyệt văn bản', module: 'documents' },
    { code: 'DOC_SIGN', name: 'Ký văn bản', module: 'documents' },
    { code: 'DOC_PUBLISH', name: 'Ban hành văn bản', module: 'documents' },
    { code: 'WORKFLOW_MANAGE', name: 'Quản lý luồng phê duyệt', module: 'workflows' },
    { code: 'ADMIN_DASHBOARD', name: 'Xem dashboard quản trị', module: 'admin' },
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

  await assignPermissions(roleAdmin.id, allPerms);
  const employeePermCodes = ['DOC_VIEW', 'DOC_CREATE'];
  const employeePerms = allPerms.filter(p => employeePermCodes.includes(p.code));
  await assignPermissions(roleEmployee.id, employeePerms);
  await assignPermissions(roleCustomer.id, employeePerms);
  const managerPermCodes = ['DOC_VIEW', 'DOC_CREATE', 'DOC_SIGN', 'DOC_PUBLISH', 'REPORT_VIEW'];
  const managerPerms = allPerms.filter(p => managerPermCodes.includes(p.code));
  await assignPermissions(roleManager.id, managerPerms);

  const directorPermCodes = ['DOC_VIEW', 'DOC_SIGN', 'DOC_PUBLISH', 'DOC_CREATE', 'REPORT_VIEW'];
  const directorPerms = allPerms.filter(p => directorPermCodes.includes(p.code));
  await assignPermissions(roleDirector.id, directorPerms);

  const secretaryPermCodes = ['DOC_VIEW', 'DOC_PUBLISH', 'DOC_CREATE', 'DOC_APPROVE'];
  const secretaryPerms = allPerms.filter(p => secretaryPermCodes.includes(p.code));
  await assignPermissions(roleSecretary.id, secretaryPerms);

  console.log('✅ Role-Permission assignments done (Admin, Employee, Customer, Manager, Director, Secretary)');
  console.log('   MANAGER perms explicitly assigned:', managerPerms.map(p => p.code).sort());
  console.log('   DIRECTOR perms explicitly assigned:', directorPerms.map(p => p.code).sort());
  console.log('   SECRETARY perms explicitly assigned:', secretaryPerms.map(p => p.code).sort());

  // 6. Users
  const salt = 10;
  const defaultPassword = await bcrypt.hash('Admin@123', salt);

  const usersData = [
    { employeeCode: 'NV001', fullName: 'Nguyễn Văn Admin', username: 'admin', email: 'admin@bateco.vn', phone: '0912345678', departmentId: deptCNTT.id, positionId: posQTVHT.id, roleId: roleAdmin.id },
    { employeeCode: 'NV002', fullName: 'Lê Thị Nhân Viên', username: 'nhanvien', email: 'nhanvien@bateco.vn', phone: '0912345679', departmentId: deptHCVF.id, positionId: posNV.id, roleId: roleEmployee.id },
    { employeeCode: 'NV005', fullName: 'Bùi Văn Văn Thư', username: 'vanthu', email: 'secretary@bateco.vn', phone: '0912345682', departmentId: deptHCVF.id, positionId: posVT.id, roleId: roleSecretary.id },
    { employeeCode: 'EXT001', fullName: 'Người dùng ngoài', username: 'external', email: 'external@bateco.vn', phone: '0912345683', roleId: roleCustomer.id },

    // Demo users theo Nhóm/tiểu nhóm nghiệp vụ (tab "Các nhóm")
    // Đấu thầu
    { employeeCode: 'DT001', fullName: 'CV Đấu thầu 01', username: 'cv_dauthau_01', email: 'cv_dauthau_01@bateco.vn', phone: '0911111101', departmentId: deptNV_DT.id, positionId: posCV.id, roleId: roleEmployee.id },
    { employeeCode: 'DT002', fullName: 'CV Đấu thầu 02', username: 'cv_dauthau_02', email: 'cv_dauthau_02@bateco.vn', phone: '0911111102', departmentId: deptNV_DT.id, positionId: posCV.id, roleId: roleEmployee.id },

    // Mua hàng
    { employeeCode: 'MH001', fullName: 'Trưởng nhóm Mua hàng 01', username: 'tn_muahang_01', email: 'tn_muahang_01@bateco.vn', phone: '0911111201', departmentId: deptNV_MH.id, positionId: posTN.id, roleId: roleEmployee.id },
    { employeeCode: 'MH002', fullName: 'Trưởng nhóm Mua hàng 02', username: 'tn_muahang_02', email: 'tn_muahang_02@bateco.vn', phone: '0911111202', departmentId: deptNV_MH.id, positionId: posTN.id, roleId: roleEmployee.id },
    { employeeCode: 'MH003', fullName: 'CV Mua hàng 01', username: 'cv_muahang_01', email: 'cv_muahang_01@bateco.vn', phone: '0911111203', departmentId: deptNV_MH.id, positionId: posCV.id, roleId: roleEmployee.id },
    { employeeCode: 'MH004', fullName: 'CV Mua hàng 02', username: 'cv_muahang_02', email: 'cv_muahang_02@bateco.vn', phone: '0911111204', departmentId: deptNV_MH.id, positionId: posCV.id, roleId: roleEmployee.id },
    { employeeCode: 'LOG001', fullName: 'Nhân viên Logistics', username: 'nv_logistics', email: 'nv_logistics@bateco.vn', phone: '0911111301', departmentId: deptNV_MH.id, positionId: posNV.id, roleId: roleEmployee.id },

    // Kế toán
    { employeeCode: 'KT001', fullName: 'Trưởng nhóm Kế toán', username: 'tn_ketoan', email: 'tn_ketoan@bateco.vn', phone: '0911111401', departmentId: deptNV_KT.id, positionId: posTN.id, roleId: roleEmployee.id },
    { employeeCode: 'KT002', fullName: 'CV Kế toán 01', username: 'cv_ketoan_01', email: 'cv_ketoan_01@bateco.vn', phone: '0911111402', departmentId: deptNV_KT.id, positionId: posCV.id, roleId: roleEmployee.id },
    { employeeCode: 'KT003', fullName: 'CV Kế toán 02', username: 'cv_ketoan_02', email: 'cv_ketoan_02@bateco.vn', phone: '0911111403', departmentId: deptNV_KT.id, positionId: posCV.id, roleId: roleEmployee.id },

    // Tài chính
    { employeeCode: 'TC001', fullName: 'CV Tài chính', username: 'cv_taichinh', email: 'cv_taichinh@bateco.vn', phone: '0911111501', departmentId: deptNV_TC.id, positionId: posCV.id, roleId: roleEmployee.id },

    // QTNS / Điều phối / Lái xe
    { employeeCode: 'NS001', fullName: 'Trưởng nhóm Điều phối', username: 'tn_dieuphoi', email: 'tn_dieuphoi@bateco.vn', phone: '0911111601', departmentId: deptQTNS.id, positionId: posTN.id, roleId: roleEmployee.id },
    { employeeCode: 'NS002', fullName: 'CV Nhân sự', username: 'cv_nhansu', email: 'cv_nhansu@bateco.vn', phone: '0911111602', departmentId: deptQTNS.id, positionId: posCV.id, roleId: roleEmployee.id },
    { employeeCode: 'LX001', fullName: 'Nguyễn Đình Dậu', username: 'laixe_dau', email: 'laixe_dau@bateco.vn', phone: '0911111701', departmentId: deptQTNS.id, positionId: posNV.id, roleId: roleEmployee.id },
    { employeeCode: 'LX002', fullName: 'Lưu Hữu Thế', username: 'laixe_the', email: 'laixe_the@bateco.vn', phone: '0911111702', departmentId: deptQTNS.id, positionId: posNV.id, roleId: roleEmployee.id },
    { employeeCode: 'LX003', fullName: 'Nguyễn Đình Hưng', username: 'laixe_hung', email: 'laixe_hung@bateco.vn', phone: '0911111703', departmentId: deptQTNS.id, positionId: posNV.id, roleId: roleEmployee.id },

    // Hành chính
    { employeeCode: 'HC001', fullName: 'CV Hành chính', username: 'cv_hanhchinh', email: 'cv_hanhchinh@bateco.vn', phone: '0911111801', departmentId: deptHCVF.id, positionId: posCV.id, roleId: roleEmployee.id },
    { employeeCode: 'HC002', fullName: 'Nhân viên Hành chính', username: 'nv_hanhchinh', email: 'nv_hanhchinh@bateco.vn', phone: '0911111802', departmentId: deptHCVF.id, positionId: posNV.id, roleId: roleEmployee.id },

    // IT
    { employeeCode: 'IT001', fullName: 'Kỹ sư CNTT', username: 'ks_cntt', email: 'ks_cntt@bateco.vn', phone: '0911111901', departmentId: deptCNTT.id, positionId: posCV.id, roleId: roleEmployee.id },
    { employeeCode: 'IT002', fullName: 'CV Kỹ thuật 01', username: 'cv_kythuat_01', email: 'cv_kythuat_01@bateco.vn', phone: '0911111902', departmentId: deptCNTT.id, positionId: posCV.id, roleId: roleEmployee.id },
    { employeeCode: 'IT003', fullName: 'CV Kỹ thuật 02', username: 'cv_kythuat_02', email: 'cv_kythuat_02@bateco.vn', phone: '0911111903', departmentId: deptCNTT.id, positionId: posCV.id, roleId: roleEmployee.id },
    { employeeCode: 'IT004', fullName: 'IT Helpdesk', username: 'it_helpdesk', email: 'it_helpdesk@bateco.vn', phone: '0911111904', departmentId: deptCNTT.id, positionId: posNV.id, roleId: roleEmployee.id },

    // Pháp chế
    { employeeCode: 'PC001', fullName: 'CV Pháp chế 01', username: 'cv_phapche_01', email: 'cv_phapche_01@bateco.vn', phone: '0911112001', departmentId: deptPC.id, positionId: posCV.id, roleId: roleEmployee.id },
    { employeeCode: 'PC002', fullName: 'CV Pháp chế 02', username: 'cv_phapche_02', email: 'cv_phapche_02@bateco.vn', phone: '0911112002', departmentId: deptPC.id, positionId: posCV.id, roleId: roleEmployee.id },

    { employeeCode: 'TGD001', fullName: 'Phạm Anh Tuấn', username: 'tuanpa', email: 'tuanpa@bateco.vn', departmentId: deptTGD.id, positionId: posTGD.id, roleId: roleDirector.id },
    { employeeCode: 'PTGD001', fullName: 'Giang Văn Nghĩa', username: 'nghiagt', email: 'nghiagt@bateco.vn', departmentId: deptPTGD_1.id, positionId: posPTGD.id, roleId: roleDirector.id },
    { employeeCode: 'PTGD002', fullName: 'Vũ Minh Toàn', username: 'toanvm', email: 'toanvm@bateco.vn', departmentId: deptPTGD_2.id, positionId: posPTGD.id, roleId: roleDirector.id },
    { employeeCode: 'TK001', fullName: 'Nguyễn Văn Nhật', username: 'nhatnv', email: 'nhatnv@bateco.vn', departmentId: deptNS_DV.id, positionId: posTK.id, roleId: roleDirector.id },
    { employeeCode: 'QL001', fullName: 'Nguyễn Quang Huy', username: 'huynq', email: 'huynq@bateco.vn', departmentId: deptNV_DT.id, positionId: posQLNV.id, roleId: roleManager.id },
    { employeeCode: 'QL002', fullName: 'Nguyễn T. Huyền Trang', username: 'trangnth', email: 'trangnth@bateco.vn', departmentId: deptNV_MH.id, positionId: posQLNV.id, roleId: roleManager.id },
    { employeeCode: 'QL003', fullName: 'Nguyễn Thành Nam', username: 'namnt', email: 'namnt@bateco.vn', departmentId: deptNV_KT.id, positionId: posQLNV.id, roleId: roleManager.id },
    { employeeCode: 'QL004', fullName: 'Hoàng Thị Thu', username: 'thuht', email: 'thuht@bateco.vn', departmentId: deptNV_TC.id, positionId: posQLNV.id, roleId: roleManager.id },
    { employeeCode: 'QL005', fullName: 'Hoàng Thị Thủy', username: 'thuyht', email: 'thuyht@bateco.vn', departmentId: deptQTNS.id, positionId: posQLNV.id, roleId: roleManager.id },
    { employeeCode: 'QL006', fullName: 'Lưu Văn Thân', username: 'thanlv', email: 'thanlv@bateco.vn', departmentId: deptHCVF.id, positionId: posQLNV.id, roleId: roleManager.id },
    { employeeCode: 'QL007', fullName: 'Đinh Huy Tuân', username: 'tuandh', email: 'tuandh@bateco.vn', departmentId: deptCNTT.id, positionId: posQLNV.id, roleId: roleManager.id },
    { employeeCode: 'NS003', fullName: 'Nguyễn Thị Lan', username: 'lannt', email: 'lannt@bateco.vn', departmentId: deptMAR.id, positionId: posTP.id, roleId: roleManager.id, signatureImage: 'sig_lannt.png' },
  ];

  for (const u of usersData) {
    await prisma.user.upsert({
      where: { username: u.username },
      update: {
        departmentId: u.departmentId,
        positionId: u.positionId,
        roleId: u.roleId,
        fullName: u.fullName,
        employeeCode: u.employeeCode,
        signatureImage: null,
        certActivated: false,
      },
      create: { branchId: branch.id, passwordHash: defaultPassword, status: 'active', mustChangePassword: false, ...u },
    });
  }
  console.log('✅ Users created: aligned with new org-tree');

  // 6.1. DepartmentGroupMembers seeded (tab "Các nhóm")
  const groupMembersByCode: Record<string, string[]> = {
    GRP_DT_CV: ['cv_dauthau_01', 'cv_dauthau_02'],
    GRP_MH_TN: ['tn_muahang_01', 'tn_muahang_02'],
    GRP_MH_CV_1: ['cv_muahang_01'],
    GRP_MH_CV_2: ['cv_muahang_02'],
    GRP_LOGISTICS: ['nv_logistics'],
    GRP_KT_TN: ['tn_ketoan'],
    GRP_KT_CV: ['cv_ketoan_01', 'cv_ketoan_02'],
    GRP_TC_CV: ['cv_taichinh'],
    GRP_QTNS_TN: ['tn_dieuphoi'],
    GRP_QTNS_CV: ['cv_nhansu'],
    GRP_DRIVER: ['laixe_dau', 'laixe_the', 'laixe_hung'],
    GRP_HC_CV: ['cv_hanhchinh'],
    GRP_HC_NV: ['nv_hanhchinh', 'nhanvien'],
    GRP_IT_KS: ['ks_cntt'],
    GRP_IT_CV: ['cv_kythuat_01', 'cv_kythuat_02'],
    GRP_HELPDESK: ['it_helpdesk'],
    GRP_PC_CV: ['cv_phapche_01', 'cv_phapche_02'],
  };

  const groupCodes = Object.keys(groupMembersByCode);
  const groupRows = await prisma.departmentGroup.findMany({
    where: { branchId: branch.id, code: { in: groupCodes }, status: 'active' },
    select: { id: true, code: true },
  });

  const allMemberUsernames = Array.from(new Set(groupCodes.flatMap((c) => groupMembersByCode[c] ?? [])));
  const memberUsers = await prisma.user.findMany({
    where: { branchId: branch.id, username: { in: allMemberUsernames }, status: 'active', deletedAt: null },
    select: { id: true, username: true },
  });
  const usernameToId = new Map(memberUsers.map((x) => [x.username, x.id]));

  await prisma.$transaction(async (tx) => {
    for (const g of groupRows) {
      const usernames = groupMembersByCode[g.code] ?? [];
      const memberIds = usernames.map((un) => usernameToId.get(un)).filter((id): id is number => typeof id === 'number');

      await tx.departmentGroupMember.deleteMany({ where: { groupId: g.id } });
      if (memberIds.length) {
        await tx.departmentGroupMember.createMany({
          data: memberIds.map((userId) => ({ groupId: g.id, userId })),
          skipDuplicates: true,
        });
      }
    }
  });
  console.log('✅ DepartmentGroupMembers seeded');

  const adminUser = await prisma.user.findFirst({ where: { username: 'admin' } });
  const nhanvienUser = await prisma.user.findFirst({ where: { username: 'nhanvien' } });
  const vanthuUser = await prisma.user.findFirst({ where: { username: 'vanthu' } });
  const externalUser = await prisma.user.findFirst({ where: { username: 'external' } });
  const tuanUser = await prisma.user.findFirst({ where: { username: 'tuanpa' } });
  const nghiaUser = await prisma.user.findFirst({ where: { username: 'nghiagt' } });
  const toanUser = await prisma.user.findFirst({ where: { username: 'toanvm' } });
  const nhatUser = await prisma.user.findFirst({ where: { username: 'nhatnv' } });
  const huyUser = await prisma.user.findFirst({ where: { username: 'huynq' } });
  const trangUser = await prisma.user.findFirst({ where: { username: 'trangnth' } });
  const namUser = await prisma.user.findFirst({ where: { username: 'namnt' } });
  const thuUser = await prisma.user.findFirst({ where: { username: 'thuht' } });
  const thuyUser = await prisma.user.findFirst({ where: { username: 'thuyht' } });
  const thanUser = await prisma.user.findFirst({ where: { username: 'thanlv' } });
  const tuandhUser = await prisma.user.findFirst({ where: { username: 'tuandh' } });
  const lanUser = await prisma.user.findFirst({ where: { username: 'lannt' } });

  // Set department managers
  if (tuanUser) await prisma.department.update({ where: { id: deptTGD.id }, data: { managerId: tuanUser.id } });
  if (nghiaUser) await prisma.department.update({ where: { id: deptPTGD_1.id }, data: { managerId: nghiaUser.id } });
  if (toanUser) await prisma.department.update({ where: { id: deptPTGD_2.id }, data: { managerId: toanUser.id } });
  if (nghiaUser) await prisma.department.update({ where: { id: deptCU_DT.id }, data: { managerId: nghiaUser.id } });
  if (tuanUser) await prisma.department.update({ where: { id: deptKT_TC.id }, data: { managerId: tuanUser.id } });
  if (nhatUser) await prisma.department.update({ where: { id: deptNS_DV.id }, data: { managerId: nhatUser.id } });
  if (huyUser) await prisma.department.update({ where: { id: deptNV_DT.id }, data: { managerId: huyUser.id } });
  if (trangUser) await prisma.department.update({ where: { id: deptNV_MH.id }, data: { managerId: trangUser.id } });
  if (namUser) await prisma.department.update({ where: { id: deptNV_KT.id }, data: { managerId: namUser.id } });
  if (thuUser) await prisma.department.update({ where: { id: deptNV_TC.id }, data: { managerId: thuUser.id } });
  if (nhatUser) await prisma.department.update({ where: { id: deptPC.id }, data: { managerId: nhatUser.id } });
  if (thuyUser) await prisma.department.update({ where: { id: deptQTNS.id }, data: { managerId: thuyUser.id } });
  if (thanUser) await prisma.department.update({ where: { id: deptHCVF.id }, data: { managerId: thanUser.id } });
  if (tuandhUser) await prisma.department.update({ where: { id: deptCNTT.id }, data: { managerId: tuandhUser.id } });
  if (lanUser) await prisma.department.update({ where: { id: deptMAR.id }, data: { managerId: lanUser.id } });

  console.log('✅ Department managers updated');

  // 7. Document Types
  const dtCV = await findOrCreate(() => prisma.documentType.findFirst({ where: { branchId: branch.id, code: 'CV' } }), () => prisma.documentType.create({ data: { branchId: branch.id, name: 'Công văn', code: 'CV', status: 'active' } }));
  const dtQD = await findOrCreate(() => prisma.documentType.findFirst({ where: { branchId: branch.id, code: 'QD' } }), () => prisma.documentType.create({ data: { branchId: branch.id, name: 'Quyết định', code: 'QD', status: 'active' } }));
  const dtTT = await findOrCreate(() => prisma.documentType.findFirst({ where: { branchId: branch.id, code: 'TT' } }), () => prisma.documentType.create({ data: { branchId: branch.id, name: 'Tờ trình', code: 'TT', status: 'active' } }));
  const dtDON = await findOrCreate(() => prisma.documentType.findFirst({ where: { branchId: branch.id, code: 'DON' } }), () => prisma.documentType.create({ data: { branchId: branch.id, name: 'Đơn từ bên ngoài', code: 'DON', status: 'active' } }));
  console.log('✅ DocumentTypes created');

  // 8. Workflows
  // 8. Workflows
  const wfCV = await findOrCreate(() => prisma.workflow.findFirst({ where: { branchId: branch.id, code: 'WF_CV' } }), () => prisma.workflow.create({ data: { branchId: branch.id, name: 'Luồng phê duyệt Công văn', code: 'WF_CV', documentTypeId: dtCV.id, status: 'active', version: 1, createdBy: adminUser!.id } }));
  const wfQD = await findOrCreate(() => prisma.workflow.findFirst({ where: { branchId: branch.id, code: 'WF_QD' } }), () => prisma.workflow.create({ data: { branchId: branch.id, name: 'Luồng phê duyệt Quyết định', code: 'WF_QD', documentTypeId: dtQD.id, status: 'active', version: 1, createdBy: adminUser!.id } }));
  const wfTT = await findOrCreate(() => prisma.workflow.findFirst({ where: { branchId: branch.id, code: 'WF_TT' } }), () => prisma.workflow.create({ data: { branchId: branch.id, name: 'Luồng phê duyệt Tờ trình', code: 'WF_TT', documentTypeId: dtTT.id, status: 'active', version: 1, createdBy: adminUser!.id } }));
  const wfDON = await findOrCreate(() => prisma.workflow.findFirst({ where: { branchId: branch.id, code: 'WF_DON' } }), () => prisma.workflow.create({ data: { branchId: branch.id, name: 'Luồng xử lý đơn từ ngoài', code: 'WF_DON', documentTypeId: dtDON.id, status: 'active', version: 1, createdBy: adminUser!.id } }));
  console.log('✅ Workflows created');

  // --- Specialized Test Workflows (Phase 16/17) ---
  const wfKD = await (prisma as any).workflow.upsert({
    where: { branchId_code: { branchId: branch.id, code: 'TEST_KD_01' } },
    update: { DomainId: domains['DOMAIN_KD'].id },
    create: { branchId: branch.id, name: 'Quy trình Kinh doanh (Test)', code: 'TEST_KD_01', description: 'Luồng mẫu Kinh doanh', documentTypeId: dtCV.id, status: 'active', version: 1, createdBy: adminUser!.id, DomainId: domains['DOMAIN_KD'].id },
  });
  const wfNS = await (prisma as any).workflow.upsert({
    where: { branchId_code: { branchId: branch.id, code: 'TEST_NS_01' } },
    update: { DomainId: domains['DOMAIN_NS'].id },
    create: { branchId: branch.id, name: 'Quy trình Nhân sự (Test)', code: 'TEST_NS_01', description: 'Luồng mẫu Nhân sự', documentTypeId: dtCV.id, status: 'active', version: 1, createdBy: adminUser!.id, DomainId: domains['DOMAIN_NS'].id },
  });
  const wfMAR = await (prisma as any).workflow.upsert({
    where: { branchId_code: { branchId: branch.id, code: 'TEST_MAR_01' } },
    update: { DomainId: domains['DOMAIN_MARCOM'].id },
    create: { branchId: branch.id, name: 'Quy trình Marketing (Test)', code: 'TEST_MAR_01', description: 'Luồng mẫu Marketing', documentTypeId: dtCV.id, status: 'active', version: 1, createdBy: adminUser!.id, DomainId: domains['DOMAIN_MARCOM'].id },
  });
  const wfIT = await (prisma as any).workflow.upsert({
    where: { branchId_code: { branchId: branch.id, code: 'TEST_IT_01' } },
    update: { DomainId: domains['DOMAIN_IT'].id },
    create: { branchId: branch.id, name: 'Quy trình CNTT (Test)', code: 'TEST_IT_01', description: 'Luồng mẫu CNTT', documentTypeId: dtCV.id, status: 'active', version: 1, createdBy: adminUser!.id, DomainId: domains['DOMAIN_IT'].id },
  });
  const wfGen = await (prisma as any).workflow.upsert({
    where: { branchId_code: { branchId: branch.id, code: 'TEST_GEN_01' } },
    update: { DomainId: null },
    create: { branchId: branch.id, name: 'Quy trình Chung (Test)', code: 'TEST_GEN_01', description: 'Luồng mẫu hệ thống', documentTypeId: dtCV.id, status: 'active', version: 1, createdBy: adminUser!.id, DomainId: null },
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
      where: { branchId_code: { branchId: branch.id, code: `WF_NV_${domainSuffix}` } },
      update: { DomainId: domain.id },
      create: {
        branchId: branch.id,
        name: `Trình ký nhân viên - ${d.name}`,
        code: `WF_NV_${domainSuffix}`,
        description: `Luồng trình ký cho nhân viên lĩnh vực ${d.name}`,
        documentTypeId: dtCV.id,
        status: 'active',
        version: 1,
        createdBy: adminUser!.id,
        DomainId: domain.id,
      },
    });

    await Promise.all([
      upsertStep(wfNV.id, 1, { stepName: 'Nộp văn bản', actionType: 'submit', assigneeType: 'role', assigneeId: roleEmployee.id, deadlineHours: 24, allowDelegate: false }),
      upsertStep(wfNV.id, 2, { stepName: 'Trưởng phòng phê duyệt', actionType: 'approve', assigneeType: 'department_head', assigneeId: targetDeptId, deadlineHours: 48, allowDelegate: true, sendBackToStep: 1 }),
      upsertStep(wfNV.id, 3, { stepName: 'Lãnh đạo ký duyệt', actionType: 'sign', assigneeType: 'role', assigneeId: roleDirector.id, deadlineHours: 48, allowDelegate: true, sendBackToStep: 1 }),
      upsertStep(wfNV.id, 4, { stepName: 'Lãnh đạo ban hành', actionType: 'publish', assigneeType: 'role', assigneeId: roleDirector.id, deadlineHours: 24, allowDelegate: false, sendBackToStep: 1 }),

    ]);

    // Workflow 2: TP trình ký (Manager Submits)
    const wfTP = await (prisma as any).workflow.upsert({
      where: { branchId_code: { branchId: branch.id, code: `WF_TP_${domainSuffix}` } },
      update: { DomainId: domain.id },
      create: {
        branchId: branch.id,
        name: `Trình ký trưởng phòng - ${d.name}`,
        code: `WF_TP_${domainSuffix}`,
        description: `Luồng trình ký cho trưởng phòng lĩnh vực ${d.name}`,
        documentTypeId: dtCV.id,
        status: 'active',
        version: 1,
        createdBy: adminUser!.id,
        DomainId: domain.id,
      },
    });

    await Promise.all([
      upsertStep(wfTP.id, 1, { stepName: 'Trình văn bản', actionType: 'submit', assigneeType: 'role', assigneeId: roleManager.id, deadlineHours: 24, allowDelegate: false }),
      upsertStep(wfTP.id, 2, { stepName: 'Trưởng khối ký duyệt', actionType: 'approve', assigneeType: 'block_head', deadlineHours: 48, allowDelegate: true, sendBackToStep: 1 }),
      upsertStep(wfTP.id, 3, { stepName: 'PTGD ký số', actionType: 'sign', assigneeType: 'ptgd', deadlineHours: 48, allowDelegate: true, sendBackToStep: 1 }),
      upsertStep(wfTP.id, 4, { stepName: 'PTGD ban hành', actionType: 'publish', assigneeType: 'ptgd', deadlineHours: 24, allowDelegate: false, sendBackToStep: 1 }),

    ]);
  }
  console.log('✅ Domain-based Workflows created');

  // --- 9 Domain-based Block Head Workflows (Mapped to 3 Blocks) ---
  console.log('🌱 Synchronizing Block-specific Workflows...');
  const BLOCK_TO_DOMAINS = [
    { 
      block: deptCU_DT, 
      blockWfCode: 'WF_TK_CU_DT',
      domains: [
        { code: 'WF_TK_KD', name: 'Kinh doanh' },
        { code: 'WF_TK_CU_DT', name: 'Cung ứng' }
      ]
    },
    { 
      block: deptKT_TC, 
      blockWfCode: 'WF_TK_KT_TC',
      domains: [
        { code: 'WF_TK_KT_TC', name: 'Tài chính' }, // Unified name for KT-TC
        { code: 'WF_TK_KT', name: 'Kế toán' },
        { code: 'WF_TK_TC', name: 'Tài chính' }
      ]
    },
    { 
      block: deptNS_DV, 
      blockWfCode: 'WF_TK_NS_DV',
      domains: [
        { code: 'WF_TK_NS_DV', name: 'Nhân sự' }, // Unified
        { code: 'WF_TK_NS', name: 'Nhân sự' },
        { code: 'WF_TK_HC', name: 'Hành chính' },
        { code: 'WF_TK_IT', name: 'Công nghệ thông tin' },
        { code: 'WF_TK_PC', name: 'Pháp chế và Quản trị rủi ro' },
        { code: 'WF_TK_MAR', name: 'Marketing & Thương hiệu' }
      ]
    },
  ];

  // --- Cleanup legacy domain-specific block head workflows ---
  const legacyTkCodes = [
    'WF_TK_KD', 'WF_TK_CU_DT', 'WF_TK_KT_TC', 'WF_TK_KT', 'WF_TK_TC', 
    'WF_TK_NS_DV', 'WF_TK_NS', 'WF_TK_HC', 'WF_TK_IT', 'WF_TK_PC', 'WF_TK_MAR'
  ];
  // Filter out the 3 primary codes we want to keep
  const activeTkCodes = ['WF_TK_CU_DT', 'WF_TK_KT_TC', 'WF_TK_NS_DV'];
  const obsoleteCodes = legacyTkCodes.filter(c => !activeTkCodes.includes(c));

  await prisma.workflow.updateMany({
    where: { 
      branchId: branch.id, 
      code: { in: obsoleteCodes },
      status: 'active'
    },
    data: { status: 'inactive' }
  });

  for (const group of BLOCK_TO_DOMAINS) {
      const targetName = `Trình ký trưởng khối - ${group.block.name}`;
      const targetCode = group.blockWfCode;

      // 1. Tìm tất cả các ứng viên (theo mã hoặc tên)
      const candidates = await prisma.workflow.findMany({
        where: {
          branchId: branch.id,
          OR: [
            { code: targetCode },
            { name: targetName }
          ]
        },
        orderBy: { id: 'asc' }
      });

      let targetId = candidates.length > 0 ? candidates[0].id : -1;

      // Nếu có nhiều hơn 1 bản ghi, thử xóa các bản ghi "thừa"
      if (candidates.length > 1) {
        for (let i = 1; i < candidates.length; i++) {
          try {
            await (prisma as any).workflow.delete({ where: { id: candidates[i].id } });
          } catch (e) {
             await (prisma as any).workflow.update({ 
               where: { id: candidates[i].id }, 
               data: { status: 'inactive', code: `DUP_${candidates[i].id}_${targetCode}` } 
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
          DomainId: null 
        },
        create: {
          branchId: branch.id,
          name: targetName,
          code: targetCode,
          description: `Luồng trình ký dành riêng cho Trưởng khối ${group.block.name}`,
          documentTypeId: dtCV.id,
          status: 'active',
          version: 1,
          createdBy: adminUser!.id,
          DomainId: null,
        },
      });

      await Promise.all([
        upsertStep(wf.id, 1, { stepName: 'Trình văn bản', actionType: 'submit', assigneeType: 'block_head', assigneeId: group.block.id, deadlineHours: 24, allowDelegate: false }),
        upsertStep(wf.id, 2, { stepName: 'PTGD ký duyệt', actionType: 'approve', assigneeType: 'ptgd', deadlineHours: 48, allowDelegate: true, sendBackToStep: 1 }),
        upsertStep(wf.id, 3, { stepName: 'TGD ký số', actionType: 'sign', assigneeType: 'tgd', deadlineHours: 48, allowDelegate: true, sendBackToStep: 1 }),
        upsertStep(wf.id, 4, { stepName: 'TGD ban hành', actionType: 'publish', assigneeType: 'tgd', deadlineHours: 24, allowDelegate: false, sendBackToStep: 1 }),
      ]);
  }
  console.log('✅ 3 block-level workflows synchronized (Step 1 = TK)');

  // 9. Workflow Steps
  async function upsertStep(workflowId: number, stepOrder: number, data: object) {
    const existing = await prisma.workflowStep.findFirst({ where: { workflowId, stepOrder } });
    if (existing) {
      return prisma.workflowStep.update({
        where: { id: existing.id },
        data: data as any,
      });
    }
    return prisma.workflowStep.create({ data: { workflowId, stepOrder, ...data } as any });
  }

  const [stepCV1, stepCV2, stepCV3, stepCV4] = await Promise.all([
    upsertStep(wfCV.id, 1, { stepName: 'Nộp văn bản', actionType: 'submit', assigneeType: 'role', assigneeId: roleEmployee.id, deadlineHours: 24, allowDelegate: false }),
    upsertStep(wfCV.id, 2, { stepName: 'Trưởng phòng phê duyệt', actionType: 'approve', assigneeType: 'role', assigneeId: roleManager.id, deadlineHours: 48, allowDelegate: true }),
    upsertStep(wfCV.id, 3, { stepName: 'Lãnh đạo ký duyệt', actionType: 'sign', assigneeType: 'role', assigneeId: roleDirector.id, deadlineHours: 48, allowDelegate: true }),
    upsertStep(wfCV.id, 4, { stepName: 'Ban hành văn bản', actionType: 'publish', assigneeType: 'role', assigneeId: roleSecretary.id, deadlineHours: 24, allowDelegate: false }),

  ]);

  // WF_QD: Nộp → Lãnh đạo ký → Ban hành (Lãnh đạo ban hành)
  const [stepQD1, stepQD2, stepQD3] = await Promise.all([
    upsertStep(wfQD.id, 1, { stepName: 'Nộp quyết định', actionType: 'submit', assigneeType: 'role', assigneeId: roleEmployee.id, deadlineHours: 24, allowDelegate: false }),
    upsertStep(wfQD.id, 2, { stepName: 'Lãnh đạo ký', actionType: 'sign', assigneeType: 'role', assigneeId: roleDirector.id, deadlineHours: 48, allowDelegate: true }),
    upsertStep(wfQD.id, 3, { stepName: 'Ban hành văn bản', actionType: 'publish', assigneeType: 'role', assigneeId: roleDirector.id, deadlineHours: 24, allowDelegate: false }),

  ]);

  // WF_TT: Nộp → Trưởng phòng xem xét → Lãnh đạo phê duyệt → Ban hành (Trưởng phòng ban hành)
  const [stepTT1, stepTT2, stepTT3, stepTT4] = await Promise.all([
    upsertStep(wfTT.id, 1, { stepName: 'Nộp tờ trình', actionType: 'submit', assigneeType: 'role', assigneeId: roleEmployee.id, deadlineHours: 24, allowDelegate: false }),
    upsertStep(wfTT.id, 2, { stepName: 'Văn thư xem xét', actionType: 'review', assigneeType: 'role', assigneeId: roleSecretary.id, deadlineHours: 48, allowDelegate: false }),
    upsertStep(wfTT.id, 3, { stepName: 'Lãnh đạo phê duyệt', actionType: 'approve', assigneeType: 'role', assigneeId: roleDirector.id, deadlineHours: 48, allowDelegate: true }),
    upsertStep(wfTT.id, 4, { stepName: 'Ban hành văn bản', actionType: 'publish', assigneeType: 'role', assigneeId: roleManager.id, deadlineHours: 24, allowDelegate: false }),
  ]);

  const [stepDON1, stepDON2, stepDON3, stepDON4] = await Promise.all([
    upsertStep(wfDON.id, 1, { stepName: 'Người dùng nộp đơn', actionType: 'submit', assigneeType: 'user', assigneeId: externalUser!.id, deadlineHours: 24, allowDelegate: false }),
    upsertStep(wfDON.id, 2, { stepName: 'Văn thư tiếp nhận', actionType: 'review', assigneeType: 'role', assigneeId: roleSecretary.id, deadlineHours: 48, allowDelegate: false }),
    upsertStep(wfDON.id, 3, { stepName: 'Trưởng phòng phê duyệt', actionType: 'approve', assigneeType: 'role', assigneeId: roleManager.id, deadlineHours: 48, allowDelegate: true }),
    upsertStep(wfDON.id, 4, { stepName: 'Lãnh đạo ký', actionType: 'sign', assigneeType: 'role', assigneeId: roleDirector.id, deadlineHours: 48, allowDelegate: true }),

  ]);

  // Steps for Specialized Workflows
  for (const wfId of [wfKD.id, wfNS.id, wfMAR.id, wfIT.id, wfGen.id]) {
    await upsertStep(wfId, 1, { stepName: 'Nộp văn bản (Test)', actionType: 'submit', assigneeType: 'role', assigneeId: roleEmployee.id, deadlineHours: 24, allowDelegate: false });
  }

  console.log('✅ WorkflowSteps created');
  console.log('✅ WorkflowSteps created');

  // Utility to link workflow safely
  const linkWorkflowIfEmpty = async (docTypeId: number, workflowId: number) => {
    const dt = await prisma.documentType.findUnique({ where: { id: docTypeId } });
    if (!dt?.defaultWorkflowId) {
      await prisma.documentType.update({ where: { id: docTypeId }, data: { defaultWorkflowId: workflowId } });
    }
  };

  await linkWorkflowIfEmpty(dtCV.id, wfCV.id);
  await linkWorkflowIfEmpty(dtQD.id, wfQD.id);
  await linkWorkflowIfEmpty(dtTT.id, wfTT.id);
  await linkWorkflowIfEmpty(dtDON.id, wfDON.id);
  console.log('✅ DocumentType ↔ Workflow links updated');

  // --- SEED SAMPLE DATA ONLY IF DB IS EMPTY ---
  const docCount = await prisma.document.count();

  if (docCount === 0) {
    console.log('🌱 Database empty. Seeding sample E-Office data...');

    // 10. Sample Documents
    const doc1 = await prisma.document.create({
      data: {
        branchId: branch.id, documentNumber: 'DOC-2026-0001', title: 'Công văn nghỉ lễ 30/4',
        documentTypeId: dtCV.id, workflowId: wfCV.id, createdBy: nhanvienUser!.id,
        urgency: 'thuong', confidentiality: 'cong_khai', status: 'reviewing', currentStep: 2,
        content: 'Thông báo nghỉ lễ...', submittedAt: new Date(),
        DocAttachments: {
          create: {
            branchId: branch.id, fileName: 'ThongBaoNghiLe.pdf', filePath: 'documents/17a092485500a9c4.pdf',
            fileSize: 6173417, fileType: 'pdf', mimeType: 'application/pdf', fileHash: 'hash01', uploadedBy: nhanvienUser!.id
          }
        }
      }
    });

    const doc2 = await prisma.document.create({
      data: {
        branchId: branch.id, documentNumber: 'DOC-2026-0002', title: 'Quyết định khen thưởng Q1',
        documentTypeId: dtQD.id, workflowId: wfQD.id, createdBy: thanUser!.id,
        urgency: 'thuong', confidentiality: 'cong_khai', status: 'signing', currentStep: 2,
        content: 'Khen thưởng nhân viên...', submittedAt: new Date(),
        DocAttachments: {
          create: {
            branchId: branch.id, fileName: 'KhenThuongQ1.pdf', filePath: 'documents/274b006ff699096d.pdf',
            fileSize: 3582411, fileType: 'pdf', mimeType: 'application/pdf', fileHash: 'hash02', uploadedBy: thanUser!.id
          }
        }
      }
    });

    const doc3 = await prisma.document.create({
      data: {
        branchId: branch.id, documentNumber: 'DOC-2026-0003', title: 'Tờ trình mua máy in',
        documentTypeId: dtTT.id, workflowId: wfTT.id, createdBy: nhanvienUser!.id,
        urgency: 'khan', confidentiality: 'cong_khai', status: 'reviewing', currentStep: 3,
        content: 'Đề xuất mua 02 máy in...', submittedAt: new Date(),
        DocAttachments: {
          create: {
            branchId: branch.id, fileName: 'ToTrinhMayIn.pdf', filePath: 'documents/33c956725029249d.pdf',
            fileSize: 6173417, fileType: 'pdf', mimeType: 'application/pdf', fileHash: 'hash03', uploadedBy: nhanvienUser!.id
          }
        }
      }
    });

    const doc4 = await prisma.document.create({
      data: {
        branchId: branch.id, documentNumber: 'DOC-2026-0004', title: 'Nội quy PCCC 2026',
        documentTypeId: dtCV.id, workflowId: wfCV.id, createdBy: vanthuUser!.id,
        urgency: 'thuong', confidentiality: 'cong_khai', status: 'published', currentStep: 4,
        content: 'Nội quy phòng cháy...', submittedAt: new Date(), completedAt: new Date(),
        DocAttachments: {
          create: {
            branchId: branch.id, fileName: 'NoiQuyPCCC.pdf', filePath: 'documents/517ce6526d547f6c.pdf',
            fileSize: 3582411, fileType: 'pdf', mimeType: 'application/pdf', fileHash: 'hash04', uploadedBy: vanthuUser!.id
          }
        }
      }
    });
    console.log('✅ Sample Documents created with attachments');

    // 11. DocApprovals
    async function resolveAssigneeForSeed(assigneeType: string, assigneeId: number): Promise<number | null> {
      if (assigneeType === 'user') return assigneeId;
      if (assigneeType === 'role') {
        const u = await prisma.user.findFirst({ where: { roleId: assigneeId, branchId: branch.id, status: 'active' }, select: { id: true } });
        return u?.id ?? null;
      }
      return null;
    }

    const appCV2 = await resolveAssigneeForSeed(stepCV2.assigneeType, stepCV2.assigneeId!);
    const appQD2 = await resolveAssigneeForSeed(stepQD2.assigneeType, stepQD2.assigneeId!);
    const appTT2 = await resolveAssigneeForSeed(stepTT2.assigneeType, stepTT2.assigneeId!);
    const appTT3 = await resolveAssigneeForSeed(stepTT3.assigneeType, stepTT3.assigneeId!);

    if (appCV2) await prisma.docApproval.create({ data: { branchId: branch.id, documentId: doc1.id, stepId: stepCV2.id, approverId: appCV2, action: 'pending', status: 'waiting', deadline: new Date(Date.now() + 48 * 3600 * 1000) } });
    if (appQD2) await prisma.docApproval.create({ data: { branchId: branch.id, documentId: doc2.id, stepId: stepQD2.id, approverId: appQD2, action: 'pending', status: 'waiting', deadline: new Date(Date.now() + 48 * 3600 * 1000) } });
    if (appTT2) await prisma.docApproval.create({ data: { branchId: branch.id, documentId: doc3.id, stepId: stepTT2.id, approverId: appTT2, action: 'approved', status: 'done', actedAt: new Date(), comment: 'Ok' } });
    if (appTT3) await prisma.docApproval.create({ data: { branchId: branch.id, documentId: doc3.id, stepId: stepTT3.id, approverId: appTT3, action: 'pending', status: 'waiting', deadline: new Date(Date.now() + 48 * 3600 * 1000) } });
    console.log('✅ DocApprovals seeded');

    // 12. Publish for doc4
    await prisma.docPublish.create({ data: { branchId: branch.id, documentId: doc4.id, publishedBy: vanthuUser!.id, publishDate: new Date(), publishNumber: 'PB-2026-001' } });
    console.log('✅ DocPublish seeded for doc4');

    // 14. Notifications
    const notifs = [
      { userId: toanUser!.id, title: 'Văn bản chờ duyệt', message: 'Tờ trình mua máy in đang chờ duyệt', type: 'approval' },
      { userId: nhanvienUser!.id, title: 'Văn bản ban hành', message: 'Nội quy PCCC 2026 đã ban hành', type: 'publish' }
    ];
    for (const n of notifs) {
      await prisma.notification.create({ data: { branchId: branch.id, ...n } as any });
    }
    console.log('✅ Notifications seeded');

    // 15. System Settings
    const settings = [
      { key: 'name', value: 'Tổng công ty Bateco' },
      { key: 'shortName', value: 'Bateco' }
    ];
    for (const s of settings) {
      await prisma.systemSetting.create({ data: { branchId: branch.id, group: 'company', key: s.key, value: s.value } });
    }
    console.log('✅ System settings seeded');

    console.log('\n🎉 Seed complete!');
    console.log('\n📋 Credentials:');
    console.log('   admin (QTVHT) / manager (Trưởng phòng HCVF) / tuanpa (TGD) / vanthu / nhanvien  / Password: Admin@123');
    console.log('   Các tài khoản khác: nghiagt (PTGD), toanvm (PTGD), nhatnv (TK), huynq (Trưởng nhóm)...');
  } else {
    console.log('ℹ️ Business data exists. Skipping sample seeding.');
  }

  console.log('\n🎉 Seeding finish');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

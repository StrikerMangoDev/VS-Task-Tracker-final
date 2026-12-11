const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');

const prisma = new PrismaClient();

async function main() {
  const seedPassword = process.env.SEED_PASSWORD;
  const databaseUrl = process.env.DATABASE_URL;
  const databaseHost = databaseUrl ? new URL(databaseUrl).hostname : '';
  if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1', '[::1]'].includes(databaseHost)) {
    throw new Error('Demo seed requires a local PostgreSQL database');
  }
  if (!seedPassword?.trim()) {
    throw new Error('SEED_PASSWORD is required for demo users');
  }
  console.log('Seeding database...');
  
  // Clear existing data
  await prisma.auditLog.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.reportCorrection.deleteMany();
  await prisma.reportVersion.deleteMany();
  await prisma.reportDocument.deleteMany();
  await prisma.reportEntry.deleteMany();
  await prisma.dailyReport.deleteMany();
  await prisma.moduleField.deleteMany();
  await prisma.module.deleteMany();
  await prisma.user.deleteMany();
  await prisma.department.deleteMany();
  await prisma.permission.deleteMany();
  await prisma.role.deleteMany();

  // Roles
  const roles = [
    { name: 'ADMIN' },
    { name: 'CEO' },
    { name: 'DATA_ANALYST' },
    { name: 'SUPER_MANAGER' },
    { name: 'DEPARTMENT_MANAGER' },
    { name: 'TL' },
    { name: 'TEAM_MEMBER' }
  ];
  
  const createdRoles = {};
  for (const role of roles) {
    createdRoles[role.name] = await prisma.role.create({ data: role });
  }
  
  // Departments
  const deptNames = [
    'Social Media',
    'Sales',
    'E-commerce',
    'SEO',
    'Automation',
    'Marketing',
    'HR'
  ];
  
  const createdDepts = {};
  for (const name of deptNames) {
    createdDepts[name] = await prisma.department.create({ data: { name } });
  }

  // Create Sub-departments for Sales
  if (createdDepts['Sales']) {
    await prisma.department.create({ data: { name: 'Sales', parentId: createdDepts['Sales'].id } });
    await prisma.department.create({ data: { name: 'Recovery', parentId: createdDepts['Sales'].id } });
  }
  
  // Modules for Social Media
  const smModules = ['Ad Creative', 'Social Channels', 'Brand', 'Podcast'];
  const smModuleRecords = [];
  for (const modName of smModules) {
    const mod = await prisma.module.create({
      data: {
        name: modName,
        departmentId: createdDepts['Social Media'].id
      }
    });
    smModuleRecords.push(mod);
    
    // Add fields
    const fields = [
      { name: 'Work Completed', type: 'TEXTAREA' },
      { name: 'Target', type: 'NUMBER' },
      { name: 'Achieved', type: 'NUMBER' },
      { name: 'Pending', type: 'NUMBER' },
      { name: 'Remarks', type: 'TEXTAREA', isRequired: false }
    ];
    
    for (const field of fields) {
      await prisma.moduleField.create({
        data: {
          ...field,
          moduleId: mod.id
        }
      });
    }
  }

  // Users
  const passwordHash = await bcrypt.hash(seedPassword, 10);
  
  // Admin
  const admin = await prisma.user.create({
    data: {
      name: 'System Admin',
      email: 'admin@company.com',
      id: 'MTT-001',
      passwordHash,
      roleId: createdRoles['ADMIN'].id,
    }
  });

  // CEO
  const ceo = await prisma.user.create({
    data: {
      name: 'CEO',
      email: 'ceo@company.com',
      id: 'MTT-002',
      passwordHash,
      roleId: createdRoles['CEO'].id,
    }
  });

  // Data Analyst
  const analyst = await prisma.user.create({
    data: {
      name: 'Data Analyst',
      email: 'analyst@company.com',
      id: 'MTT-003',
      passwordHash,
      roleId: createdRoles['DATA_ANALYST'].id,
    }
  });
  
  // Managers
  const smManager = await prisma.user.create({
    data: {
      name: 'Social Media Manager',
      email: 'manager.sm@company.com',
      id: 'MTT-004',
      passwordHash,
      roleId: createdRoles['DEPARTMENT_MANAGER'].id,
      departmentId: createdDepts['Social Media'].id
    }
  });
  
  const salesManager = await prisma.user.create({
    data: {
      name: 'Sales Manager',
      email: 'manager.sales@company.com',
      id: 'MTT-006',
      passwordHash,
      roleId: createdRoles['DEPARTMENT_MANAGER'].id,
      departmentId: createdDepts['Sales'].id
    }
  });

  // TLs
  const tl1 = await prisma.user.create({
    data: {
      name: 'Social Media TL 1',
      email: 'tl1.sm@company.com',
      id: 'MTT-005',
      passwordHash,
      roleId: createdRoles['TL'].id,
      departmentId: createdDepts['Social Media'].id,
      managerId: smManager.id
    }
  });

  // Seed some reports for Social Media
  const statuses = ['VERIFIED', 'SUBMITTED', 'CORRECTION_REQUIRED', 'DRAFT'];
  
  for (let i = 0; i < statuses.length; i++) {
    const report = await prisma.dailyReport.create({
      data: {
        reportDate: new Date(new Date().setDate(new Date().getDate() - i)),
        departmentId: createdDepts['Social Media'].id,
        userId: smManager.id,
        status: statuses[i]
      }
    });
    
    // Add entry
    await prisma.reportEntry.create({
      data: {
        reportId: report.id,
        moduleId: smModuleRecords[0].id,
        fieldValues: JSON.stringify({
          'Work Completed': `Completed ${10 - i} creatives`,
          'Target': 10,
          'Achieved': 10 - i,
          'Pending': i,
          'Remarks': 'Standard day'
        })
      }
    });
  }

  console.log('Database seeded successfully!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

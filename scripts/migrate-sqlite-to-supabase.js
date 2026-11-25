const { execSync } = require('child_process');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

function querySqlite(sql) {
  const cmd = `sqlite3 prisma/dev.db.backup ".mode json" "${sql.replace(/"/g, '\\"')}"`;
  const output = execSync(cmd, { encoding: 'utf8' }).trim();
  if (!output) return [];
  try {
    return JSON.parse(output);
  } catch (e) {
    console.error('Failed to parse JSON for query:', sql, e.message);
    return [];
  }
}

function parseDate(d) {
  if (!d) return null;
  const parsed = new Date(d);
  return isNaN(parsed.getTime()) ? null : parsed;
}

function parseBool(b) {
  if (b === null || b === undefined) return false;
  return b === 1 || b === '1' || b === true || b === 'true';
}

async function migrate() {
  console.log('🚀 Starting Data Migration: SQLite -> Supabase PostgreSQL...');

  // 1. Roles
  const roles = querySqlite('SELECT * FROM Role;');
  console.log(`Migrating ${roles.length} Roles...`);
  for (const r of roles) {
    await prisma.role.upsert({
      where: { id: r.id },
      update: {},
      create: { id: r.id, name: r.name }
    });
  }

  // 2. Permissions
  const permissions = querySqlite('SELECT * FROM Permission;');
  console.log(`Migrating ${permissions.length} Permissions...`);
  for (const p of permissions) {
    await prisma.permission.upsert({
      where: { id: p.id },
      update: {},
      create: { id: p.id, action: p.action }
    });
  }

  // 3. Departments (First parent departments, then child departments)
  const departments = querySqlite('SELECT * FROM Department;');
  console.log(`Migrating ${departments.length} Departments...`);
  const parentDepts = departments.filter(d => !d.parentId);
  const childDepts = departments.filter(d => d.parentId);

  for (const d of parentDepts) {
    await prisma.department.upsert({
      where: { id: d.id },
      update: {},
      create: {
        id: d.id,
        name: d.name,
        isActive: parseBool(d.isActive),
        parentId: null
      }
    });
  }

  for (const d of childDepts) {
    await prisma.department.upsert({
      where: { id: d.id },
      update: {},
      create: {
        id: d.id,
        name: d.name,
        isActive: parseBool(d.isActive),
        parentId: d.parentId
      }
    });
  }

  // 4. Users (First create without managerId, then link managerId)
  const users = querySqlite('SELECT * FROM User;');
  console.log(`Migrating ${users.length} Users...`);
  for (const u of users) {
    await prisma.user.upsert({
      where: { id: u.id },
      update: {},
      create: {
        id: u.id,
        name: u.name,
        email: u.email,
        phone: u.phone || null,
        passwordHash: u.passwordHash,
        status: u.status || 'ACTIVE',
        joiningDate: parseDate(u.joiningDate) || new Date(),
        departmentId: u.departmentId || null,
        managerId: null, // link in second pass
        roleId: u.roleId,
        avatarUrl: u.avatarUrl || null,
        createdAt: parseDate(u.createdAt) || new Date(),
        updatedAt: parseDate(u.updatedAt) || new Date()
      }
    });
  }

  // Link managerId
  for (const u of users) {
    if (u.managerId) {
      await prisma.user.update({
        where: { id: u.id },
        data: { managerId: u.managerId }
      });
    }
  }

  // 5. Modules
  const modules = querySqlite('SELECT * FROM Module;');
  console.log(`Migrating ${modules.length} Modules...`);
  for (const m of modules) {
    await prisma.module.upsert({
      where: { id: m.id },
      update: {},
      create: {
        id: m.id,
        name: m.name,
        departmentId: m.departmentId,
        isActive: parseBool(m.isActive)
      }
    });
  }

  // 6. Channels
  const channels = querySqlite('SELECT * FROM Channel;');
  console.log(`Migrating ${channels.length} Channels...`);
  for (const c of channels) {
    await prisma.channel.upsert({
      where: { id: c.id },
      update: {},
      create: {
        id: c.id,
        name: c.name,
        platform: c.platform || null,
        description: c.description || null,
        moduleId: c.moduleId,
        departmentId: c.departmentId || null,
        isActive: parseBool(c.isActive),
        createdAt: parseDate(c.createdAt) || new Date()
      }
    });
  }

  // 7. ModuleFields
  const moduleFields = querySqlite('SELECT * FROM ModuleField;');
  console.log(`Migrating ${moduleFields.length} ModuleFields...`);
  for (const f of moduleFields) {
    await prisma.moduleField.upsert({
      where: { id: f.id },
      update: {},
      create: {
        id: f.id,
        moduleId: f.moduleId,
        name: f.name,
        type: f.type,
        isRequired: parseBool(f.isRequired)
      }
    });
  }

  // 8. DailyReports
  const dailyReports = querySqlite('SELECT * FROM DailyReport;');
  console.log(`Migrating ${dailyReports.length} DailyReports...`);
  for (const r of dailyReports) {
    await prisma.dailyReport.upsert({
      where: { id: r.id },
      update: {},
      create: {
        id: r.id,
        reportDate: parseDate(r.reportDate) || new Date(),
        departmentId: r.departmentId,
        userId: r.userId,
        status: r.status || 'DRAFT',
        createdAt: parseDate(r.createdAt) || new Date(),
        updatedAt: parseDate(r.updatedAt) || new Date()
      }
    });
  }

  // 9. ReportEntries
  const reportEntries = querySqlite('SELECT * FROM ReportEntry;');
  console.log(`Migrating ${reportEntries.length} ReportEntries...`);
  for (const e of reportEntries) {
    await prisma.reportEntry.upsert({
      where: { id: e.id },
      update: {},
      create: {
        id: e.id,
        reportId: e.reportId,
        moduleId: e.moduleId,
        fieldValues: e.fieldValues
      }
    });
  }

  // 10. Tasks
  const tasks = querySqlite('SELECT * FROM Task;');
  console.log(`Migrating ${tasks.length} Tasks...`);
  for (const t of tasks) {
    await prisma.task.upsert({
      where: { id: t.id },
      update: {},
      create: {
        id: t.id,
        title: t.title,
        description: t.description || '',
        priority: t.priority || 'MEDIUM',
        status: t.status || 'ASSIGNED',
        frequency: t.frequency || 'ONE_TIME',
        dueDate: parseDate(t.dueDate),
        startedAt: parseDate(t.startedAt),
        timeSpent: Number(t.timeSpent) || 0,
        completionRemark: t.completionRemark || null,
        departmentId: t.departmentId,
        assignedToId: t.assignedToId || null,
        createdById: t.createdById || null,
        isPinned: parseBool(t.isPinned),
        isSystem: parseBool(t.isSystem),
        createdAt: parseDate(t.createdAt) || new Date(),
        updatedAt: parseDate(t.updatedAt) || new Date()
      }
    });
  }

  // 11. TaskComments
  const taskComments = querySqlite('SELECT * FROM TaskComment;');
  console.log(`Migrating ${taskComments.length} TaskComments...`);
  for (const c of taskComments) {
    await prisma.taskComment.upsert({
      where: { id: c.id },
      update: {},
      create: {
        id: c.id,
        content: c.content,
        taskId: c.taskId,
        userId: c.userId,
        createdAt: parseDate(c.createdAt) || new Date()
      }
    });
  }

  // 12. ChatMessages
  const chatMessages = querySqlite('SELECT * FROM ChatMessage;');
  console.log(`Migrating ${chatMessages.length} ChatMessages...`);
  for (const m of chatMessages) {
    await prisma.chatMessage.upsert({
      where: { id: m.id },
      update: {},
      create: {
        id: m.id,
        group: m.group,
        departmentId: m.departmentId || null,
        senderId: m.senderId,
        text: m.text,
        fileUrl: m.fileUrl || null,
        fileName: m.fileName || null,
        fileType: m.fileType || null,
        fileSize: m.fileSize ? Number(m.fileSize) : null,
        createdAt: parseDate(m.createdAt) || new Date()
      }
    });
  }

  // 13. Attendances
  const attendances = querySqlite('SELECT * FROM Attendance;');
  console.log(`Migrating ${attendances.length} Attendances...`);
  for (const a of attendances) {
    await prisma.attendance.upsert({
      where: { id: a.id },
      update: {},
      create: {
        id: a.id,
        userId: a.userId,
        date: a.date,
        status: a.status,
        markedById: a.markedById || null,
        note: a.note || null,
        createdAt: parseDate(a.createdAt) || new Date(),
        updatedAt: parseDate(a.updatedAt) || new Date()
      }
    });
  }

  // 14. Notifications
  const notifications = querySqlite('SELECT * FROM Notification;');
  console.log(`Migrating ${notifications.length} Notifications...`);
  for (const n of notifications) {
    await prisma.notification.upsert({
      where: { id: n.id },
      update: {},
      create: {
        id: n.id,
        userId: n.userId,
        senderId: n.senderId || null,
        senderName: n.senderName || null,
        recipientName: n.recipientName || null,
        toList: n.toList || null,
        ccList: n.ccList || null,
        isCc: parseBool(n.isCc),
        batchId: n.batchId || null,
        title: n.title,
        message: n.message,
        fileUrl: n.fileUrl || null,
        fileName: n.fileName || null,
        fileType: n.fileType || null,
        fileSize: n.fileSize ? Number(n.fileSize) : null,
        isRead: parseBool(n.isRead),
        isStarred: parseBool(n.isStarred),
        createdAt: parseDate(n.createdAt) || new Date()
      }
    });
  }

  console.log('\n=======================================');
  console.log('✅ ALL DATA SUCCESSFULLY MIGRATED TO SUPABASE!');
  console.log('=======================================\n');

  // Verify counts in Supabase
  const counts = {
    roles: await prisma.role.count(),
    permissions: await prisma.permission.count(),
    departments: await prisma.department.count(),
    users: await prisma.user.count(),
    modules: await prisma.module.count(),
    channels: await prisma.channel.count(),
    moduleFields: await prisma.moduleField.count(),
    dailyReports: await prisma.dailyReport.count(),
    reportEntries: await prisma.reportEntry.count(),
    tasks: await prisma.task.count(),
    taskComments: await prisma.taskComment.count(),
    chatMessages: await prisma.chatMessage.count(),
    attendances: await prisma.attendance.count(),
    notifications: await prisma.notification.count()
  };

  console.log('📊 Verification Table (Supabase PostgreSQL):');
  console.table(counts);
}

migrate()
  .catch((e) => {
    console.error('❌ Migration failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

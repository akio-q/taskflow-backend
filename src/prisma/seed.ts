import type { TaskStatus } from "../types/task.js";
import { db } from "./db.js";

interface SeedTask {
  title: string;
  description?: string;
  status: TaskStatus;
}

const seedUsers: { email: string; name: string; tasks: SeedTask[] }[] = [
  {
    email: "valentyn@example.com",
    name: "Valentyn",
    tasks: [
      {
        title: "Підключити Prisma 8 до taskflow-backend",
        description: "Перенести task.controller.ts з pg на db.orm",
        status: "done",
      },
      {
        title: "Додати seed-скрипт",
        description: "Наповнити users і tasks тестовими даними без дублікатів",
        status: "in-progress",
      },
      {
        title: "Зробити першу міграцію в Prisma 8",
        status: "todo",
      },
    ],
  },
  {
    email: "olena@example.com",
    name: "Olena",
    tasks: [
      {
        title: "Перевірити фільтрацію по userId",
        description:
          "Переконатися, що API повертає лише задачі вибраного користувача",
        status: "todo",
      },
    ],
  },
  {
    email: "andriy@example.com",
    name: "Andriy",
    tasks: [],
  },
];

async function main(): Promise<void> {
  let createdTasks = 0;

  for (const seedUser of seedUsers) {
    const user = await db.orm.public.Users.upsert({
      create: {
        email: seedUser.email,
        name: seedUser.name,
      },
      update: {
        name: seedUser.name,
      },
      conflictOn: ["email"],
    });

    for (const seedTask of seedUser.tasks) {
      const existing = await db.orm.public.Tasks.where({
        userId: user.id,
        title: seedTask.title,
      }).first();

      if (!existing) {
        await db.orm.public.Tasks.create({
          userId: user.id,
          title: seedTask.title,
          description: seedTask.description ?? null,
          status: seedTask.status,
        });
        createdTasks += 1;
      }
    }
  }

  console.log(
    `Seed finished: ${seedUsers.length} users synced, ${createdTasks} new tasks created.`,
  );
}

main()
  .catch((err: unknown) => {
    console.error("Seed failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.close();
  });

/* eslint-disable no-console -- a command-line measurement script */
/**
 * Performance test data: ONE user with a year of food, water, activity, reading and calendar logs.
 * Refuses to run unless DATABASE_URL points at a database named lifeos_perf (never production or your data).
 *   DATABASE_URL=postgresql://lifeos:lifeos@localhost:5432/lifeos_perf npx tsx scripts/seed-perf.ts
 */
import { PrismaClient, type MealSlot } from '@prisma/client';
import { DateTime } from 'luxon';
import { SOUTH_INDIAN_FOODS } from '@lifeos/shared';

const url = process.env.DATABASE_URL ?? '';
if (!/\/lifeos_perf(\?|$)/.test(url) || process.env.VERCEL || process.env.NODE_ENV === 'production') {
  console.error('Refusing: DATABASE_URL must name the lifeos_perf database (local test data only).');
  process.exit(1);
}
const prisma = new PrismaClient({ datasourceUrl: url });
const OWNER_EMAIL = 'owner@lifeos.local';
let seed = 42;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed / 2 ** 31; };
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)]!;
const dbd = (d: DateTime) => new Date(`${d.toISODate()}T00:00:00.000Z`);

async function main() {
  const existing = await prisma.user.findUnique({ where: { email: OWNER_EMAIL } });
  if (existing) await prisma.user.delete({ where: { id: existing.id } });
  const user = await prisma.user.create({
    data: {
      email: OWNER_EMAIL, passwordHash: 'local-only',
      profile: { create: { name: 'Perf', timeZone: 'Asia/Kolkata' } },
      preferences: { create: { waterTargetMl: 2500, calorieTarget: 2000, weatherCity: 'Guntur', weatherLat: 16.3, weatherLon: 80.44, aiConsentAt: new Date() } },
      onboarding: { create: { completedAt: new Date() } as never },
    },
  });
  const userId = user.id;
  const today = DateTime.now().setZone('Asia/Kolkata').startOf('day');
  const start = today.minus({ days: 364 });
  const names = ['Walking', 'Stretching', 'Yoga', 'Strength training', 'Cycling', 'Meditation', 'Household work', 'Sleep on time', 'Gym', 'Practise English', 'Make a reel', 'No spend day'];
  const habits = [];
  for (const name of names) habits.push(await prisma.habit.create({ data: { userId, name, startDate: dbd(start) } }));
  const reading = await prisma.habit.create({ data: { userId, name: 'Read 5 pages', targetCount: 5, startDate: dbd(start), icon: '📖' } });

  const slots: MealSlot[] = ['BREAKFAST', 'LUNCH', 'EVENING_SNACK', 'DINNER'];
  const waterRows = []; const habitRows = []; const stepRows = []; const actRows = []; const eventRows = [];
  for (let d = start; d <= today; d = d.plus({ days: 1 })) {
    const date = dbd(d);
    for (let i = 0; i < 6; i++) waterRows.push({ userId, date, amountMl: 250 + Math.floor(rnd() * 3) * 125, loggedAt: d.plus({ hours: 7 + i * 2 }).toJSDate() });
    for (const h of habits) if (rnd() < 0.6) habitRows.push({ userId, habitId: h.id, date, count: 1, completed: true });
    habitRows.push({ userId, habitId: reading.id, date, count: Math.floor(rnd() * 12), completed: rnd() < 0.5 });
    stepRows.push({ userId, date, steps: 3000 + Math.floor(rnd() * 9000), activeEnergyKcal: 150 + rnd() * 300, distanceKm: 2 + rnd() * 6, source: 'device' as const });
    if (rnd() < 0.5) actRows.push({ userId, date, type: 'WALK' as const, startedAt: d.plus({ hours: 18 }).toJSDate(), durationMin: 30, distanceKm: 2.5 });
    if (rnd() < 0.8) eventRows.push({ userId, title: `Class ${eventRows.length}`, startAt: d.plus({ hours: 10 }).toJSDate(), endAt: d.plus({ hours: 11 }).toJSDate(), timeZone: 'Asia/Kolkata' });
  }
  const chunk = async <T,>(rows: T[], fn: (xs: T[]) => Promise<unknown>) => { for (let i = 0; i < rows.length; i += 2000) await fn(rows.slice(i, i + 2000)); };
  await chunk(waterRows, (xs) => prisma.waterLog.createMany({ data: xs }));
  await chunk(habitRows, (xs) => prisma.habitLog.createMany({ data: xs, skipDuplicates: true }));
  await chunk(stepRows, (xs) => prisma.dailySteps.createMany({ data: xs }));
  await chunk(actRows, (xs) => prisma.activitySession.createMany({ data: xs }));
  await chunk(eventRows, (xs) => prisma.calendarEvent.createMany({ data: xs }));

  // Meals: 4 a day, 2-3 items each, from the static list (values snapshotted, as the app does).
  const mealRows: Array<{ id: string; userId: string; date: Date; slot: MealSlot; eatenAt: Date }> = [];
  const itemRows = [];
  let n = 0;
  for (let d = start; d <= today; d = d.plus({ days: 1 })) {
    for (const [i, slot] of slots.entries()) {
      const id = `perfmeal${n++}`;
      mealRows.push({ id, userId, date: dbd(d), slot, eatenAt: d.plus({ hours: 8 + i * 4 }).toJSDate() });
      const k = 2 + Math.floor(rnd() * 2);
      for (let j = 0; j < k; j++) {
        const f = pick(SOUTH_INDIAN_FOODS);
        itemRows.push({ userId, mealId: id, staticFoodId: f.id, name: `${f.name} (${f.serving})`, servings: 1, calories: f.calories, proteinG: f.proteinG, carbsG: f.carbsG, fatG: f.fatG, fibreG: f.fibreG });
      }
    }
  }
  await chunk(mealRows, (xs) => prisma.meal.createMany({ data: xs }));
  await chunk(itemRows, (xs) => prisma.mealItem.createMany({ data: xs }));
  for (let i = 0; i < 40; i++) {
    await prisma.foodItem.create({ data: { userId, name: `My food ${i}`, servingDesc: '1 bowl', calories: 200 + i, proteinG: 5, carbsG: 30, fatG: 5, fibreG: 2, valueSource: 'Entered by you', isEstimated: true } });
  }
  console.log(JSON.stringify({ meals: mealRows.length, mealItems: itemRows.length, water: waterRows.length, habitLogs: habitRows.length, steps: stepRows.length, activities: actRows.length, events: eventRows.length, foods: 40, habits: habits.length + 1 }));
}
main().finally(() => prisma.$disconnect());

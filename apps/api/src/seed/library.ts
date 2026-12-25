import { prisma } from '../lib/prisma';
import { EXERCISES } from './exercises';

/**
 * Makes sure the built-in exercise library exists. (Foods are a static list in the code now:
 * packages/shared/src/data/southIndianFoods.ts, so no food rows are added.) Idempotent: adds only missing names,
 * never changes or deletes user data. Cheap enough to call before library reads.
 */
export async function ensureLibrary() {
  const ex = await prisma.exercise.findMany({ where: { userId: null }, select: { name: true } });
  const haveEx = new Set(ex.map((e) => e.name));
  const newEx = EXERCISES.filter(([name]) => !haveEx.has(name));
  if (newEx.length) {
    await prisma.exercise.createMany({ data: newEx.map(([name, category, equipment, measure, description]) => ({ name, category, equipment, measure, description })) });
  }
}

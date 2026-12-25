import { prisma } from '../lib/prisma';
import { EXERCISES } from './exercises';
import { FOODS, FOOD_VALUE_SOURCE } from './foods';

/**
 * Makes sure the built-in exercise and food libraries exist. Idempotent: adds only missing names,
 * never changes or deletes user data. Cheap enough to call before library reads.
 */
export async function ensureLibrary() {
  const [ex, fd] = await Promise.all([
    prisma.exercise.findMany({ where: { userId: null }, select: { name: true } }),
    prisma.foodItem.findMany({ where: { userId: null }, select: { name: true } }),
  ]);
  const haveEx = new Set(ex.map((e) => e.name));
  const haveFd = new Set(fd.map((f) => f.name));
  const newEx = EXERCISES.filter(([name]) => !haveEx.has(name));
  const newFd = FOODS.filter(([name]) => !haveFd.has(name));
  if (newEx.length) {
    await prisma.exercise.createMany({ data: newEx.map(([name, category, equipment, measure, description]) => ({ name, category, equipment, measure, description })) });
  }
  if (newFd.length) {
    await prisma.foodItem.createMany({
      data: newFd.map(([name, servingDesc, servingGrams, calories, proteinG, carbsG, fatG, fibreG, tags]) => ({
        name, servingDesc, servingGrams, calories, proteinG, carbsG, fatG, fibreG, tags, valueSource: FOOD_VALUE_SOURCE, isEstimated: true, source: 'import' as const,
      })),
    });
  }
}

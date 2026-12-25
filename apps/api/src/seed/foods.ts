/**
 * Built-in Indian food list (userId = null). Values are per serving and APPROXIMATE: typical home
 * recipes, calculated from ingredient values in the Indian Food Composition Tables (IFCT 2017, NIN)
 * and common recipe data. Every value is shown as "Estimated".
 * Tags: veg (lacto-vegetarian), vegan, egg, nonveg, jain (no onion, garlic or root vegetables), contains-<allergen>.
 */
export const FOOD_VALUE_SOURCE = 'Approximate: typical home recipe, ingredients from IFCT 2017 (NIN)';

type F = [name: string, serving: string, grams: number | null, kcal: number, protein: number, carbs: number, fat: number, fibre: number, tags: string[]];

export const FOODS: F[] = [
  // Breakfast
  ['Idli', '2 pieces', 120, 140, 4.5, 29, 0.6, 1.5, ['veg', 'vegan', 'jain']],
  ['Plain dosa', '1 medium', 90, 170, 3.9, 27, 5, 1.2, ['veg', 'vegan', 'jain']],
  ['Masala dosa', '1 medium', 180, 330, 6.5, 47, 13, 3.5, ['veg', 'vegan']],
  ['Sambar', '1 bowl', 200, 140, 6.5, 20, 4, 4.5, ['veg', 'vegan']],
  ['Coconut chutney', '2 tbsp', 30, 70, 0.8, 2.5, 6.5, 1.5, ['veg', 'vegan', 'jain', 'contains-coconut']],
  ['Upma', '1 bowl', 200, 250, 6, 36, 9, 2.5, ['veg', 'contains-gluten']],
  ['Poha', '1 plate', 180, 270, 5, 42, 9, 2, ['veg', 'vegan', 'contains-peanut']],
  ['Aloo paratha', '1 piece', 130, 300, 6, 40, 12, 3.5, ['veg', 'contains-gluten']],
  ['Plain paratha', '1 piece', 80, 230, 4.5, 30, 10, 3, ['veg', 'jain', 'contains-gluten']],
  ['Moong dal chilla', '2 pieces', 150, 220, 12, 26, 7, 5, ['veg', 'vegan', 'jain']],
  ['Besan chilla', '2 pieces', 140, 230, 10, 24, 10, 4.5, ['veg', 'vegan']],
  ['Vegetable oats', '1 bowl', 200, 210, 7, 32, 6, 5, ['veg', 'contains-gluten']],
  ['Boiled eggs', '2 eggs', 100, 155, 12.5, 1.1, 10.6, 0, ['egg']],
  ['Egg bhurji', '2 eggs', 130, 230, 13.5, 4, 17.5, 1, ['egg']],
  ['Omelette with vegetables', '2 eggs', 140, 210, 13, 4, 15.5, 1.2, ['egg']],
  // Breads, rice
  ['Chapati (roti)', '1 medium', 40, 110, 3.3, 18, 3, 2.3, ['veg', 'vegan', 'jain', 'contains-gluten']],
  ['Phulka (no oil)', '1 medium', 35, 90, 3, 18, 0.5, 2, ['veg', 'vegan', 'jain', 'contains-gluten']],
  ['Steamed rice', '1 cup cooked', 160, 205, 4.2, 45, 0.4, 0.6, ['veg', 'vegan', 'jain']],
  ['Brown rice', '1 cup cooked', 160, 215, 5, 45, 1.7, 3.5, ['veg', 'vegan', 'jain']],
  ['Jeera rice', '1 cup', 170, 260, 4.5, 46, 6.5, 1, ['veg', 'jain']],
  ['Vegetable pulao', '1 cup', 200, 280, 6, 45, 8, 3, ['veg']],
  ['Curd rice', '1 bowl', 220, 260, 7, 40, 7, 1, ['veg', 'jain', 'contains-dairy']],
  // Dals and curries
  ['Dal tadka (toor)', '1 bowl', 200, 180, 9, 25, 5, 5, ['veg', 'vegan']],
  ['Moong dal', '1 bowl', 200, 160, 9.5, 22, 4, 4.5, ['veg', 'vegan', 'jain']],
  ['Rajma curry', '1 bowl', 200, 240, 11, 32, 7, 8, ['veg', 'vegan']],
  ['Chole (chickpea curry)', '1 bowl', 200, 270, 11, 35, 9, 9, ['veg', 'vegan']],
  ['Palak paneer', '1 bowl', 200, 290, 14, 10, 22, 3.5, ['veg', 'contains-dairy']],
  ['Paneer bhurji', '1 bowl', 150, 300, 17, 7, 23, 1.5, ['veg', 'contains-dairy']],
  ['Mixed vegetable sabzi', '1 bowl', 150, 130, 3.5, 14, 7, 4.5, ['veg', 'vegan']],
  ['Bhindi sabzi', '1 bowl', 150, 140, 3, 12, 9, 5, ['veg', 'vegan']],
  ['Aloo gobi', '1 bowl', 150, 170, 4, 20, 9, 4, ['veg', 'vegan']],
  ['Kadhi', '1 bowl', 200, 160, 6, 14, 9, 1, ['veg', 'contains-dairy']],
  ['Chicken curry', '1 bowl', 200, 300, 27, 8, 18, 1.5, ['nonveg']],
  ['Tandoori chicken', '2 pieces', 150, 260, 36, 4, 11, 0.5, ['nonveg', 'contains-dairy']],
  ['Fish curry', '1 bowl', 200, 250, 24, 7, 14, 1, ['nonveg', 'contains-fish']],
  ['Egg curry', '2 eggs', 220, 280, 14, 9, 21, 1.5, ['egg']],
  ['Chicken biryani', '1 plate', 300, 520, 26, 60, 19, 2.5, ['nonveg', 'contains-dairy']],
  ['Veg biryani', '1 plate', 300, 450, 10, 68, 15, 5, ['veg', 'contains-dairy']],
  // Sides, snacks
  ['Plain curd (dahi)', '1 bowl', 150, 90, 5, 7, 4.5, 0, ['veg', 'jain', 'contains-dairy']],
  ['Cucumber raita', '1 bowl', 150, 85, 4.5, 7, 4, 0.5, ['veg', 'jain', 'contains-dairy']],
  ['Green salad', '1 bowl', 150, 35, 1.5, 7, 0.3, 2.5, ['veg', 'vegan']],
  ['Sprouts salad', '1 bowl', 150, 150, 10, 24, 1.5, 6, ['veg', 'vegan']],
  ['Roasted chana', '30 g', 30, 110, 6.5, 17, 1.6, 5, ['veg', 'vegan', 'jain']],
  ['Makhana (roasted)', '1 cup', 30, 110, 3, 20, 1.5, 4, ['veg', 'jain']],
  ['Peanuts (roasted)', '30 g', 30, 170, 7.5, 5, 14, 2.5, ['veg', 'vegan', 'jain', 'contains-peanut']],
  ['Samosa', '1 piece', 80, 260, 4, 26, 16, 2.5, ['veg', 'vegan', 'contains-gluten']],
  ['Vegetable sandwich', '1 sandwich', 150, 250, 7, 36, 8, 4, ['veg', 'contains-gluten', 'contains-dairy']],
  ['Dhokla', '3 pieces', 120, 190, 8, 28, 5, 2.5, ['veg', 'vegan']],
  ['Banana', '1 medium', 120, 105, 1.3, 27, 0.4, 3, ['veg', 'vegan', 'jain']],
  ['Apple', '1 medium', 180, 95, 0.5, 25, 0.3, 4.4, ['veg', 'vegan', 'jain']],
  ['Papaya', '1 cup', 150, 60, 0.7, 15, 0.4, 2.5, ['veg', 'vegan', 'jain']],
  ['Guava', '1 medium', 100, 68, 2.6, 14, 1, 5.4, ['veg', 'vegan', 'jain']],
  // Drinks
  ['Milk (toned)', '1 glass', 250, 145, 7.5, 12, 7.5, 0, ['veg', 'jain', 'contains-dairy']],
  ['Masala chai with sugar', '1 cup', 150, 90, 2.5, 12, 3, 0, ['veg', 'contains-dairy']],
  ['Buttermilk (chaas)', '1 glass', 250, 55, 3, 5, 2.5, 0, ['veg', 'contains-dairy']],
  ['Coconut water', '1 glass', 250, 45, 1.7, 9, 0.5, 2.5, ['veg', 'vegan', 'jain']],
];

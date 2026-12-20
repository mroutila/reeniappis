/** Sample meal plan shown in the Food tab. Same format as an imported JSON file. Illustrative values. */
export const sampleMealPlan = {
  name: 'Sample: everyday meals',
  meals: {
    breakfast: {
      options: [
        {
          name: 'Porridge',
          items: [
            { food: 'Oat porridge (oats)', amount: 80, unit: 'g', kcal: 300, protein: 11, carbs: 48, fat: 6 },
            { food: 'Milk', amount: 200, unit: 'ml', kcal: 92, protein: 7, carbs: 10, fat: 3 },
            { food: 'Berries', amount: 100, unit: 'g', kcal: 40, protein: 1, carbs: 8, fat: 0 },
          ],
        },
        {
          name: 'Omelette',
          items: [
            { food: 'Eggs', amount: 3, unit: 'pcs', kcal: 210, protein: 18, carbs: 1, fat: 15 },
            { food: 'Rye bread', amount: 2, unit: 'slices', kcal: 160, protein: 5, carbs: 28, fat: 2 },
            { food: 'Tomato', amount: 1, unit: 'pcs', kcal: 20, protein: 1, carbs: 4, fat: 0 },
          ],
        },
      ],
    },
    snack: {
      options: [
        {
          name: 'Quark and banana',
          items: [
            { food: 'Quark', amount: 200, unit: 'g', kcal: 130, protein: 22, carbs: 8, fat: 1 },
            { food: 'Banana', amount: 1, unit: 'pcs', kcal: 105, protein: 1, carbs: 27, fat: 0 },
          ],
        },
        {
          name: 'Protein shake',
          items: [{ food: 'Protein shake', amount: 1, unit: 'serving', kcal: 120, protein: 24, carbs: 3, fat: 1 }],
        },
      ],
    },
    lunch: {
      notes: 'The workplace canteen is fine: a plate with protein, carbs and vegetables.',
      items: [
        { food: 'Chicken breast', amount: 150, unit: 'g', kcal: 165, protein: 35, carbs: 0, fat: 2 },
        { food: 'Rice, cooked', amount: 200, unit: 'g', kcal: 260, protein: 5, carbs: 56, fat: 1 },
        { food: 'Salad', amount: 100, unit: 'g', kcal: 20, protein: 1, carbs: 3, fat: 0 },
      ],
    },
    dinner: {
      items: [
        { food: 'Salmon', amount: 150, unit: 'g', kcal: 300, protein: 30, carbs: 0, fat: 20 },
        { food: 'Potatoes', amount: 250, unit: 'g', kcal: 190, protein: 5, carbs: 42, fat: 0 },
        { food: 'Vegetables', amount: 150, unit: 'g', kcal: 50, protein: 2, carbs: 8, fat: 0 },
      ],
    },
    evening: {
      items: [
        { food: 'Rye bread', amount: 2, unit: 'slices', kcal: 160, protein: 5, carbs: 28, fat: 2 },
        { food: 'Cheese', amount: 20, unit: 'g', kcal: 70, protein: 5, carbs: 0, fat: 5 },
      ],
    },
  },
};

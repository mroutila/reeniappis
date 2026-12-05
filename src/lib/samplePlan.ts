/** Sample plan shown in the Plan tab. Same format as an imported JSON file. */
export const samplePlan = {
  name: 'Sample: 2-day full body',
  unit: 'kg',
  workouts: [
    {
      name: 'Day A',
      exercises: [
        { name: 'Bench press', sets: 3, reps: [8, 10], increment: 2.5, start: 40 },
        { name: 'Pull-ups', sets: 3, reps: [5, 8], increment: 0, start: 0 },
        { name: 'Leg press', sets: 3, reps: [10, 12], increment: 5, start: 80 },
      ],
    },
    {
      name: 'Day B',
      exercises: [
        { name: 'Overhead press', sets: 3, reps: [8, 10], increment: 2, start: 25 },
        { name: 'Barbell row', sets: 3, reps: [8, 10], increment: 2.5, start: 40 },
        { name: 'Leg press', sets: 3, reps: [10, 12], increment: 5, start: 80 },
      ],
    },
  ],
};

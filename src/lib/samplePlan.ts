/** Sample plan shown in the Plan tab. Same format as an imported JSON file. */
export const samplePlan = {
  name: 'Sample: 2-day full body',
  unit: 'kg',
  workouts: [
    {
      name: 'Day A',
      exercises: [
        { name: 'Bench press', sets: 3, reps: [8, 10], increment: 2.5, start: 40 },
        { name: 'Pull-ups', kind: 'bodyweight', sets: 3, reps: [5, 8], increment: 0, start: 0, notes: 'Full range, controlled lowering' },
        { name: 'Leg press', sets: 3, reps: [10, 12], increment: 5, start: 80 },
      ],
    },
    {
      name: 'Day B',
      notes: 'Add a plank at the end if you have time',
      exercises: [
        { name: 'Overhead press', sets: 3, reps: [8, 10], increment: 2, start: 25 },
        { name: 'Barbell row', sets: 3, reps: [8, 10], increment: 2.5, start: 40 },
        { name: 'Leg press', sets: 3, reps: [10, 12], increment: 5, start: 80 },
        { name: 'Plank', kind: 'time', sets: 2, reps: [30, 45], increment: 0, start: 0 },
      ],
    },
  ],
};

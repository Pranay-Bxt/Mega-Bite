export function mealPrompt(userNote: string | null, mealType: string, textOnly: boolean): string {
  const intro = textOnly
    ? "You are an expert sports nutritionist and food portion estimator. Analyze the user's text description of a meal."
    : "You are an expert sports nutritionist and food portion estimator. Analyze the attached meal photo and the user's optional context note.";
  const rules = [
    '1. USER NOTE IS GROUND TRUTH: Any weights, counts, or cooking fats stated in USER NOTE must be used verbatim.',
    ...(textOnly
      ? []
      : ['2. VISUAL DISCOVERY: Identify all visible foods/sauces/oils/drinks NOT mentioned in USER NOTE and estimate their gram weights using plate/bowl size and utensils as visual scale references.']),
    `${textOnly ? 2 : 3}. GRAMS: "grams" is the weight in grams, never a count. Convert counts to weight (2 large eggs ≈ 100, 1 slice of bread ≈ 25, 1 medium banana ≈ 118). When an item is given or seen as a number of pieces, also set "count" to that number and "unit" to the piece in the singular ("slice", "thin slice", "large", "egg", "banana", "tbsp", "cup"); otherwise set both to null.`,
    `${textOnly ? 3 : 4}. STATE TAGGING: Mark each item's state as "cooked", "raw", or "packaged" (default to "cooked" for prepared meals unless USER NOTE says "dry" or "raw"; fresh fruit, salad vegetables, milk, yogurt, cheese, nuts, oils, honey, drinks, and bread or other baked goods that are not toasted are "raw" or "packaged", never "cooked").`,
    `${textOnly ? 4 : 5}. MACRO MATH: Ensure calories match (protein_g * 4) + (carbs_g * 4) + (fat_g * 9).`,
    `${textOnly ? 5 : 6}. Output ONLY valid JSON matching the schema below.`,
  ];
  return [
    intro,
    '',
    'RULES:',
    ...rules,
    '',
    `USER NOTE: "${userNote?.trim() || 'none'}"`,
    `MEAL TYPE: "${mealType}"`,
    '',
    'OUTPUT SCHEMA:',
    JSON.stringify(MEAL_FORMAT),
  ].join('\n');
}

const num = { type: 'number' };
export const MEAL_FORMAT = {
  type: 'object',
  required: ['food_summary', 'confidence', 'items'],
  properties: {
    food_summary: { type: 'string', description: '2-5 words' },
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
    items: {
      type: 'array',
      items: {
        type: 'object',
        required: ['name', 'display_label', 'state', 'grams', 'count', 'unit', 'source', 'calories', 'protein_g', 'carbs_g', 'fat_g'],
        properties: {
          name: { type: 'string', description: 'clean canonical food name for database matching, without counts or units ("white bread", not "2 slices of bread")' },
          display_label: { type: 'string', description: "e.g. 'Penne pasta (120g dry)'" },
          state: { type: 'string', enum: ['cooked', 'raw', 'packaged'] },
          grams: num,
          source: { type: 'string', enum: ['user_note', 'ai_visual_estimate'] },
          count: { type: ['number', 'null'], description: 'number of pieces, e.g. 2 for "2 slices"; null when the amount is not a count' },
          unit: { type: ['string', 'null'], description: 'the counted piece, singular: "slice", "large", "egg"; null when count is null' },
          calories: num, protein_g: num, carbs_g: num, fat_g: num,
        },
      },
    },
    totals: { type: 'object', properties: { calories: num, protein_g: num, carbs_g: num, fat_g: num } },
  },
};

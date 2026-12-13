// Ordered SQL migrations. Never edit a shipped entry; append a new one.
export const MIGRATIONS: { id: string; sql: string }[] = [
  {
    id: '0001_init',
    sql: `
CREATE TABLE user_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  weight_kg REAL NOT NULL DEFAULT 75.0,
  daily_calorie_goal INTEGER NOT NULL DEFAULT 2100,
  daily_protein_goal INTEGER NOT NULL DEFAULT 160,
  eat_back_exercise_pct INTEGER NOT NULL DEFAULT 50,
  ollama_model TEXT NOT NULL DEFAULT 'qwen2.5vl:7b',
  chips_json TEXT NOT NULL,
  met_defaults_json TEXT NOT NULL,
  target_deficit_kcal INTEGER NOT NULL DEFAULT 500,
  updated_at TEXT NOT NULL
);
CREATE TABLE saved_foods (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  brand TEXT,
  default_serving_g REAL NOT NULL DEFAULT 100,
  kcal_per_100g REAL NOT NULL,
  protein_per_100g REAL NOT NULL,
  carbs_per_100g REAL NOT NULL,
  fat_per_100g REAL NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE meal_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id TEXT NOT NULL UNIQUE,
  date_str TEXT NOT NULL,
  logged_at TEXT NOT NULL,
  meal_type TEXT NOT NULL,
  entry_mode TEXT NOT NULL DEFAULT 'photo',
  image_path TEXT,
  user_note TEXT,
  food_summary TEXT NOT NULL,
  items_json TEXT NOT NULL,
  calories INTEGER NOT NULL,
  protein_g REAL NOT NULL,
  carbs_g REAL NOT NULL,
  fat_g REAL NOT NULL,
  is_favorite INTEGER NOT NULL DEFAULT 0,
  ai_confidence TEXT DEFAULT 'medium',
  status TEXT NOT NULL DEFAULT 'ready',
  error TEXT,
  saved_food_id INTEGER REFERENCES saved_foods(id) ON DELETE SET NULL
);
CREATE INDEX meal_logs_date ON meal_logs(date_str);
CREATE TABLE jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  meal_id INTEGER NOT NULL REFERENCES meal_logs(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'meal',
  status TEXT NOT NULL DEFAULT 'queued',
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  not_before TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX jobs_status ON jobs(status, id);
CREATE TABLE workout_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date_str TEXT NOT NULL,
  logged_at TEXT NOT NULL,
  activity_type TEXT NOT NULL,
  duration_mins INTEGER NOT NULL,
  met_value REAL,
  calories_burned INTEGER NOT NULL,
  is_manual_override INTEGER NOT NULL DEFAULT 0,
  notes TEXT
);
CREATE INDEX workout_logs_date ON workout_logs(date_str);
CREATE TABLE weight_logs (
  date_str TEXT PRIMARY KEY,
  weight_kg REAL NOT NULL,
  logged_at TEXT NOT NULL
);
CREATE TABLE food_aliases (
  alias TEXT NOT NULL,
  state TEXT NOT NULL,
  food_ref TEXT NOT NULL,
  PRIMARY KEY (alias, state)
);
`,
  },
  {
    id: '0002_nutrition_fts',
    sql: `
CREATE VIRTUAL TABLE nutrition_fts USING fts5(
  name, category,
  state UNINDEXED, fdc_id UNINDEXED,
  kcal_per_100g UNINDEXED, protein_per_100g UNINDEXED, carbs_per_100g UNINDEXED, fat_per_100g UNINDEXED,
  tokenize = 'porter unicode61'
);
`,
  },
  {
    id: '0003_food_portions',
    sql: `
CREATE TABLE food_portions (
  fdc_id INTEGER NOT NULL,
  label TEXT NOT NULL,
  grams REAL NOT NULL
);
CREATE INDEX food_portions_fdc ON food_portions(fdc_id);
`,
  },
  {
    id: '0004_demo_marks',
    sql: `
CREATE TABLE demo_marks (
  kind TEXT NOT NULL,
  key TEXT NOT NULL,
  PRIMARY KEY (kind, key)
);
`,
  },
  {
    id: '0005_goal_profile',
    sql: `
ALTER TABLE user_settings ADD COLUMN sex TEXT;
ALTER TABLE user_settings ADD COLUMN age INTEGER;
ALTER TABLE user_settings ADD COLUMN height_cm REAL;
ALTER TABLE user_settings ADD COLUMN activity TEXT;
ALTER TABLE user_settings ADD COLUMN goal_mode TEXT NOT NULL DEFAULT 'cut';
ALTER TABLE user_settings ADD COLUMN maintenance_kcal INTEGER;
ALTER TABLE user_settings ADD COLUMN goal_set_on TEXT;
ALTER TABLE user_settings ADD COLUMN goal_start_kg REAL;
`,
  },
  {
    id: '0006_goal_history',
    sql: `
CREATE TABLE goal_history (
  set_on TEXT PRIMARY KEY,
  maintenance_kcal INTEGER NOT NULL,
  goal_kcal INTEGER NOT NULL
);
INSERT INTO goal_history (set_on, maintenance_kcal, goal_kcal)
  SELECT goal_set_on, maintenance_kcal, daily_calorie_goal FROM user_settings
  WHERE goal_set_on IS NOT NULL AND maintenance_kcal IS NOT NULL;
`,
  },
  {
    id: '0007_growth',
    sql: `
CREATE TABLE growth_goals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  target_hours REAL NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE growth_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  goal_id INTEGER NOT NULL REFERENCES growth_goals(id) ON DELETE CASCADE,
  date_str TEXT NOT NULL,
  minutes INTEGER NOT NULL,
  note TEXT,
  logged_at TEXT NOT NULL
);
CREATE INDEX growth_sessions_date ON growth_sessions(date_str);
ALTER TABLE user_settings ADD COLUMN growth_daily_minutes INTEGER NOT NULL DEFAULT 60;
ALTER TABLE user_settings ADD COLUMN challenge_start TEXT;
ALTER TABLE user_settings ADD COLUMN challenge_days INTEGER NOT NULL DEFAULT 30;
ALTER TABLE user_settings ADD COLUMN hide_weight_home INTEGER NOT NULL DEFAULT 0;
ALTER TABLE user_settings ADD COLUMN gym_minutes INTEGER NOT NULL DEFAULT 60;
ALTER TABLE user_settings ADD COLUMN football_minutes INTEGER NOT NULL DEFAULT 90;
`,
  },
];

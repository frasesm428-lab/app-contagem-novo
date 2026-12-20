CREATE TABLE IF NOT EXISTS inventory_weeks (
  week TEXT PRIMARY KEY NOT NULL,
  payload TEXT NOT NULL,
  revision INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS inventory_orders (
  week TEXT NOT NULL,
  user_id TEXT NOT NULL,
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (week, user_id),
  FOREIGN KEY (week) REFERENCES inventory_weeks(week)
);

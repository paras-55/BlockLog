ALTER TABLE "User"
ADD COLUMN "dashboardWidgets" TEXT[] NOT NULL
DEFAULT ARRAY['habits', 'steps', 'weight', 'screenTime', 'tasks']::TEXT[];

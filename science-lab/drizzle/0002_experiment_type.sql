ALTER TABLE lessons ADD COLUMN experiment_type TEXT NOT NULL DEFAULT '' CHECK(experiment_type IN ('','演示实验','小组实验'));
--> statement-breakpoint
DROP INDEX room_slot;
--> statement-breakpoint
CREATE UNIQUE INDEX room_slot ON lessons(date,period,room) WHERE deleted=0 AND room<>'教室';

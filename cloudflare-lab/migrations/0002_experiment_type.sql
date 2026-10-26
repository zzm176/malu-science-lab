-- Preserve existing records; their experiment type was not previously recorded.
ALTER TABLE lessons ADD COLUMN experiment_type TEXT NOT NULL DEFAULT '' CHECK(experiment_type IN ('','演示实验','小组实验'));
-- Each class has its own classroom. Teacher/class indexes still prevent overlaps.
DROP INDEX room_slot;
CREATE UNIQUE INDEX room_slot ON lessons(date,period,room) WHERE deleted=0 AND room<>'教室';

CREATE TABLE `audit` (
	`id` text PRIMARY KEY NOT NULL,
	`lesson_id` text NOT NULL,
	`actor` text NOT NULL,
	`action` text NOT NULL,
	`time` text NOT NULL,
	`snapshot` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `lessons` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`teacher` text NOT NULL,
	`date` text NOT NULL,
	`period` text NOT NULL,
	`class_name` text NOT NULL,
	`room` text NOT NULL,
	`topic` text NOT NULL,
	`materials` text NOT NULL,
	`knowledge` text NOT NULL,
	`observations` text NOT NULL,
	`conclusion` text NOT NULL,
	`feedback` text NOT NULL,
	`returned` text NOT NULL,
	`damage` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`deleted` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `room_slot` ON `lessons` (`date`,`period`,`room`) WHERE "lessons"."deleted" = 0;--> statement-breakpoint
CREATE UNIQUE INDEX `teacher_slot` ON `lessons` (`date`,`period`,`teacher`) WHERE "lessons"."deleted" = 0;--> statement-breakpoint
CREATE UNIQUE INDEX `class_slot` ON `lessons` (`date`,`period`,`class_name`) WHERE "lessons"."deleted" = 0;--> statement-breakpoint
CREATE TABLE `plans` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`teacher` text NOT NULL,
	`date` text NOT NULL,
	`period` text NOT NULL,
	`class_name` text NOT NULL,
	`room` text NOT NULL,
	`topic` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);

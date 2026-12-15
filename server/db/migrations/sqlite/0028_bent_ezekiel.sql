CREATE TABLE `camp_contacts` (
	`id` text PRIMARY KEY NOT NULL,
	`event` text NOT NULL,
	`name` text NOT NULL,
	`role` text,
	`phone` text NOT NULL,
	`group_name` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `camp_contacts_event_idx` ON `camp_contacts` (`event`,`sort_order`);--> statement-breakpoint
CREATE TABLE `camp_people` (
	`id` text PRIMARY KEY NOT NULL,
	`event` text NOT NULL,
	`name` text NOT NULL,
	`phone` text NOT NULL,
	`group_name` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `camp_people_phone_unq` ON `camp_people` (`event`,`phone`);
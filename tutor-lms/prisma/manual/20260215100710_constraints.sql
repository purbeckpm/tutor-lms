ALTER TABLE "tutor_weekly_availabilities"
  ADD CONSTRAINT "twa_weekday_chk" CHECK ("weekday" BETWEEN 0 AND 6),
  ADD CONSTRAINT "twa_start_minute_chk" CHECK ("start_minute" BETWEEN 0 AND 1439),
  ADD CONSTRAINT "twa_end_minute_chk" CHECK ("end_minute" BETWEEN 1 AND 1440),
  ADD CONSTRAINT "twa_window_range_chk" CHECK ("end_minute" > "start_minute"),
  ADD CONSTRAINT "twa_grade_range_chk"
  CHECK ("max_grade_level" IS NULL OR "min_grade_level" IS NULL OR "max_grade_level" >= "min_grade_level");

ALTER TABLE "tutor_availability_exceptions"
  ADD CONSTRAINT "tae_minute_range_chk"
  CHECK (
    ("start_minute" IS NULL OR "start_minute" BETWEEN 0 AND 1439)
    AND ("end_minute" IS NULL OR "end_minute" BETWEEN 1 AND 1440)
  ),
  ADD CONSTRAINT "tae_window_range_chk"
  CHECK ("start_minute" IS NULL OR "end_minute" IS NULL OR "end_minute" > "start_minute"),
  ADD CONSTRAINT "tae_grade_range_chk"
  CHECK ("max_grade_level" IS NULL OR "min_grade_level" IS NULL OR "max_grade_level" >= "min_grade_level");

ALTER TABLE "session_requests"
  ADD CONSTRAINT "sr_duration_hours_chk" CHECK ("duration_hours" BETWEEN 1 AND 4),
  ADD CONSTRAINT "sr_window_range_chk"
  CHECK ("window_start_at" IS NULL OR "window_end_at" IS NULL OR "window_end_at" >= "window_start_at");

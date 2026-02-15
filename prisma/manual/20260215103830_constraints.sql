DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'hour_blocks_purchased_hours_positive'
  ) THEN
    ALTER TABLE hour_blocks
      ADD CONSTRAINT hour_blocks_purchased_hours_positive
      CHECK (purchased_hours > 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'hour_blocks_consumed_hours_non_negative'
  ) THEN
    ALTER TABLE hour_blocks
      ADD CONSTRAINT hour_blocks_consumed_hours_non_negative
      CHECK (consumed_hours >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'hour_blocks_consumed_hours_lte_purchased'
  ) THEN
    ALTER TABLE hour_blocks
      ADD CONSTRAINT hour_blocks_consumed_hours_lte_purchased
      CHECK (consumed_hours <= purchased_hours);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'weekly_planning_slots_duration_hours_bounds'
  ) THEN
    ALTER TABLE weekly_planning_request_slots
      ADD CONSTRAINT weekly_planning_slots_duration_hours_bounds
      CHECK (duration_hours >= 1 AND duration_hours <= 4);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'weekly_planning_slots_start_minute_bounds'
  ) THEN
    ALTER TABLE weekly_planning_request_slots
      ADD CONSTRAINT weekly_planning_slots_start_minute_bounds
      CHECK (start_minute IS NULL OR (start_minute >= 0 AND start_minute < 1440));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'weekly_planning_slots_start_minute_top_of_hour'
  ) THEN
    ALTER TABLE weekly_planning_request_slots
      ADD CONSTRAINT weekly_planning_slots_start_minute_top_of_hour
      CHECK (start_minute IS NULL OR MOD(start_minute, 60) = 0);
  END IF;
END $$;

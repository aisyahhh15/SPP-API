-- Apply once to an existing database whose spp_tariffs table predates Phase 3.
-- Review and resolve duplicate school_year rows before applying this migration.
ALTER TABLE spp_tariffs
  ADD UNIQUE KEY uq_spp_tariffs_school_year (school_year);

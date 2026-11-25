ALTER TABLE lessons ADD COLUMN equipment_source TEXT NOT NULL DEFAULT ''
  CHECK(equipment_source IN ('', '仪器室', '自己准备'));

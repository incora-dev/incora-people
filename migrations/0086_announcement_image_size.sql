-- How an announcement image shows on the home card: its proportion and
-- height in pixels. Existing images keep the old look (original, 280 px).
ALTER TABLE announcements
  ADD COLUMN image_aspect TEXT NOT NULL DEFAULT 'original';

ALTER TABLE announcements
  ADD COLUMN image_height INTEGER NOT NULL DEFAULT 280;

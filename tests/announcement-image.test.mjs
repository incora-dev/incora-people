import assert from "node:assert/strict";
import test from "node:test";
import { announcementImageStyle } from "../components/home/announcement-image.ts";
import { announcementSchema } from "../modules/admin/contracts.ts";

test("an original image fits whole under the chosen height", () => {
  assert.deepEqual(
    announcementImageStyle({ imageAspect: "original", imageHeight: 320 }),
    { maxHeight: 320 },
  );
});

test("a fixed proportion keeps its shape under the chosen height", () => {
  const style = announcementImageStyle({
    imageAspect: "16:9",
    imageHeight: 240,
  });
  assert.equal(style.aspectRatio, "16 / 9");
  // Narrow cards shrink the width, and the height follows the proportion.
  assert.equal(style.width, "min(100%, 427px)");
  assert.equal(style.height, undefined);
  assert.equal(style.objectFit, "cover");
  assert.equal(
    announcementImageStyle({ imageAspect: "4:3", imageHeight: 300 }).width,
    "min(100%, 400px)",
  );
});

test("announcement form accepts the image size and rejects bad values", () => {
  const base = {
    title: "Hello",
    body: "World",
    publishedAt: "2026-12-14T10:00",
  };
  const parsed = announcementSchema.parse({
    ...base,
    imageAspect: "4:3",
    imageHeight: "400",
  });
  assert.equal(parsed.imageAspect, "4:3");
  assert.equal(parsed.imageHeight, 400);
  assert.equal(announcementSchema.parse(base).imageHeight, 280);
  assert.equal(announcementSchema.parse(base).imageAspect, "original");
  assert.equal(
    announcementSchema.safeParse({ ...base, imageAspect: "1:1" }).success,
    false,
  );
  assert.equal(
    announcementSchema.safeParse({ ...base, imageHeight: 2000 }).success,
    false,
  );
});

test("announcement body may be empty only for a quick poll", () => {
  const base = { title: "Lunch?", publishedAt: "2026-12-14T10:00" };
  assert.equal(announcementSchema.safeParse(base).success, false);
  assert.equal(
    announcementSchema.safeParse({ ...base, pollQuestions: "[]" }).success,
    false,
  );
  assert.equal(
    announcementSchema.safeParse({ ...base, pollQuestions: '[{"id":"q"}]' })
      .success,
    true,
  );
});

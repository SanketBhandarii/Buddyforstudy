BEGIN;

--
-- ACTION CREATE TABLE
--
CREATE TABLE "quiz_attempt" (
    "id" bigserial PRIMARY KEY,
    "experienceId" text NOT NULL,
    "title" text NOT NULL,
    "subject" text NOT NULL,
    "score" bigint NOT NULL,
    "total" bigint NOT NULL,
    "createdAt" timestamp without time zone NOT NULL
);

-- Indexes
CREATE INDEX "quiz_attempt_exp_idx" ON "quiz_attempt" USING btree ("experienceId");

--
-- ACTION CREATE TABLE
--
CREATE TABLE "saved_scan" (
    "id" bigserial PRIMARY KEY,
    "experienceId" text NOT NULL,
    "title" text NOT NULL,
    "subject" text NOT NULL,
    "storagePath" text NOT NULL,
    "mimeType" text NOT NULL,
    "createdAt" timestamp without time zone NOT NULL
);

-- Indexes
CREATE INDEX "saved_scan_exp_idx" ON "saved_scan" USING btree ("experienceId");

--
-- ACTION CREATE TABLE
--
CREATE TABLE "study_bookmark" (
    "id" bigserial PRIMARY KEY,
    "bookId" text NOT NULL,
    "chapter" bigint NOT NULL,
    "pageId" text NOT NULL,
    "title" text NOT NULL,
    "subject" text NOT NULL,
    "note" text,
    "createdAt" timestamp without time zone NOT NULL
);

-- Indexes
CREATE INDEX "study_bookmark_page_idx" ON "study_bookmark" USING btree ("pageId");


--
-- MIGRATION VERSION FOR unfold_sp
--
INSERT INTO "serverpod_migrations" ("module", "version", "timestamp")
    VALUES ('unfold_sp', '20261216182550766', now())
    ON CONFLICT ("module")
    DO UPDATE SET "version" = '20261216182550766', "timestamp" = now();

--
-- MIGRATION VERSION FOR serverpod
--
INSERT INTO "serverpod_migrations" ("module", "version", "timestamp")
    VALUES ('serverpod', '20261016112037532', now())
    ON CONFLICT ("module")
    DO UPDATE SET "version" = '20261016112037532', "timestamp" = now();


COMMIT;

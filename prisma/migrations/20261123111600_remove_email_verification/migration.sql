-- Drop email verification tokens table
PRAGMA foreign_keys=OFF;

DROP TABLE IF EXISTS "EmailVerificationToken";

-- SQLite: rebuild User without emailVerified
CREATE TABLE "new_User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "name" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

INSERT INTO "new_User" ("id", "email", "passwordHash", "name", "createdAt", "updatedAt")
SELECT "id", "email", "passwordHash", "name", "createdAt", "updatedAt" FROM "User";

DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

PRAGMA foreign_keys=ON;
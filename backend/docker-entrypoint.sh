#!/bin/sh
# SAATHI backend container start-up:
#   1. apply all Prisma migrations to the 'saathi' database (creates every table on a fresh DB)
#   2. create the first admin account if the database has no users yet
#   3. start the API
set -e

echo "SAATHI: applying database migrations..."
npx prisma migrate deploy --schema=./prisma/schema.prisma

echo "SAATHI: checking first admin account..."
node src/scripts/bootstrapAdmin.js

exec npm start

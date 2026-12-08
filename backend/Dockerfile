FROM node:20-alpine

# Exit immediately on any error
RUN set -e

RUN apk add --no-cache openssl libc6-compat curl

WORKDIR /app

COPY backend/package*.json ./

# Install dependencies with explicit error handling
RUN npm install || (echo "❌ npm install failed" && exit 1)

COPY backend/src ./src

COPY database/prisma ./prisma

# Generate Prisma client with error handling
RUN npx prisma generate --schema=./prisma/schema.prisma || \
    (echo "❌ Prisma schema generation failed" && exit 1)

COPY backend/docker-entrypoint.sh ./docker-entrypoint.sh
RUN sed -i 's/\r$//' ./docker-entrypoint.sh && chmod +x ./docker-entrypoint.sh

EXPOSE 5001

# Health check to verify container is ready
HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
  CMD curl -f http://localhost:5001/health || exit 1

# Applies migrations to the saathi database, bootstraps the first admin, then starts the API
CMD ["./docker-entrypoint.sh"]
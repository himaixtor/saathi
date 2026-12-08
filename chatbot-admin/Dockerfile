FROM node:20-alpine AS build

# Exit immediately on any error
RUN set -e

WORKDIR /app

COPY chatbot-admin/package*.json ./

# Install dependencies with explicit error handling
RUN npm install || (echo "❌ npm install failed in admin build" && exit 1)

COPY chatbot-admin/ .

# Build with error handling
RUN npm run build || (echo "❌ npm run build failed" && exit 1)

# Verify build output exists
RUN test -d /app/dist || (echo "❌ Build output directory not found" && exit 1)

FROM nginx:alpine

RUN apk add --no-cache curl

COPY --from=build /app/dist /usr/share/nginx/html
COPY chatbot-admin/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

# Health check to verify nginx is running
HEALTHCHECK --interval=30s --timeout=10s --start-period=10s --retries=3 \
  CMD curl -f http://127.0.0.1/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
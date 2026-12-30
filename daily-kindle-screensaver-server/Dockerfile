# Stage 1: Build TypeScript into JavaScript
FROM node:20-slim AS builder
WORKDIR /app
COPY package*.json tsconfig.json ./
RUN npm ci
COPY src/ ./src/
RUN npm run build

# Generate cities.json from CSV in builder stage
COPY scripts/ ./scripts/
COPY China-City-List-latest.csv ./
RUN node scripts/build-cities-json.cjs

# Stage 2: Production release
FROM node:20-slim AS runner
WORKDIR /app
ENV NODE_ENV=production

# Install fonts and fontconfig for rendering Chinese/Unicode characters in SVG
RUN apt-get update && apt-get install -y --no-install-recommends \
    fontconfig \
    fonts-noto-cjk \
    fonts-noto-cjk-extra \
    && fc-cache -f \
    && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist

# Config UI + city list JSON (served by static routes)
COPY public ./public
COPY --from=builder /app/public/cities.json ./public/cities.json

# Create a directory for tmp if needed
RUN mkdir -p tmp /app/data

EXPOSE 3000
CMD ["npm", "start"]

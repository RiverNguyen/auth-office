# Stage 1: Development
FROM node:20-alpine AS development
WORKDIR /usr/src/app

# Install dependencies needed for some node-modules
RUN apk add --no-cache \
	python3 \
	make \
	g++ \
	openssl \
	chromium \
	nss \
	freetype \
	harfbuzz \
	ca-certificates \
	ttf-freefont

ENV CHROME_EXECUTABLE_PATH=/usr/bin/chromium

# Copy package files
COPY package*.json ./
RUN npm install

# Copy source and prisma files
COPY . .

# Generate Prisma Client
RUN npx prisma generate

# Stage 2: Build
FROM development AS build
RUN npm run build

# Stage 3: Production
FROM node:20-alpine AS production
ARG NODE_ENV=production
ENV NODE_ENV=${NODE_ENV}
WORKDIR /usr/src/app

# Prisma needs openssl on alpine
RUN apk add --no-cache \
	openssl \
	chromium \
	nss \
	freetype \
	harfbuzz \
	ca-certificates \
	ttf-freefont

ENV CHROME_EXECUTABLE_PATH=/usr/bin/chromium

COPY package*.json ./
# prisma CLI is required for migrate deploy in docker-entrypoint.sh
RUN npm install --only=production && npm install prisma@^5.22.0 --no-save

COPY --from=build /usr/src/app/dist ./dist
COPY --from=build /usr/src/app/prisma ./prisma
COPY --from=build /usr/src/app/node_modules/.prisma ./node_modules/.prisma
COPY docker-entrypoint.sh ./
RUN sed -i 's/\r$//' docker-entrypoint.sh && chmod +x docker-entrypoint.sh

# Environment variables will be provided via docker-compose or .env
EXPOSE 4000

ENTRYPOINT ["./docker-entrypoint.sh"]

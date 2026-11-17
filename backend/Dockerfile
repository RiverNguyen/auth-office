# Stage 1: Development
FROM node:22-alpine AS development
WORKDIR /usr/src/app

# Install dependencies needed for some node-modules
RUN apk add --no-cache \
	python3 \
	make \
	g++ \
	openssl \
	chromium \
	libreoffice \
	fontconfig \
	nss \
	freetype \
	harfbuzz \
	ca-certificates \
	ttf-freefont \
	ttf-dejavu \
	ttf-liberation \
	font-noto

ENV CHROME_EXECUTABLE_PATH=/usr/bin/chromium
ENV SOFFICE_BINARY=/usr/bin/soffice
ENV PUPPETEER_SKIP_DOWNLOAD=true

# Copy package files
COPY package*.json ./
RUN npm install --fetch-retries=5 --fetch-retry-mintimeout=20000 --fetch-retry-maxtimeout=120000

# Copy source and prisma files
COPY . .

# Fonts for LibreOffice DOCX -> PDF conversion.
# Put licensed Microsoft fonts (*.ttf/*.ttc/*.otf) in ./fonts to match Word more closely.
RUN mkdir -p /usr/share/fonts/truetype/eoffice /etc/fonts/conf.d \
	&& find ./fonts -type f \( -iname '*.ttf' -o -iname '*.ttc' -o -iname '*.otf' \) -exec cp {} /usr/share/fonts/truetype/eoffice/ \; \
	&& cp ./deploy/fontconfig/99-eoffice-fonts.conf /etc/fonts/conf.d/99-eoffice-fonts.conf \
	&& fc-cache -f

# Generate Prisma Client
RUN npx prisma generate

# Stage 2: Build
FROM development AS build
RUN npm run build

# Stage 3: Production
FROM node:22-alpine AS production
ARG NODE_ENV=production
ENV NODE_ENV=${NODE_ENV}
WORKDIR /usr/src/app

# Prisma needs openssl on alpine
RUN apk add --no-cache \
	openssl \
	chromium \
	libreoffice \
	fontconfig \
	nss \
	freetype \
	harfbuzz \
	ca-certificates \
	ttf-freefont \
	ttf-dejavu \
	ttf-liberation \
	font-noto

ENV CHROME_EXECUTABLE_PATH=/usr/bin/chromium
ENV SOFFICE_BINARY=/usr/bin/soffice
ENV PUPPETEER_SKIP_DOWNLOAD=true

COPY package*.json ./
# prisma CLI is required for migrate deploy in docker-entrypoint.sh and is kept in dependencies.
RUN npm ci --omit=dev --fetch-retries=5 --fetch-retry-mintimeout=20000 --fetch-retry-maxtimeout=120000

COPY fonts ./fonts
COPY deploy/fontconfig ./deploy/fontconfig
RUN mkdir -p /usr/share/fonts/truetype/eoffice /etc/fonts/conf.d \
	&& find ./fonts -type f \( -iname '*.ttf' -o -iname '*.ttc' -o -iname '*.otf' \) -exec cp {} /usr/share/fonts/truetype/eoffice/ \; \
	&& cp ./deploy/fontconfig/99-eoffice-fonts.conf /etc/fonts/conf.d/99-eoffice-fonts.conf \
	&& fc-cache -f

COPY --from=build /usr/src/app/dist ./dist
COPY --from=build /usr/src/app/public ./public
COPY --from=build /usr/src/app/prisma ./prisma
COPY --from=build /usr/src/app/node_modules/.prisma ./node_modules/.prisma
COPY docker-entrypoint.sh ./
RUN sed -i 's/\r$//' docker-entrypoint.sh && chmod +x docker-entrypoint.sh

# Environment variables will be provided via docker-compose or .env
EXPOSE 4000

ENTRYPOINT ["./docker-entrypoint.sh"]

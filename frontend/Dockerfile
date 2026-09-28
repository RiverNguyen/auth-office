# Stage 1: Build the React application
FROM node:20-alpine AS build

WORKDIR /app

# Check for package managers (we use npm/pnpm depending on presence, default to npm)
COPY package.json package-lock.json* pnpm-lock.yaml* pnpm-workspace.yaml* ./
RUN if [ -f pnpm-lock.yaml ]; then npm install -g pnpm && pnpm install --frozen-lockfile; \
    elif [ -f package-lock.json ]; then npm ci; \
    else npm install; \
    fi

COPY . .
RUN cp node_modules/pdfjs-dist/build/pdf.worker.min.mjs public/pdf.worker.min.mjs \
    && cp src/assets/logo.png public/logo.png

# Bắt buộc có .env.production (Vite mode=production). Local dùng .env.development.
RUN test -f .env.production \
    || (echo "Missing frontend/.env.production — copy from .env.example" && exit 1)
RUN npm run build

# Stage 2: Serve the app using Nginx
FROM nginx:alpine

# Copy the generated build output from Stage 1 to Nginx HTML directory
COPY --from=build /app/dist /usr/share/nginx/html

# Replace default Nginx configuration with our custom one to support React Router
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Expose port 80
EXPOSE 80

# Start Nginx
CMD ["nginx", "-g", "daemon off;"]


# ==========================================
# Stage 1 : Build du frontend
# ==========================================
FROM node:22.12-bookworm-slim AS build

WORKDIR /app

# Copier les manifests npm
COPY package.json package-lock.json ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/

# Installer les dépendances
RUN npm ci

# Copier le code source
COPY backend ./backend
COPY frontend ./frontend

# Compiler le frontend Vue / Vite
RUN npm run build -w frontend


# ==========================================
# Stage 2 : Image de production
# ==========================================
FROM node:22.12-bookworm-slim AS production

WORKDIR /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV BACKEND_PORT=8080
ENV DB_CLIENT=better-sqlite3
ENV SQLITE_FILENAME=./data/mobility.sqlite
ENV AUTO_MIGRATE=true
ENV SEED_DEMO=true

# Copier les manifests npm
COPY package.json package-lock.json ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/

# Installer uniquement les dépendances de production
RUN npm ci --omit=dev

# Copier le backend
COPY backend/src ./backend/src
COPY backend/migrations ./backend/migrations
COPY backend/seeds ./backend/seeds
COPY backend/datasets ./backend/datasets

# Copier le frontend compilé
COPY --from=build /app/frontend/dist ./frontend/dist

# Créer le dossier de données SQLite
RUN mkdir -p /app/backend/data

# Port exposé
EXPOSE 8080

# Démarrage du backend
CMD ["npm", "run", "start", "-w", "backend"]

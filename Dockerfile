FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN node scripts/fetch-ml-artifact.cjs
ENV NEXT_TELEMETRY_DISABLED=1
ARG NEXT_PUBLIC_FIREBASE_API_KEY
ARG NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
ARG NEXT_PUBLIC_FIREBASE_PROJECT_ID
ARG NEXT_PUBLIC_FIREBASE_APP_ID
RUN npm run build

FROM python:3.12-slim-bookworm
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 SMART_CROP_PYTHON=python3 PORT=10000
COPY --from=build /usr/local/bin/node /usr/local/bin/node
RUN pip install --no-cache-dir pip==26.3 \
    && pip install --no-cache-dir torch==2.14.0 torchvision==0.29.0 --index-url https://download.pytorch.org/whl/cpu \
    && pip install --no-cache-dir Pillow==13.0.0 numpy==1.26.4
COPY --from=build /app/node_modules ./node_modules
COPY --from=build --chown=1000:1000 /app/.next ./.next
COPY --from=build /app/public ./public
COPY --from=build /app/ml ./ml
COPY --from=build /app/package.json /app/next.config.ts ./
USER 1000
EXPOSE 10000
CMD ["node", "node_modules/next/dist/bin/next", "start", "--hostname", "0.0.0.0"]

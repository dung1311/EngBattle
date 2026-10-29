FROM node:20-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

ARG VITE_API_URL=/api
ENV VITE_API_URL=$VITE_API_URL

RUN npm run build

FROM alpine:3.20

WORKDIR /app

COPY --from=builder /app/dist /app/dist
COPY export-dist.sh /app/export-dist.sh

RUN chmod +x /app/export-dist.sh

VOLUME ["/dist_output"]

ENTRYPOINT ["/app/export-dist.sh"]


FROM node:24-alpine
ENV NODE_ENV=production PORT=2000 DATA_DIR=/data
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server.js ./
COPY src ./src
COPY public ./public
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 2000
HEALTHCHECK --interval=10s --timeout=3s CMD wget -qO- http://127.0.0.1:2000/healthz || exit 1
CMD ["node", "server.js"]

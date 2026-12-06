FROM node:20-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY . .
ENV PORT=3000
EXPOSE 3000
# Mount a persistent volume on /app/data is not needed: keys.json and usage.json live in /app.
# On Render/Railway attach a persistent disk to /app or keys will reset on redeploy.
CMD ["node", "server.js"]

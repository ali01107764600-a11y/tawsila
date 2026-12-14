FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json ./
COPY . .
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=7860
EXPOSE 7860
CMD ["npm", "start"]

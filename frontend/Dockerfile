FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY vite.config.js ./
RUN npm ci
COPY scripts ./scripts
COPY src ./src
COPY public ./public
COPY index.html ./
# Vite embeds only the UI switch. The generator is controlled by the backend.
ARG VITE_SHOW_RECURRING=false
RUN npm run build

FROM nginx:1.27-alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]

# Use the official Node.js 20 image
# Base image (override with --build-arg).
ARG BASE_NODE_SLIM=node:lts-slim
FROM ${BASE_NODE_SLIM}

# Set working directory
WORKDIR /app

# Copy package.json and package-lock.json
COPY package*.json ./
    
# Install production dependencies from the lock (dev tools are not needed at runtime).
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

# Copy translator-core library (for subtitle translation, optional)
COPY translator-cor[e] ./translator-core/

# Copy the Express app files to the container
COPY . .

# when we have express API listener daemonized to interact with DB
EXPOSE 5400

# start express server wrapper daemon
CMD ["node", "main_server.js"]
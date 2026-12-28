# Hanabira - frontend

Next.js 16 frontend for the self-hosted Hanabira build.

There is no login: the app always runs as a single local user. Every learning
feature is available without limits.

## Run with the rest of the stack

From the repository root:

```
docker compose up -d --build
```

Then open http://localhost:8888.

## Development

```
cd frontend-next-16
npm install
npm run dev
```

The dev server runs on http://localhost:3000. API calls (`/f-api`, `/e-api`,
`/d-api`, `/w-api`, `/llm-api`, ...) need the backend services running, for
example via `docker compose up` from the repository root.

## License

MIT

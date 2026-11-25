# VS Task Tracker

Use Node.js 22 and PostgreSQL. Copy `.env.example` to `.env` and configure the database URLs. Set unique, high-entropy values for `JWT_SECRET` and `CRON_SECRET`. With a connection pooler, use its URL for `DATABASE_URL` and the direct connection URL for `DIRECT_URL`.

## Local setup

```sh
npm ci
npx prisma migrate deploy
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The optional demo seed resets fixture tables and requires a disposable local database and `SEED_PASSWORD`.

## Release checks

```sh
npm run lint
npm run type-check
npm test
npm run build
npm audit
```

The ESLint baseline records existing explicit `any` and React state synchronization findings by file. Keep both rules enabled and prune resolved entries with `npx eslint --prune-suppressions`.

## Database deployment

Run `npx prisma migrate deploy` as a separate release step. For a new database, this applies the initial migration.

For a database provisioned before migration history was introduced, back it up and compare the existing schema with the application schema first.

```sh
npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --exit-code
```

If the diff is empty and the initial migration is absent from the database's migration history, baseline it with `npx prisma migrate resolve --applied 20261125000000_init`. Resolve any schema differences before recording the baseline. Then run `npx prisma migrate deploy`.

## Oracle Compute uploads

Run the production build with `npm start` behind the HTTPS reverse proxy. Set `UPLOAD_DIR` to an absolute directory on a persistent volume owned by the application user, such as `/srv/vs-task-tracker/uploads`. Include that volume in backups. Copy the `avatars`, `chat`, and `mail` folders from any previous local `public/uploads` directory to the new volume to preserve existing URLs.

The app streams chat and notification attachments up to 150 MiB and avatars up to 50 MiB. Allow 151 MiB at the edge for multipart overhead. With Nginx, add this location to the HTTPS server for the app.

```nginx
location ~ ^/api/(chat/upload|notifications/upload|user/avatar)$ {
    client_max_body_size 151m;
    client_body_timeout 120s;
    proxy_http_version 1.1;
    proxy_request_buffering off;
    proxy_read_timeout 180s;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_pass http://127.0.0.1:3000;
}
```

Apply compatible upload limits at any load balancer or CDN in front of Nginx. Vercel retains a 3 MiB limit for its JSON upload responses. For an Oracle-hosted app, schedule the Supabase keep-alive on the host if needed and use the configured `CRON_SECRET` as the bearer credential.

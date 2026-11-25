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

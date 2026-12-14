CREATE TABLE IF NOT EXISTS members(
 id text PRIMARY KEY, address text NOT NULL UNIQUE, handle text UNIQUE, currency text NOT NULL DEFAULT 'idr', eligible boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS contacts(
 owner text REFERENCES members, address text, label text NOT NULL, source text NOT NULL, sns text, PRIMARY KEY(owner,address)
);
CREATE TABLE IF NOT EXISTS prices(
 key text PRIMARY KEY, payload jsonb NOT NULL, expires timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS limits(
 owner text, kind text, bucket bigint, count integer NOT NULL, PRIMARY KEY(owner,kind,bucket)
);
CREATE TABLE IF NOT EXISTS operations(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner text REFERENCES members, kind text NOT NULL, details jsonb NOT NULL,
 digest text NOT NULL, status text NOT NULL DEFAULT 'prepared', signature text, result jsonb, created timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ops_member ON operations(owner,created);
CREATE TABLE IF NOT EXISTS activity(
 owner text REFERENCES members, signature text, kind text NOT NULL, description text NOT NULL, counterparty text, created timestamptz DEFAULT now(), PRIMARY KEY(owner,signature)
);
CREATE TABLE IF NOT EXISTS pools(
 address text PRIMARY KEY, creator text REFERENCES members, title text NOT NULL, recipient text NOT NULL, invited text[] NOT NULL, goal text NOT NULL, deadline bigint NOT NULL
);
CREATE TABLE IF NOT EXISTS contributors(pool text REFERENCES pools, address text, PRIMARY KEY(pool,address));
CREATE TABLE IF NOT EXISTS jupiter_auth(owner text PRIMARY KEY REFERENCES members, ciphertext text NOT NULL);
CREATE TABLE IF NOT EXISTS orders(id text PRIMARY KEY, owner text REFERENCES members, summary text NOT NULL, state text NOT NULL, created timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS plans(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),owner text REFERENCES members, details jsonb NOT NULL, usd numeric NOT NULL, created timestamptz DEFAULT now(),status text DEFAULT 'review');

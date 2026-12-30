# Personal Finance Manager — Single-VM Deployment Lab

A hands-on DevOps lab deploying the **Personal Finance Manager** (NestJS/Bun + TypeORM) API and **PostgreSQL** database on a single VirtualBox VM (`AppServerVM1`) using a bridged network adapter, scoped database credentials, `/etc/pfm/app.env`, and `systemd` units for migrations and runtime.

## Architecture Overview

- **Host Machine:** Sends HTTP requests (e.g., Postman / `curl`) to `http://192.168.100.171:3000` (bridged LAN subnet).
- **Bridged VirtualBox VM (`AppServerVM1`):** Hosts both the application (`0.0.0.0:3000`) and PostgreSQL (`127.0.0.1:5432`).
- **Database Access:** Internal loopback connection (`127.0.0.1:5432`) using a least-privilege role (`pfm_user`) and `scram-sha-256` authentication.
- **Configuration:** Environment variables stored in `/etc/pfm/app.env.
- **Process Management:**
  - `pfm-migrate.service` (`Type=oneshot`): Checks PostgreSQL with `pg_isready` and runs migrations.
  - `pfm-app.service` (`Type=simple`): Runs the API with `Restart=on-failure` and `RestartSec=5`.

```text
Host (Postman / curl)
  └─► [http://192.168.100.171:3000](http://192.168.100.171:3000)  (Bridged VirtualBox NIC)
        └─► pfm-app.service (Bun / NestJS on 0.0.0.0:3000)
              └─► PostgreSQL on 127.0.0.1:5432 (pfm_db)
```

## Lab Setup Steps

### 1. OS Preparation
Update package indexes and upgrade system packages on the VM:

```bash
sudo apt update && sudo apt upgrade -y
```

### 2. Install PostgreSQL & Client Tools
Install PostgreSQL server and CLI utilities, then confirm the service is active:

```bash
sudo apt install -y postgresql postgresql-contrib
psql --version
sudo systemctl status postgresql.service --no-pager
```

### 3. Create Role, Database, Schema & Permissions
Switch to the `postgres` OS user (peer authentication) and provision a dedicated application role and database:

```bash
sudo -i -u postgres psql
```

Inside `psql` (adjust names/passwords):

```sql
CREATE ROLE pfm_user WITH LOGIN PASSWORD 'app001';
CREATE DATABASE pfm_db OWNER pfm_user;
\c pfm_db
CREATE SCHEMA IF NOT EXISTS pfm;
GRANT SELECT, INSERT, UPDATE, ON ALL TABLES IN SCHEMA pfm TO pfm_user;
\q
psql -h 127.0.0.1 -U pfm_user -d pfm_db . # login into DB with pfm_user
```

Verify `pg_hba.conf` and `postgresql.conf` paths if adjusting local TCP/password auth (`scram-sha-256`), then reload PostgreSQL

### 4. SSH Key & GitHub Clone
Generate an SSH key pair for GitHub access, add the `.pub` key to your GitHub account, configure `~/.ssh/config` if needed, test authentication, and clone the repository:

```bash
ssh-keygen -t ed25519 ~/.ssh/github_ssh
ssh -T git@github.com

sudo mkdir -p /usr/local/bin/personal-finance-manager
sudo chown -R appserver:appserver /usr/local/bin/personal-finance-manager
git clone git@github.com:SENSEI2684/personal-finance-manager.git \
  /usr/local/bin/personal-finance-manager/personal-finance-manager-flameops-main
```

### 5. Install Node (`nvm`), Bun & Project Dependencies
Install `nvm`, select the target Node version, install `bun`, and install app packages inside the repo:

```bash
curl -o- [https://raw.githubusercontent.com/nvm-sh/nvm/v0.41.0/install.sh](https://raw.githubusercontent.com/nvm-sh/nvm/v0.41.0/install.sh) | bash
# Reload shell or source nvm, then:
nvm install --lts
npm install -g bun

cd /usr/local/bin/personal-finance-manager/personal-finance-manager-flameops-main
bun install
which bun
```

### 6. Create `/etc/pfm/app.env`
Create the environment file outside the repo (never commit secrets to Git) using strict `KEY=VALUE` syntax:

```bash
sudo mkdir -p /etc/pfm
sudo tee /etc/pfm/app.env >/dev/null <<'EOF'
NODE_ENV=production
PORT=3000
DATABASE_URL=postgresql://pfm_user:app001@127.0.0.1:5432/pfm_db
DATABASE_SSL=false
EOF

sudo chmod 640 /etc/pfm/app.env

cd /usr/local/bin/personal-finance-manager-flameops 

set -a && source /etc/pfm/app.env && set +a  
# for manually run need to export .env vairable to project soruce code
bun run migrate 
# Generate a migration file/artifact from your ORM/schema changes before applying it

```

### 7. Configure `systemd` Unit Files
Replace `<BUN_PATH>` with the output of `which bun` (for example `/home/appserver/.nvm/versions/node/v26.15.1/bin/bun`).

#### `/etc/systemd/system/pfm-migrate.service`

```ini
[Unit]
Description=Run Personal Finance Manager DB Migrations
After=network-online.target postgresql.service
Wants=network-online.target
Requires=postgresql.service

[Service]
Type=oneshot
User=appserver
Group=appserver
WorkingDirectory=/usr/local/bin/personal-finance-manager/personal-finance-manager-flameops-main
EnvironmentFile=/etc/pfm/app.env

ExecStartPre=/usr/bin/pg_isready -h 127.0.0.1 -p 5432 -q
ExecStart=/home/appserver/.nvm/versions/node/v26.15.1/bin/bun run migrate:run

NoNewPrivileges=true
PrivateTmp=true
```

#### `/etc/systemd/system/pfm-app.service`

```ini
[Unit]
Description=Personal Finance Manager App
After=network-online.target postgresql.service pfm-migrate.service
Wants=network-online.target
Requires=postgresql.service

[Service]
Type=simple
User=appserver
Group=appserver
WorkingDirectory=/usr/local/bin/personal-finance-manager/personal-finance-manager-flameops-main
EnvironmentFile=/etc/pfm/app.env

ExecStartPre=/usr/bin/pg_isready -h 127.0.0.1 -p 5432 -q
ExecStart=/home/appserver/.nvm/versions/node/v26.15.1/bin/bun run start:prod
Restart=on-failure
RestartSec=5

NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
```

Enable and run:

```bash
sudo systemctl daemon-reload
sudo systemctl enable pfm-app.service
sudo systemctl start pfm-migrate.service
sudo systemctl restart pfm-app.service
```

## Verification & Troubleshooting

```bash
# Service state & recent logs
systemctl status pfm-migrate.service pfm-app.service --no-pager
journalctl -u pfm-app.service -n 30 --no-pager

# Port & HTTP health checks
nc -zv 192.168.100.171 3000
curl -i [http://192.168.100.171:3000/health](http://192.168.100.171:3000/health)

# Database & migration table check
PGPASSWORD=change-me psql -h 127.0.0.1 -p 5432 -U pfm_app -d pfm_db -c "\dt"
```

- **`ECONNREFUSED 127.0.0.1:3000` in Postman:** Point requests to `http://192.168.100.171:3000/...`, not `localhost`.

## Postman Test

1. **Get categories**
   - `GET` `http://192.168.100.171:3000/categories`

2. **Create a category**
   - `POST` `http://192.168.100.171:3000/categories`
   - Body (JSON):
     ```json
     {
       "name": "Fish"
     }
     ```
   - Copy the `id` from the response.

3. **Add an amount**
   - `POST` `http://192.168.100.171:3000/categories/<id>/amounts` (replace `<id>` with your real ID, e.g. `34e64f8e-97f6-45e2-933d-2ad9d2e0599f`)
   - Body (JSON):
     ```json
     {
       "amount": 400
     }
     ```

## 
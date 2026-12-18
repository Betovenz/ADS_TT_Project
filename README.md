# ADS_TT_Project (ADS TT Project)

Modular TikTok Live & GMV Max Ads automation platform with a dedicated user bot portal (`apps/web`) and admin backoffice (`apps/admin`).

## Structure

- `apps/web` — User & Bot Portal (Port `3006`)
- `apps/admin` — Admin Backoffice (Port `3007`)
- `docker-compose.yml` — MariaDB (`3308`), Web (`3006`), Admin (`3007`)

## Quick Start

```bash
docker compose up -d --build
```

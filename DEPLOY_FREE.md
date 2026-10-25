# Host the app online at no monthly cost

This setup runs the complete Docker application on one cloud VM. The frontend
uses Caddy for HTTPS, the backend and ML service stay on the private Docker
network, and MySQL data is stored in a named persistent volume. A VM stays
available when your laptop is off.

## What you need

- An Oracle Cloud account with an Always Free VM available. Oracle currently
  offers limited free compute resources, but capacity depends on region and
  sign-up may require a phone number and card. Choose only resources marked
  **Always Free** in the console.
- A DNS hostname that points to the VM's public IP. A free DNS hostname can be
  used; a purchased domain is not required.
- This project available on the VM. Keep the repository private if it contains
  any data you do not intend to publish.

Free VMs can have capacity limits or be reclaimed under provider policies, so
this is suitable for a demo, not a guaranteed production service. Keep a
separate database backup; the Docker volume protects against container
recreates, not VM loss.

## One-time server setup

1. Create an Always Free Ubuntu VM in your Oracle home region. For this
   Docker stack, use an ARM Ampere VM with at least 2 OCPUs and 8 GB RAM when
   available, and stay within the Always Free quota.
2. In the cloud firewall/security list, allow inbound TCP ports **22**, **80**,
   and **443**. Do not open MySQL, the backend, or the ML service to the public
   internet.
3. Point your DNS hostname's A record at the VM's public IP. Wait until it
   resolves before starting Caddy so it can issue an HTTPS certificate.
4. SSH into the VM, install Docker Engine and the Docker Compose plugin using
   Docker's official Ubuntu instructions, then clone this project repository.
5. From the project folder, prepare the deployment settings:

   ```bash
   cp deploy/.env.example .env
   nano .env
   ```

   Set `APP_DOMAIN` to your DNS hostname. Replace both database placeholders
   with separate random passwords. Keep `.env` private and do not commit it.

6. Start the app:

   ```bash
   docker compose -f deploy/docker-compose.yml up --build -d
   docker compose -f deploy/docker-compose.yml ps
   ```

   Open `https://your-hostname.example.com`, create your account, and use the
   app. The first build may take several minutes.

## Updating and backups

Update the checked-out code, then run the same `docker compose ... up --build
-d` command. MySQL keeps its data in the `mysql-data` volume. Do not run
`docker compose -f deploy/docker-compose.yml down -v`; `-v` deletes the database
volume. Make periodic MySQL backups and copy them off the VM.

## Important privacy note

Do not publish bank statements, real UPI training/test files, or
`handwritten_predictions.csv` in a public Git repository. Those are local data
files and are not needed to build this hosted demo; the ML service uses its
built-in development training data when no external training path is set.

## Why a basic free application host may not work

Many free web hosts sleep when idle or do not provide permanent storage for a
MySQL disk. This project's account and transaction data need persistent storage,
so deploying only its frontend or using an expiring free database is not a
complete permanent setup.

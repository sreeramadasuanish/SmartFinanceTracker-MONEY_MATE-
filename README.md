# SmartFinanceTracker

SmartFinanceTracker is a local, four-service transaction organizer. It combines a
MySQL 8 database, a FastAPI/scikit-learn categorizer, a Spring Boot API, and a
vanilla HTML/CSS/JavaScript interface.

For a hosted setup that remains available while your laptop is off, see
[`DEPLOY_FREE.md`](DEPLOY_FREE.md). It includes the HTTPS reverse proxy,
persistent database volume, and VM setup steps.

## Start the complete application

Requirements: Docker Desktop with Docker Compose, and a network connection for
the first image build.

From this folder (`MLproject`):

```powershell
docker compose up --build -d
docker compose ps
```

Open <http://localhost:8080>. The browser UI is served by nginx and proxies
`/api` requests to Spring Boot. Create an account from the sign-in screen.
Fresh database volumes are initialized with the schema and shared categories,
but no demo user or sample spending.

Financial data is scoped to the signed-in account. Existing database volumes
are preserved; the initialization scripts only run when MySQL creates a new
volume, while Hibernate updates the schema for existing volumes.

For non-local use, provide strong database credentials before startup:

```powershell
$env:MYSQL_PASSWORD = "choose-a-local-database-password"
$env:MYSQL_ROOT_PASSWORD = "choose-a-local-root-password"
docker compose up --build -d
```

The services are also available directly at:

| Service | URL |
| --- | --- |
| Frontend | <http://localhost:8080> |
| Spring Boot API | <http://localhost:8081/api> |
| API health | <http://localhost:8081/actuator/health> |
| ML service | <http://localhost:8000/health> |
| ML API documentation | <http://localhost:8000/docs> |
| MySQL | `localhost:3307` |

Upload [`frontend/sample-bank.csv`](frontend/sample-bank.csv) through the
Upload screen to exercise statement import, categorization, persistence, review, and
insights. CSV and Excel (`.xls`/`.xlsx`) are supported, along with text-based
PDF statements. Scanned image-only PDFs require OCR and should be exported as
CSV or Excel first. Export layouts vary across PhonePe, Paytm, Navi, and banks,
so header detection uses aliases and tells you which rows need attention.
The upload screen accepts multiple files in one selection and imports them one
at a time. Each upload adds transactions to the existing account data; duplicate
rows are skipped by default. Enable **Import matching transactions too** to
import rows the app identifies as duplicates. The named `mysql-data` volume keeps saved transactions when
containers are restarted. Avoid `docker compose down -v` if you want to preserve
that volume.
The sample CSV includes Indian dates, rupee amounts with grouping commas,
separate debit/credit columns, and extra columns that are intentionally ignored.
Repeated upload rows are skipped using a SHA-256 hash of user, transaction
date, description, amount, and transaction direction; the upload response
reports `skippedDuplicates`.

Statement import accepts common ISO, day/month, dash-separated, and English month-name
dates (including PhonePe dates such as `Oct 12, 2026`), recognizes merchant,
payee, and transaction-detail headers, and uses a `Transaction Type` CREDIT/DEBIT
column when present. If rows have invalid dates or missing descriptions/amounts,
the upload reports their row numbers and asks you to correct the source CSV
before retrying; it does not silently import an incomplete statement.

Useful container commands:

```powershell
docker compose logs -f backend ml-service
docker compose down
```

`docker compose down` keeps the database volume. The schema and seed scripts
are initialization scripts and run only when MySQL creates a fresh volume.

## Services and endpoints

### Database

`database/schema.sql` creates the six MySQL tables: `users`, `transactions`,
`categories`, `budgets`, `goals`, and `badges`. `budgets` has the composite
`(user_id, category_id)` key for the user/category many-to-many relation.
Amounts use `DECIMAL`; relationships and lookup indexes are defined in the
schema. `database/seed.sql` inserts shared categories only. Account passwords are
stored as BCrypt hashes; legacy user rows without a password remain in place
but cannot sign in until an account migration is implemented.

### ML service

`ml-service/api.py` exposes:

- `GET /health`
- `POST /predict` with either a `transactions` array or a `descriptions` array
- `POST /retrain` with optional labeled transactions

Predictions have category, confidence, cleaned description, and one of the
`auto`, `soft`, or `unverified` statuses. The API trains its Logistic Regression classifier from
synthetic UPI examples at startup; `POST /retrain` can replace it with labeled
records. The existing pipeline modules at this folder's root provide text
preprocessing, near-duplicate cache, TF-IDF/amount/date features, routing,
synthetic data generation, and Isolation Forest anomaly scoring.

The synthetic training set covers seven categories (including Health), varied
UPI description layouts, category-relevant descriptors, and overlapping spend
ranges. Training adds about 7% label noise plus intentionally ambiguous
Amazon/Paytm/PhonePe examples. The model combines word and character
`char_wb` n-gram TF-IDF, five coarse amount buckets, day-of-month, and a
learned merchant-category hint for recognized non-ambiguous merchants. Known
merchant hints are input features to the classifier; amount remains a
separate, coarse feature. Logistic Regression is class-balanced and uses
regularization to work with sparse text features and prevent overfitting.
Training prints the held-out confidence distribution and auto/soft/unverified
routing percentages. With the default seed and 1,200 generated rows, the
unverified share is about 10%; this is a synthetic-data target, not a guarantee
for other datasets. Clear, recognized merchant names (such as IRCTC, KFC,
Metro Mart, and common pharmacies) also use conservative direct category rules
so unfamiliar statement formats do not force obvious transactions into review.
Unrecognized payees and person-to-person transfers remain reviewable.

#### External training datasets

The training loader supports the Kaggle `personal_transactions.csv` file and
the Hugging Face transaction-categorization Parquet file. The Hugging Face file
contains several countries; the loader keeps only rows where `country` is
India and `currency` is INR. Both sources are mapped to the app's seven expense
categories. Place the downloaded files under `data/` (the files are git-ignored)
and set `TRAINING_DATA_PATH` to one or both container paths, comma-separated:

```powershell
$env:TRAINING_DATA_PATH="/app/data/personal_transactions.csv,/app/data/0000.parquet"
docker compose up --build
```

Hugging Face requires accepting the dataset's access conditions before its
files can be downloaded. If `TRAINING_DATA_PATH` is empty, the ML service uses
the built-in synthetic development data; it does not claim the external data
has been used. The Kaggle source is Bukola Fatunde's Personal Finance dataset;
the second source is Mitul Shah's Financial Transaction Categorization Dataset
(MIT license, filtered to India/INR here).

### Backend

The Spring Boot API provides session-based account registration and login,
CSRF protection, and per-account data isolation. It parses one CSV upload
(maximum 1,000 data rows and 5 MB), keeps the date, description, amount and
debit/credit direction, sends expense rows to the ML categorizer, and persists
transactions. Income is kept separate from spending totals. It accepts common
Indian date formats and quoted rupee amounts with comma grouping. CSV fields
can be in any column order because fields are matched by header names, not position.
A transaction date column is required; if one is missing, the upload explains
that a date column must be added. If headers are unrecognized, the frontend
offers manual column mapping and leaves the date selection blank rather than
guessing a column.

Endpoints include:

- `POST /api/upload`
- `GET /api/auth/csrf`, `POST /api/auth/register`, `POST /api/auth/login`,
  `GET /api/auth/me`, and `POST /api/auth/logout`
- `GET /api/transactions`, `GET /api/review-queue`
- `PUT /api/transactions/{id}` for category correction
- `GET /api/insights` (defaults to the latest month with transactions)
- `GET /api/insights?month=YYYY-MM` (selects a month; returns all available
  months and up to 12 months of trend data ending at the selected month)
- `GET/POST/PUT/DELETE /api/budgets`
- `GET/POST/PUT/DELETE /api/goals`
- `GET /api/categories` for category selectors

All financial endpoints require the authenticated session and use its account
ID; clients cannot select another user's ID through query parameters.
`GET /api/advisor/suggestions` derives its inputs from that account's uploaded
transactions, saved monthly budgets, and dated goals. The advice logic is
rules-based, not generative AI.

### Frontend

The interface has Home, Upload, Review Queue, Transaction History, Insights,
and Budgets screens. Insights render SVG category and monthly charts as well as
an accessible table. All displayed financial data is fetched from Spring Boot.
The SmartFinanceTracker visual system, logo assets, palette, and screen
descriptions are documented in [`frontend/DESIGN.md`](frontend/DESIGN.md).
Home and Budgets compare saved transaction amounts with configured category
limits for the latest month containing data. Weekly limits use the latest
recorded seven-day window in that month. The recommendation panel uses actual
transaction income and expenses and saved budget/goal data; it does not insert
example spending or claim to provide generative AI advice.

## Local development and tests (Windows PowerShell)

From the workspace root, install Python dependencies into the chosen virtual
environment:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r .\MLproject\requirements.txt -r .\MLproject\ml-service\requirements.txt
```

Run both the existing ML pipeline tests and FastAPI tests:

```powershell
$env:PYTHONPATH = "$PWD\MLproject\ml-service;$PWD"
python -m pytest .\MLproject\tests .\MLproject\ml-service\tests -q
```

Train and inspect the baseline model:

```powershell
python -m MLproject.train
```

To reproduce the held-out synthetic-data accuracy check without overwriting
the primary model file:

```powershell
python .\MLproject\train.py --samples 1200 --seed 42 --model-path .\MLproject\models\accuracy-check.joblib
```

Use the same command with the selected training data to measure held-out
accuracy. Synthetic-data accuracy is not an estimate of accuracy on real bank
statements; evaluate against manually labeled real examples before relying on
predictions.

To report accuracy, macro F1, expected calibration error (ECE), and routing-tier
share/accuracy before and after sigmoid calibration on a grouped holdout:

```powershell
docker compose run --build --rm --no-deps `
  -e TRAINING_DATA_PATH=/app/data/personal_transactions.csv,/app/data/0000.parquet `
  ml-service python /app/MLproject/evaluate.py `
  --source /app/data/personal_transactions.csv `
  --source /app/data/0000.parquet
```

If you save roughly 50 independently labeled narrations as
`data/handwritten_narrations.csv`, add this argument to that command:
`--handwritten-csv /app/data/handwritten_narrations.csv`.

Normalized descriptions are kept in a single split. A separate calibration
split is used to fit sigmoid calibration; the final test split is not used to
train either the classifier or calibrator.
The evaluator also prints a paired merchant-hint ablation and an unseen
recognized-merchant holdout (with hints disabled for the held-out merchants).
To score a separately hand-labeled narration CSV, include `description` (or
`narration`) and `category` columns, then add
`--handwritten-csv /app/data/handwritten_narrations.csv`. Optional `amount` and
`date` columns improve parity with the app; otherwise fixed neutral defaults
are used. Keep these labels independent of model predictions and merchant
rules.
Transactions predicted as `Transfer` always appear in the Review queue and
require choosing `Transfer` or another category before they are confirmed.

Run backend tests (Java 17 and Maven required):

```powershell
Set-Location .\MLproject\backend
mvn test
```

The backend tests also parse the included sample CSV. Check frontend JavaScript
syntax (Node.js required):

```powershell
node --check .\MLproject\frontend\app.js
```

The complete end-to-end flow requires Docker Compose and a running MySQL
container. If an upload fails, the API returns a message; the frontend shows
the message and offers manual mapping when column detection was the problem.

For an existing database volume created before upload deduplication was added,
apply the one-time migration before starting the rebuilt backend:

```powershell
Get-Content -Raw .\database\migration_dedupe_hash.sql | docker compose exec -T mysql mysql -uroot -proot
```

Fresh MySQL volumes get the deduplication column and index from
`database/schema.sql` directly.

# Employee and Department Microservices

Two independently runnable FastAPI services communicate over HTTP using
`httpx.AsyncClient`. Neither service imports the other's implementation.
Each owns its own in-memory data, seeded at startup.

## Setup

From this folder:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
```

## Run

Run the employee service in one terminal, from this folder:

```bash
source .venv/bin/activate
python -m uvicorn employee_service.main:app --host 127.0.0.1 --port 8001
```

Run the department service in another terminal, from this folder:

```bash
source .venv/bin/activate
python -m uvicorn department_service.main:app --host 127.0.0.1 --port 8002
```

## React Frontend

With both services running, start the frontend in a third terminal:

```bash
cd frontend
npm install
npm run dev
```

Open http://127.0.0.1:5173. The Vite development server proxies employee requests
to port `8001` and department requests to port `8002`. The dashboard lists and
filters employees, shows department membership, and lets you add employees and
departments.

## Dashboard Screenshot

![People Desk dashboard showing the employee directory and teams](screenshots/dashboard.png)

Interactive API documentation:

- Employee: http://127.0.0.1:8001/docs
- Department: http://127.0.0.1:8002/docs

Set `DEPARTMENT_SERVICE_URL` for the employee process or
`EMPLOYEE_SERVICE_URL` for the department process to override the peer URL.
For example, when changing the department port:

```bash
DEPARTMENT_SERVICE_URL=http://127.0.0.1:9002 python -m uvicorn employee_service.main:app --port 8001
python -m uvicorn department_service.main:app --port 9002
```

## Try Both Directions

Employee calls department through HTTPX:

```bash
curl http://127.0.0.1:8001/employees/1/department
```

```json
{"name":"Alice","department_id":1,"id":1,"department":{"id":1,"name":"Engineering"}}
```

Department calls employee through HTTPX:

```bash
curl http://127.0.0.1:8002/departments/1/employees
```

```json
{"name":"Engineering","id":1,"employees":[{"id":1,"name":"Alice","department_id":1}]}
```

Create a department, then create an employee assigned to it:

```bash
curl -X POST http://127.0.0.1:8002/departments \
  -H 'Content-Type: application/json' -d '{"name":"Finance"}'
curl -X POST http://127.0.0.1:8001/employees \
  -H 'Content-Type: application/json' -d '{"name":"Carol","department_id":3}'
curl http://127.0.0.1:8002/departments/3/employees
```

Employee creation checks that the department exists via HTTPX before saving.
The ID `3` above assumes a fresh startup; otherwise use the returned department ID.

## Endpoints

| Service | Method | Path | Behavior |
| --- | --- | --- | --- |
| Employee | GET | `/health` | Local health check |
| Employee | GET | `/employees` | List employees; optional `department_id` filter |
| Employee | POST | `/employees` | Validate department remotely, then create employee |
| Employee | GET | `/employees/{id}` | Fetch local employee data |
| Employee | GET | `/employees/{id}/department` | Fetch employee plus department via HTTPX |
| Department | GET | `/health` | Local health check |
| Department | GET | `/departments` | List departments |
| Department | POST | `/departments` | Create department |
| Department | GET | `/departments/{id}` | Fetch local department data |
| Department | GET | `/departments/{id}/employees` | Fetch department plus employees via HTTPX |

Aggregation endpoints call plain data endpoints, avoiding circular HTTP requests.
HTTPX clients are reused for the application lifetime and closed on shutdown.
Peer requests have a five-second timeout. Missing records return `404`, invalid
input returns `422`, unreachable or timed-out peers return `503`, and upstream
errors or malformed responses return `502`.

## Tests

```bash
python -m unittest discover -s tests -v
```

Tests route HTTPX requests through both actual FastAPI applications using ASGI
transports. They also simulate peer failures and malformed responses.

## Demo Limitations

Data resets on restart. Use a single worker per service because in-memory data
is not shared between processes. This learning example does not include durable
storage, authentication, or cross-service transactions. For production, give
each service its own database and add authentication and deployment configuration.
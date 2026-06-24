# BFHL Backend (Node.js/Express)

## Run locally
```bash
cd backend
npm install
npm start
```

API:
- `POST /bfhl`
- Enable CORS is already configured.

Example:
```bash
curl -X POST http://localhost:3001/bfhl \
  -H 'Content-Type: application/json' \
  -d '{"data":["A->B","A->C"]}'
```


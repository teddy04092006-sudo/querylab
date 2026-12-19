# QueryLab — SQL Playground in the Browser / Phòng thí nghiệm SQL trên trình duyệt

**EN:** A zero-backend SQL playground. SQLite is compiled to WebAssembly (`sql.js`), so every query runs locally in your browser; nothing is sent to a server. Features: Monaco editor with schema-aware autocomplete, 2 seeded databases, CSV drag-and-drop import, data grid, `EXPLAIN QUERY PLAN` analyzer with index hints, quick charts, `.sqlite` export, query history in LocalStorage.

**VI:** Sân chơi SQL không cần backend. SQLite được biên dịch sang WebAssembly (`sql.js`) nên mọi truy vấn chạy ngay trên trình duyệt, không gửi dữ liệu lên máy chủ.

## Run / Chạy
```bash
npm install && npm run dev
```
Deploy: import the repo into Vercel (`vercel.json` included).

## Query flow / Luồng xử lý
```mermaid
flowchart LR
  A[Monaco Editor] -->|Ctrl+Enter| B[sql.js WASM]
  B --> C[Data Grid]
  B --> D[EXPLAIN QUERY PLAN]
  B --> E[Quick Chart]
  B --> F[History in LocalStorage]
  G[CSV drop] -->|type inference| B
```

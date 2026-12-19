import initSqlJs, { Database } from 'sql.js'
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import Papa from 'papaparse'

let SQL: Awaited<ReturnType<typeof initSqlJs>>
export async function createDb(seed?: 'shop' | 'uni'): Promise<Database> {
  SQL ??= await initSqlJs({ locateFile: () => wasmUrl })
  const db = new SQL.Database()
  if (seed === 'shop') db.exec(shopSql())
  if (seed === 'uni') db.exec(uniSql())
  return db
}
const names = ['An','Bình','Chi','Dũng','Giang','Hà','Khoa','Lan','Minh','Nam']
const cities = ['Hà Nội','Đà Nẵng','TP.HCM','Huế','Cần Thơ']
function shopSql() {
  let s = `CREATE TABLE Customers(id INTEGER PRIMARY KEY,name TEXT,city TEXT);
CREATE TABLE Products(id INTEGER PRIMARY KEY,name TEXT,category TEXT,price REAL);
CREATE TABLE Orders(id INTEGER PRIMARY KEY,customer_id INTEGER,order_date TEXT);
CREATE TABLE OrderItems(id INTEGER PRIMARY KEY,order_id INTEGER,product_id INTEGER,qty INTEGER);\n`
  const cats = ['Laptop','Phụ kiện','Điện thoại','Âm thanh']
  for (let i = 1; i <= 30; i++) s += `INSERT INTO Customers VALUES(${i},'${names[i % 10]} ${i}','${cities[i % 5]}');\n`
  for (let i = 1; i <= 20; i++) s += `INSERT INTO Products VALUES(${i},'Sản phẩm ${i}','${cats[i % 4]}',${(i * 37 % 90 + 10) * 10});\n`
  for (let i = 1; i <= 50; i++) {
    s += `INSERT INTO Orders VALUES(${i},${i * 7 % 30 + 1},'2026-${String(i % 12 + 1).padStart(2, '0')}-${String(i % 27 + 1).padStart(2, '0')}');\n`
    s += `INSERT INTO OrderItems VALUES(${i * 2 - 1},${i},${i % 20 + 1},${i % 4 + 1});INSERT INTO OrderItems VALUES(${i * 2},${i},${i * 3 % 20 + 1},${i % 3 + 1});\n`
  }
  return s
}
function uniSql() {
  let s = `CREATE TABLE Students(id INTEGER PRIMARY KEY,name TEXT,major TEXT);
CREATE TABLE Courses(id INTEGER PRIMARY KEY,title TEXT,credits INTEGER);
CREATE TABLE Enrollments(id INTEGER PRIMARY KEY,student_id INTEGER,course_id INTEGER);
CREATE TABLE Grades(enrollment_id INTEGER,score REAL);\n`
  const majors = ['CNTT','Kinh tế','Cơ khí','Ngôn ngữ']
  for (let i = 1; i <= 25; i++) s += `INSERT INTO Students VALUES(${i},'${names[i % 10]} ${i}','${majors[i % 4]}');\n`
  for (let i = 1; i <= 8; i++) s += `INSERT INTO Courses VALUES(${i},'Môn học ${i}',${i % 3 + 2});\n`
  for (let i = 1; i <= 60; i++) s += `INSERT INTO Enrollments VALUES(${i},${i % 25 + 1},${i % 8 + 1});INSERT INTO Grades VALUES(${i},${(i * 13 % 50) / 5 + 0});\n`
  return s
}
export function schemaOf(db: Database): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  const t = db.exec("SELECT name FROM sqlite_master WHERE type='table'")[0]?.values ?? []
  for (const [n] of t) out[String(n)] = (db.exec(`PRAGMA table_info("${n}")`)[0]?.values ?? []).map(r => String(r[1]))
  return out
}
export async function importCsv(db: Database, file: File) {
  const text = await file.text()
  const { data } = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true })
  if (!data.length) throw new Error('CSV rỗng')
  const cols = Object.keys(data[0])
  const type = (c: string) => {
    const v = data.map(r => r[c]).filter(x => x !== '' && x != null)
    if (v.every(x => /^-?\d+$/.test(x))) return 'INTEGER'
    if (v.every(x => !isNaN(Number(x)))) return 'REAL'
    return 'TEXT'
  }
  const types = cols.map(type)
  const tbl = file.name.replace(/\.csv$/i, '').replace(/\W+/g, '_') || 'imported'
  db.run(`CREATE TABLE "${tbl}"(${cols.map((c, i) => `"${c}" ${types[i]}`).join(',')})`)
  const st = db.prepare(`INSERT INTO "${tbl}" VALUES(${cols.map(() => '?').join(',')})`)
  db.run('BEGIN')
  for (const r of data) st.run(cols.map((c, i) => (r[c] === '' ? null : types[i] === 'TEXT' ? r[c] : Number(r[c]))))
  db.run('COMMIT'); st.free()
  return tbl
}

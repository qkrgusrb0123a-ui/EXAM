const mysql = require('mysql2/promise')
const env = process.env
for (const key of ['DB_HOST','DB_USER','DB_PASSWORD','DB_NAME']) {
  if (!env[key]) throw Error(key + ' 설정이 필요합니다.')
}
const pool = mysql.createPool({
  host: env.DB_HOST, port: Number(env.DB_PORT || 3306), database: env.DB_NAME,
  user: env.DB_USER, password: env.DB_PASSWORD, charset: 'utf8mb4',
  dateStrings: true, connectionLimit: 8, queueLimit: 100,
  ssl: { ca: require('aws-ssl-profiles').ca, rejectUnauthorized: true, verifyIdentity: true }
})
async function query(sql, values = [], db = pool) {
  return (await db.execute(sql, values))[0]
}
async function transaction(fn) {
  const db = await pool.getConnection()
  try {
    await db.beginTransaction()
    const result = await fn(db)
    await db.commit()
    return result
  } catch (error) {
    await db.rollback()
    throw error
  } finally { db.release() }
}
module.exports = { query, transaction }
if (require.main === module) {
  const sql = require('node:fs').readFileSync(__dirname + '/init.sql','utf8')
  async function init() {
    for (const statement of sql.split(';')) if (statement.trim()) await pool.query(statement)
    console.log('DB 초기화 완료')
  }
  init().catch(e => { console.error(e.code, e.message); process.exitCode = 1 }).finally(() => pool.end())
}

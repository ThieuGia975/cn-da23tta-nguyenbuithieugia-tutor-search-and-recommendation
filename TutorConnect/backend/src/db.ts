import mysql, {
  type PoolConnection,
  type ResultSetHeader,
  type RowDataPacket,
} from 'mysql2/promise';
export const db = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'tutorconnect',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'tutorconnect',
  dateStrings: true,
  charset: 'utf8mb4',
  connectionLimit: 10,
  waitForConnections: true,
});
type Db = typeof db | PoolConnection;
export async function rows<T = Record<string, any>>(
  sql: string,
  args: any[] = [],
  cx: Db = db,
): Promise<T[]> {
  const [result] = await cx.execute<RowDataPacket[]>(sql, args);
  return result as T[];
}
export async function one<T = Record<string, any>>(sql: string, args: any[] = [], cx: Db = db) {
  return (await rows<T>(sql, args, cx))[0];
}
export async function write(sql: string, args: any[] = [], cx: Db = db) {
  const [r] = await cx.execute<ResultSetHeader>(sql, args);
  return r;
}
export async function tx<T>(work: (cx: PoolConnection) => Promise<T>): Promise<T> {
  const cx = await db.getConnection();
  try {
    await cx.beginTransaction();
    const r = await work(cx);
    await cx.commit();
    return r;
  } catch (e) {
    await cx.rollback();
    throw e;
  } finally {
    cx.release();
  }
}

import type { PoolConnection } from 'mysql2/promise';
import { write } from './db.js';
export const audit = (
  cx: PoolConnection | undefined,
  adminId: number,
  action: string,
  type: string,
  id: number,
  detail = '',
) =>
  write(
    'INSERT INTO admin_audit (AdminID,Action,TargetType,TargetID,Detail) VALUES (?,?,?,?,?)',
    [adminId, action, type, id, detail.slice(0, 500)],
    cx,
  );

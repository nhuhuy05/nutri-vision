import { WaterLogRow, WaterLogInsertRow } from '../dto/local';
import { RemoteWaterLogDTO } from '../dto/remote';

export function toRemoteWaterLogDTO(row: WaterLogRow): RemoteWaterLogDTO {
  return {
    id: row.id,
    user_id: row.userId,
    date: row.date,
    amount_ml: row.amountMl,
    recorded_at: row.recordedAt,
    created_at: new Date(row.createdAt || Date.now()).toISOString(),
    updated_at: new Date(row.updatedAt || Date.now()).toISOString(),
    deleted_at: row.deletedAt ? new Date(row.deletedAt).toISOString() : null,
  };
}

export function fromRemoteWaterLogToRow(dto: RemoteWaterLogDTO): WaterLogInsertRow {
  const createdMs = dto.created_at ? new Date(dto.created_at).getTime() || Date.now() : Date.now();
  const updatedMs = dto.updated_at ? new Date(dto.updated_at).getTime() || createdMs : createdMs;
  const deletedMs = dto.deleted_at ? new Date(dto.deleted_at).getTime() || null : null;

  return {
    id: dto.id,
    userId: dto.user_id,
    date: dto.date,
    amountMl: Math.max(Math.round(Number(dto.amount_ml) || 250), 1),
    recordedAt: Number(dto.recorded_at) || createdMs,
    createdAt: createdMs,
    updatedAt: updatedMs,
    deletedAt: deletedMs,
    synced: 1,
    syncAttempts: 0,
    syncError: null,
  };
}

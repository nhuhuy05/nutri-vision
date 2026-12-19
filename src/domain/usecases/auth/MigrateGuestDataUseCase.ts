import { IMealLogRepository } from '../../repositories/IMealLogRepository';
import { IProfileRepository } from '../../repositories/IProfileRepository';
import { Result } from '../../common/Result';
import { Failure } from '../../common/Failure';

export class MigrateGuestDataUseCase {
  constructor(
    private mealLogRepo: IMealLogRepository,
    private profileRepo: IProfileRepository
  ) {}

  async execute(targetUserId: string): Promise<Result<number, Failure>> {
    const preflight = await this.profileRepo.prepareGuestMigration(targetUserId);
    if (!preflight.success) return preflight;
    return this.mealLogRepo.migrateGuestLogs(targetUserId, !preflight.data);
  }
}

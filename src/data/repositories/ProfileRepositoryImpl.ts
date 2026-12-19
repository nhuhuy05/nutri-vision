import type { IProfileRepository } from '../../domain/repositories/IProfileRepository';
import type { UserProfile } from '../../domain/entities/UserProfile';
import { fail, ok } from '../../domain/common/Result';
import type { ProfileLocalDataSource } from '../datasources/local/ProfileLocalDataSource';
import type { ProfileRemoteDataSource } from '../datasources/remote/ProfileRemoteDataSource';
import { fromRemoteUserProfileToEntity } from '../mappers/profileMapper';
import { ErrorMapper } from '../infrastructure/ErrorMapper';
import { GUEST_USER_ID } from '../../domain/constants/defaultGoals';

export class ProfileRepositoryImpl implements IProfileRepository {
  constructor(
    private profileLocalDataSource: ProfileLocalDataSource,
    private profileRemoteDataSource: ProfileRemoteDataSource,
  ) {}

  async getProfile(userId: string) {
    try {
      const id = userId || GUEST_USER_ID;
      const profile = await this.profileLocalDataSource.getProfile(id);
      return ok(profile);
    } catch (error) {
      return fail(ErrorMapper.toFailure(error));
    }
  }

  async updateProfile(profile: UserProfile) {
    try {
      await this.profileLocalDataSource.upsertProfile(profile);
      return ok(undefined);
    } catch (error) {
      return fail(ErrorMapper.toFailure(error));
    }
  }

  async prepareGuestMigration(targetUserId: string) {
    try {
      await this.profileLocalDataSource.getProfile(GUEST_USER_ID);
      const cloud = await this.profileRemoteDataSource.fetchProfile(targetUserId);
      if (cloud) await this.profileLocalDataSource.upsertFromRemote(fromRemoteUserProfileToEntity(cloud));
      return ok(cloud?.is_onboarding_completed ?? false);
    } catch (error) {
      return fail(ErrorMapper.toFailure(error));
    }
  }
}

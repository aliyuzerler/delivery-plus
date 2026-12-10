import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DeviceToken } from '../entities/device-token.entity';

/**
 * Faz 5.5 (#229): the push tokens of a user's installs. The Expo token is globally unique —
 * re-registering (the same device, a new login) moves the row to the new user instead of
 * leaving pushes addressed to whoever logged in before.
 */
@Injectable()
export class DeviceTokensRepository {
  constructor(
    @InjectRepository(DeviceToken)
    private readonly repo: Repository<DeviceToken>,
  ) {}

  /** Idempotent upsert: same token re-registers (refreshing lastSeenAt), never duplicates. */
  async register(userId: string, token: string, platform: string | null): Promise<DeviceToken> {
    const existing = await this.repo.findOne({ where: { token } });
    if (existing) {
      existing.userId = userId;
      existing.platform = platform;
      existing.lastSeenAt = new Date();
      return this.repo.save(existing);
    }
    const row = this.repo.create({ userId, token, platform, lastSeenAt: new Date() });
    return this.repo.save(row);
  }

  async findByUserId(userId: string): Promise<DeviceToken[]> {
    return this.repo.find({ where: { userId } });
  }

  async deleteByToken(token: string, userId: string): Promise<boolean> {
    const result = await this.repo.delete({ token, userId });
    return (result.affected ?? 0) > 0;
  }

  /** The provider reported the token dead (DeviceNotRegistered): drop it, lazily. */
  async deleteByTokenOnly(token: string): Promise<boolean> {
    const result = await this.repo.delete({ token });
    return (result.affected ?? 0) > 0;
  }
}
